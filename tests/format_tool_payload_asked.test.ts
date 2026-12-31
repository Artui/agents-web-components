/**
 * `formatToolPayload` where a person decides: the tool card above a client tool's
 * confirmation, whoever asks it, and the approval card's own arguments under approveWithEdits.
 */

import type { Interrupt } from "@ag-ui/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import {
  type ApprovalOptions,
  type ApprovalRequest,
  requestApproval,
} from "../src/ui/interrupts/approval_card.js";
import type { RedrawableCard } from "../src/ui/interrupts/redrawable_card.js";
import type { PayloadDisplay } from "../src/ui/progress/readable_payload.js";
import type { ToolPayloadFormatter } from "../src/ui/progress/tool_call_card.js";
import { type FakeAgentHandle, makeFakeAgent } from "./helpers/fake_agent.js";

defineChat();

const ARGS = { rate: 0.004 };
const PLAIN = { kind: "arguments", toolName: "wipe", args: ARGS };
const ASKED = { ...PLAIN, asked: true };

beforeEach(() => {
  document.body.innerHTML = "";
  sessionStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function flush(): Promise<void> {
  for (let i = 0; i < 30; i += 1) {
    await Promise.resolve();
  }
}

/** Exact where a person is asked, rounded elsewhere. */
function formatter() {
  return vi.fn<ToolPayloadFormatter>((payload) =>
    payload.kind === "arguments" ? (payload.asked ? "exactly 0.004" : "about 0") : null,
  );
}

/** What the formatter was asked about arguments, in order. */
const askedOf = (format: ReturnType<typeof formatter>) =>
  format.mock.calls.map(([payload]) => payload).filter(({ kind }) => kind === "arguments");

interface Mounted {
  readonly el: AgUiChat;
  readonly root: ShadowRoot;
  readonly handle: FakeAgentHandle;
  readonly handler: ReturnType<typeof vi.fn>;
}

/** A chat whose turn calls `wipe`: a client tool, or with `gated` a server's, up for approval. */
async function called(configure: (el: AgUiChat) => void, gated = false): Promise<Mounted> {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  const handle = makeFakeAgent({
    script: (emit, params) => {
      emit.runStart();
      if (params.resume !== undefined || handle.messages.at(-1)?.role === "tool") {
        emit.runEnd();
        return;
      }
      emit.toolCall("w1", "wipe", structuredClone(ARGS));
      if (gated) {
        emit.interrupt([{ id: "i1", reason: "tool_call", toolCallId: "w1" } as Interrupt]);
      } else {
        emit.runEnd();
      }
    },
  });
  el.agentFactory = () => handle.agent;
  const handler = vi.fn(() => "wiped");
  if (!gated) {
    el.registerTool({
      name: "wipe",
      description: "Wipe",
      parameters: { type: "object", "x-destructive": true },
      handler,
    });
  }
  configure(el);
  document.body.append(el);
  const root = el.shadowRoot as ShadowRoot;
  (root.querySelector(".input") as HTMLTextAreaElement).value = "go";
  root.querySelector<HTMLButtonElement>(".send")?.click();
  await flush();
  return { el, root, handle, handler };
}

const onToolCard = (root: ParentNode) =>
  root.querySelector(".tool-call-section--args .tool-call-args")?.textContent;

describe("the tool card above a client tool's confirmation", () => {
  it("asks the formatter again, told a person is asked, once the question opens", async () => {
    const format = formatter();
    const { root } = await called((el) => {
      el.formatToolPayload = format;
    });
    expect(root.querySelector(".confirm")).not.toBeNull();
    expect(onToolCard(root)).toBe("exactly 0.004");
    // The card as it was drawn, the card as it asks, then the confirmation.
    expect(askedOf(format)).toEqual([PLAIN, ASKED, ASKED]);
    const raw = root.querySelector<HTMLButtonElement>(".tool-call .tool-call-raw-toggle");
    raw?.click();
    expect(onToolCard(root)).toBe(JSON.stringify(ARGS, null, 2));
  });

  it("draws its own list exactly with no formatter", async () => {
    const { root } = await called(() => {});
    expect(root.querySelector(".tool-call-args dd")?.textContent).toBe("0.004");
  });

  it("is told so while a confirmationRenderer asks in the card's place", async () => {
    const format = formatter();
    const shown: unknown[] = [];
    const { root } = await called((el) => {
      el.formatToolPayload = format;
      el.confirmationRenderer = () => {
        shown.push(onToolCard(el.shadowRoot as ShadowRoot));
        return new Promise(() => {});
      };
    });
    expect(root.querySelector(".confirm")).toBeNull();
    // Already so when the host's dialog opens, not only after.
    expect(shown).toEqual(["exactly 0.004"]);
    expect(askedOf(format)).toEqual([PLAIN, ASKED]);
  });

  it("is asked no more when that renderer fails and the built-in card asks", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const format = formatter();
    const { root } = await called((el) => {
      el.formatToolPayload = format;
      el.confirmationRenderer = () => Promise.reject(new Error("no dialog"));
    });
    expect(root.querySelector(".confirm-args")?.textContent).toBe("exactly 0.004");
    expect(askedOf(format)).toEqual([PLAIN, ASKED, ASKED]);
  });

  it.each([
    ["confirmed", "done", (root: ShadowRoot) => root.querySelector(".confirm-btn--confirm")],
    ["cancelled", "declined", (root: ShadowRoot) => root.querySelector(".confirm-btn--cancel")],
    ["stopped", "declined", null],
  ])("keeps what was asked about once %s", async (_name, status, button) => {
    const format = formatter();
    const { el, root } = await called((element) => {
      element.formatToolPayload = format;
    });
    if (button === null) {
      el.stop();
    } else {
      (button(root) as HTMLButtonElement).click();
    }
    await flush();
    expect(root.querySelector(".confirm")).toBeNull();
    expect(root.querySelector(".tool-call")?.getAttribute("data-status")).toBe(status);
    expect(onToolCard(root)).toBe("exactly 0.004");
    expect(askedOf(format)).toEqual([PLAIN, ASKED, ASKED]);
  });

  it("is not told so for a call no person is asked about", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    for (const configure of [
      (el: AgUiChat) => {
        el.autoConfirm = true;
      },
      (el: AgUiChat) => {
        el.confirmPredicate = () => false;
      },
      // Refused without a question.
      (el: AgUiChat) => {
        el.confirmPredicate = () => {
          throw new Error("no answer");
        };
      },
    ]) {
      const format = formatter();
      const { root } = await called((el) => {
        el.formatToolPayload = format;
        configure(el);
      });
      expect(onToolCard(root)).toBe("about 0");
      expect(askedOf(format)).toEqual([PLAIN]);
    }
  });

  it("leaves the question the one node a formatter keeps for a call", async () => {
    const node = document.createElement("b");
    const { root } = await called((el) => {
      el.formatToolPayload = ({ kind }) => (kind === "arguments" ? node : null);
    });
    expect(root.querySelector(".confirm-args")?.contains(node)).toBe(true);
  });

  it("hands a copy, so what the formatter changes while asked is not what runs", async () => {
    const { root, handler } = await called((el) => {
      el.formatToolPayload = (payload) => {
        if (payload.kind === "arguments" && payload.asked) {
          payload.args["rate"] = 1;
        }
        return null;
      };
    });
    expect(root.querySelector(".confirm-args dd")?.textContent).toBe("0.004");
    root.querySelector<HTMLButtonElement>(".confirm-btn--confirm")?.click();
    await flush();
    expect(handler).toHaveBeenCalledWith(ARGS, "w1");
  });
});

describe("the approval card's arguments under approveWithEdits", () => {
  it("are drawn by the element's formatter, told a person is asked", async () => {
    const format = formatter();
    const { root, handle } = await called((el) => {
      el.formatToolPayload = format;
      el.approveWithEdits = true;
    }, true);
    const card = root.querySelector(".approval") as HTMLElement;
    expect(card.querySelector(".tool-call-args")?.textContent).toBe("exactly 0.004");
    expect(card.querySelector(".tool-call-fields")).toBeNull();
    // The tool card as drawn, the tool card as it asks, then the approval card.
    expect(askedOf(format)).toEqual([PLAIN, ASKED, ASKED]);

    card.querySelector<HTMLButtonElement>(".approval-mode--json")?.click();
    const field = card.querySelector(".approval-args") as HTMLTextAreaElement;
    field.value = '{"rate": 2}';
    card.querySelector<HTMLButtonElement>(".approval-btn--approve")?.click();
    await flush();
    expect(handle.runParams[1]?.resume).toMatchObject([
      { payload: { approved: true, editedArgs: { rate: 2 } } },
    ]);
  });

  /** The card on its own, with a way to land a catalog on it. */
  function ask(
    formatPayload: ToolPayloadFormatter,
    options: ApprovalOptions = {},
    request: ApprovalRequest = { toolName: "wipe", args: { ...ARGS } },
  ) {
    const onEdit = vi.fn();
    let redraw: (display: PayloadDisplay) => void = () => {};
    const seam: RedrawableCard = {
      onDrawn: (draw) => {
        redraw = draw;
      },
    };
    const host = document.createElement("div");
    // The card reads focus off its root, a shadow root in the chat.
    const root = host.attachShadow({ mode: "open" });
    // Alone on the page: happy-dom throws on a root's activeElement while another root has focus.
    document.body.replaceChildren(host);
    const answer = requestApproval(root, request, { onEdit, formatPayload, ...options, ...seam });
    const find = <T extends HTMLElement>(selector: string) => root.querySelector<T>(selector) as T;
    return { root, answer, onEdit, find, redraw: (display: PayloadDisplay) => redraw(display) };
  }

  const RATE = (title: string): PayloadDisplay => ({ arguments: new Map([["rate", { title }]]) });

  it("have View raw with the exact call, and spell out a control character", () => {
    const { find } = ask(
      (payload) => (payload.kind === "arguments" ? `<b>${payload.args["to"]}</b>` : null),
      {},
      { toolName: "wipe", args: { to: "a\u0007b", note: "a\u009bb" } },
    );
    const region = find(".tool-call-args");
    expect(region.textContent).toBe(String.raw`<b>a\u0007b</b>`);
    expect(region.getAttribute("part")).toBe("tool-card-args tool-card-args-formatted");
    find(".tool-call-raw-toggle").click();
    expect(region.textContent).toContain(String.raw`"note": "a\u009bb"`);
    find(".tool-call-raw-toggle").click();
    expect(region.textContent).toBe(String.raw`<b>a\u0007b</b>`);
  });

  it("stay editable in fields and as JSON, which take the drawing's place", async () => {
    const { find, answer, onEdit } = ask(() => "host", { display: RATE("Fee") });
    const drawn = find(".tool-call-args").parentElement as HTMLElement;
    expect(drawn.hidden).toBe(false);
    find(".approval-mode--fields").click();
    expect(drawn.hidden).toBe(true);
    const field = find<HTMLInputElement>(".approval-field-input");
    expect(field.value).toBe("0.004");
    field.value = "3";
    find(".approval-btn--approve").click();
    expect(await answer).toBe(true);
    expect(onEdit).toHaveBeenCalledWith({ rate: 3 });
  });

  it("approve as proposed from the drawing, whatever the formatter did to its copy", async () => {
    const { find, answer, onEdit } = ask(
      (payload) => {
        if (payload.kind === "arguments") {
          payload.args["rate"] = 1;
        }
        return "host";
      },
      { display: RATE("Fee") },
    );
    expect(find<HTMLInputElement>(".approval-field-input").value).toBe("0.004");
    expect(find<HTMLTextAreaElement>(".approval-args").value).toBe(JSON.stringify(ARGS, null, 2));
    find(".approval-btn--approve").click();
    expect(await answer).toBe(true);
    expect(onEdit).not.toHaveBeenCalled();
  });

  it("read as the list, with no View raw, when the formatter declines or throws", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    for (const format of [
      () => null,
      () => {
        throw new Error("boom");
      },
    ]) {
      const { find } = ask(format);
      expect(find(".tool-call-fields dd").textContent).toBe("0.004");
      expect(find(".tool-call-raw-toggle")).toBeNull();
    }
  });

  it("are drawn where every argument is hidden, with the JSON field a press away", () => {
    const { find } = ask(() => "host", {
      display: { arguments: new Map([["rate", { hidden: true }]]) },
    });
    expect(find(".tool-call-args").textContent).toBe("host");
    expect(find(".approval-args").hidden).toBe(true);
    find(".approval-mode--json").click();
    expect(find(".approval-args").hidden).toBe(false);
  });

  it("read as the list, and log nothing, with no formatter", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const root = document.createElement("div");
    void requestApproval(root, { toolName: "wipe", args: ARGS }, { onEdit: () => {} });
    expect(root.querySelector(".tool-call-fields dd")?.textContent).toBe("0.004");
    expect(error).not.toHaveBeenCalled();
  });

  it("are not offered with none to draw, no tool to name, or no editing", () => {
    const format = vi.fn<ToolPayloadFormatter>(() => "host");
    ask(format, {}, { toolName: "wipe", args: {} });
    ask(format, {}, { args: { ...ARGS } });
    const root = document.createElement("div");
    void requestApproval(root, { toolName: "wipe", args: ARGS }, { formatPayload: format });
    expect(format).not.toHaveBeenCalled();
  });

  it("stay as drawn when a catalog lands, while the fields take its titles", () => {
    const format = vi.fn<ToolPayloadFormatter>(() => {
      const button = document.createElement("button");
      button.className = "mine";
      return button;
    });
    const { root, find, redraw } = ask(format);
    const mine = find(".mine");
    mine.focus();
    expect(find(".approval-mode--fields")).toBeNull();
    redraw(RATE("Late fee"));
    expect(find(".mine")).toBe(mine);
    expect(root.activeElement).toBe(mine);
    expect(format).toHaveBeenCalledOnce();
    find(".approval-mode--fields").click();
    expect(find(".approval-field-label").textContent).toBe("Late fee");
  });

  it("leave an untouched form alone when the host changes its own drawing", () => {
    const line = document.createElement("i");
    const { find, redraw } = ask(() => line, { display: RATE("Fee") });
    const row = find(".approval-field");
    line.textContent = "later";
    redraw(RATE("Fee"));
    expect(find(".approval-field")).toBe(row);
  });
});
