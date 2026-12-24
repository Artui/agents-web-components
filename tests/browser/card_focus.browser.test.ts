import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { requestApproval } from "../../src/ui/interrupts/approval_card.js";
import { requestConfirmation } from "../../src/ui/interrupts/confirmation_card.js";
import { requestQuestion } from "../../src/ui/interrupts/question_card.js";
import { type Emit, type FakeRunParams, makeFakeAgent } from "../helpers/fake_agent.js";

/**
 * Where focus is when a card that asks the user something is drawn.
 *
 * The composer stays focused while a run streams, so a card that focused its
 * approving button was answered by the next key meant for the composer. In the
 * browser because it takes real key events: a dispatched one presses no button.
 */

const LONG = Array.from({ length: 80 }, (_, i) => `Line ${i} of a long answer.`).join("\n\n");

const APPROVALS = [
  { id: "int-e1", reason: "tool_call", toolCallId: "e1", message: "Create the first?" },
  { id: "int-e2", reason: "tool_call", toolCallId: "e2", message: "Create the second?" },
];

interface Mounted {
  readonly el: AgUiChat;
  /** The `resume` of each run that carried one: an approval that was answered. */
  readonly resumes: unknown[];
  /** The destructive tool's handler. */
  readonly deleted: ReturnType<typeof vi.fn>;
  /** Everything the status region said, in order. */
  readonly said: string[];
  /** Let the held run reach its card. */
  readonly land: () => void;
}

/** An element whose first run streams, waits for `land`, then ends on `ask`. */
function mount(ask: (emit: Emit) => void, text = "Working on it."): Mounted {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("placement", "embedded");
  el.style.width = "470px";
  el.style.height = "640px";
  el.askUser = true;
  const deleted = vi.fn(() => "deleted");
  el.registerTool({
    name: "delete_rows",
    description: "Delete rows.",
    parameters: { type: "object", properties: {}, "x-destructive": true },
    handler: deleted,
  });
  const resumes: unknown[] = [];
  let land: () => void = () => {};
  const landed = new Promise<void>((resolve) => {
    land = resolve;
  });
  let round = 0;
  const script = async (emit: Emit, params: FakeRunParams): Promise<void> => {
    emit.runStart();
    round += 1;
    if (params.resume !== undefined) {
      resumes.push(params.resume);
    }
    if (round === 1) {
      emit.text(text);
      await landed;
      emit.textEnd(text);
      ask(emit);
      return;
    }
    emit.runEnd();
  };
  el.agentFactory = () => makeFakeAgent({ script }).agent;
  document.body.appendChild(el);
  const said: string[] = [];
  const region = part(el, '.sr-only[role="status"]');
  new MutationObserver(() => {
    if (region.textContent) {
      said.push(region.textContent);
    }
  }).observe(region, { childList: true, characterData: true, subtree: true });
  return { el, resumes, deleted, said, land };
}

function root(el: AgUiChat): ShadowRoot {
  return el.shadowRoot as ShadowRoot;
}

function part<T extends HTMLElement>(el: AgUiChat, selector: string): T {
  const found = root(el).querySelector<T>(selector);
  if (found === null) {
    throw new Error(`no ${selector} in the shadow root`);
  }
  return found;
}

function composer(el: AgUiChat): HTMLTextAreaElement {
  return part<HTMLTextAreaElement>(el, "textarea.input");
}

const settle = (ms = 50): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Send from the composer with Enter, so it holds focus as the run streams. */
async function sendFromComposer(el: AgUiChat): Promise<void> {
  await userEvent.click(composer(el));
  await userEvent.keyboard("go{Enter}");
  await vi.waitFor(() => part(el, ".message--assistant"));
  expect(root(el).activeElement).toBe(composer(el));
}

/** Leave nothing on the page holding focus, the frame the tests run in still focused. */
function dropFocus(): void {
  let active = document.activeElement;
  while (active?.shadowRoot?.activeElement) {
    active = active.shadowRoot.activeElement;
  }
  (active as HTMLElement | null)?.blur();
  expect(document.activeElement).toBe(document.body);
  // A framed document without focus gets none from a card, whatever it holds.
  expect(document.hasFocus()).toBe(true);
}

const askApproval = (emit: Emit): void => {
  emit.toolCall("e1", "create_event", { title: "Design sync" });
  emit.interrupt([APPROVALS[0] as never]);
};
const askApprovals = (emit: Emit): void => {
  emit.toolCall("e1", "create_event", { title: "Design sync" });
  emit.toolCall("e2", "create_event", { title: "Retro" });
  emit.interrupt(APPROVALS as never);
};
const askConfirmation = (emit: Emit): void => {
  emit.toolCall("d1", "delete_rows", { table: "orders" });
  emit.runEnd();
};
const askText = (emit: Emit): void => {
  emit.toolCall("q1", "ask_user", { question: "Which date?" });
  emit.runEnd();
};
const askChoice = (emit: Emit): void => {
  emit.toolCall("q1", "ask_user", { question: "Which date?", options: ["Friday", "Monday"] });
  emit.runEnd();
};

/** Each wait on a person: what the run ends on, its card, and what is said. */
const WAITS = [
  { kind: "an approval", ask: askApproval, card: ".approval", cards: 1 },
  { kind: "two approvals", ask: askApprovals, card: ".approval", cards: 2 },
  { kind: "a confirmation", ask: askConfirmation, card: ".confirm", cards: 1 },
  { kind: "a free-text question", ask: askText, card: ".question", cards: 1 },
  { kind: "a question with options", ask: askChoice, card: ".question", cards: 1 },
];

beforeAll(async () => {
  defineChat();
  await page.viewport(1280, 800);
});

afterEach(() => {
  document.body.replaceChildren();
});

describe.each(WAITS)("$kind drawn while the composer has focus", ({ ask, card, cards }) => {
  it("is not answered by what is typed next, which reaches the composer", async () => {
    const { el, resumes, deleted, land } = mount(ask);
    await sendFromComposer(el);
    await userEvent.keyboard("wait, ");
    land();
    await vi.waitFor(() => expect(root(el).querySelectorAll(card)).toHaveLength(cards));

    await userEvent.keyboard("not that one");
    expect(composer(el).value).toBe("wait, not that one");
    await userEvent.keyboard("{Enter}");
    await settle();

    expect(resumes).toEqual([]);
    expect(deleted).not.toHaveBeenCalled();
    const drawn = [...root(el).querySelectorAll(card)];
    expect(drawn.map((node) => node.hasAttribute("data-resolved"))).toEqual(
      new Array(cards).fill(false),
    );
    expect(root(el).querySelectorAll(`${card} :checked`)).toHaveLength(0);
    expect(root(el).activeElement).toBe(composer(el));
  });

  it("is in view after a long answer, without focus", async () => {
    const { el, land } = mount(ask, LONG);
    await sendFromComposer(el);
    land();
    await vi.waitFor(() => expect(root(el).querySelectorAll(card)).toHaveLength(cards));
    await settle();

    const list = part(el, ".messages").getBoundingClientRect();
    const last = [...root(el).querySelectorAll(card)].at(-1)?.getBoundingClientRect() as DOMRect;
    expect(last.top).toBeGreaterThanOrEqual(list.top);
    expect(last.bottom).toBeLessThanOrEqual(list.bottom);
    expect(root(el).activeElement).toBe(composer(el));
  });

  it("is one Shift+Tab back from the composer", async () => {
    const { el, land } = mount(ask);
    await sendFromComposer(el);
    land();
    await vi.waitFor(() => expect(root(el).querySelectorAll(card)).toHaveLength(cards));

    await userEvent.keyboard("{Shift>}{Tab}{/Shift}");
    expect(root(el).activeElement?.closest(card)).toBe([...root(el).querySelectorAll(card)].at(-1));
  });

  it("offers the jump button to a reader who scrolled up, rather than moving them", async () => {
    await expectJumpButton(ask, card, cards, () => {});
  });
});

/** Scroll to the top of a long answer, run `before`, and let the card arrive. */
async function expectJumpButton(
  ask: (emit: Emit) => void,
  card: string,
  cards: number,
  before: () => void,
): Promise<void> {
  const { el, land } = mount(ask, LONG);
  await sendFromComposer(el);
  const list = part(el, ".messages");
  list.scrollTop = 0;
  await settle();
  before();
  land();
  await vi.waitFor(() => expect(root(el).querySelectorAll(card)).toHaveLength(cards));
  await settle();

  expect(list.scrollTop).toBe(0);
  expect(root(el).querySelector('[data-missed="true"]')).not.toBeNull();
}

describe.each(WAITS)("$kind drawn with nothing focused", ({ ask, card, cards }) => {
  it("offers the jump button to a reader who scrolled up, rather than moving them", async () => {
    await expectJumpButton(ask, card, cards, dropFocus);
  });
});

describe("what the status region says as a card is drawn", () => {
  const SAID: Record<string, string> = {
    "an approval": "Waiting for your approval: 1",
    "two approvals": "Waiting for your approval: 2",
    "a confirmation": "Waiting for your approval: 1",
    "a free-text question": "A question is waiting for your answer",
    "a question with options": "A question is waiting for your answer",
  };

  it.each(WAITS)("announces $kind, last", async ({ kind, ask, card }) => {
    const { el, said, land } = mount(ask);
    await sendFromComposer(el);
    land();
    await vi.waitFor(() => part(el, card));
    await settle();

    expect(said.at(-1)).toBe(SAID[kind]);
    expect(said.filter((text) => text === SAID[kind])).toHaveLength(1);
  });
});

describe("a card drawn with nothing focused", () => {
  it("puts focus in a second question asked as the first is answered", async () => {
    const { el, land } = mount((emit) => {
      emit.toolCall("q1", "ask_user", { question: "First?" });
      emit.toolCall("q2", "ask_user", { question: "Second?" });
      emit.runEnd();
    });
    await sendFromComposer(el);
    dropFocus();
    land();
    await vi.waitFor(() => part(el, ".question"));
    await userEvent.keyboard("yes{Enter}");
    await vi.waitFor(() => expect(root(el).querySelectorAll(".question")).toHaveLength(2));
    const second = root(el).querySelectorAll(".question-input")[1];
    expect(root(el).activeElement).toBe(second);
  });

  it.each([
    {
      ask: askApproval,
      card: ".approval",
      buttons: [".approval-btn--deny", ".approval-btn--approve"],
    },
    {
      ask: askApprovals,
      card: ".approval",
      buttons: [".approval-btn--deny", ".approval-btn--approve"],
    },
    {
      ask: askConfirmation,
      card: ".confirm",
      buttons: [
        ".tool-call-raw-toggle",
        ".confirm-btn--cancel",
        ".confirm-btn--always",
        ".confirm-btn--confirm",
      ],
    },
  ])("takes focus itself, and Tab reaches its buttons: $card", async ({ ask, card, buttons }) => {
    const { el, resumes, deleted, land } = mount(ask);
    await sendFromComposer(el);
    dropFocus();
    land();
    await vi.waitFor(() => part(el, card));

    // The first of several: the ones after it find focus held.
    const first = part(el, card);
    expect(root(el).activeElement).toBe(first);
    await userEvent.keyboard(" {Enter}");
    await settle();
    expect(resumes).toEqual([]);
    expect(deleted).not.toHaveBeenCalled();
    for (const button of buttons) {
      await userEvent.keyboard("{Tab}");
      expect(root(el).activeElement).toBe(first.querySelector(button));
    }
  });

  it.each([
    { ask: askApproval, selector: ".approval" },
    { ask: askConfirmation, selector: ".confirm" },
  ])("draws a ring round the card that took it: $selector", async ({ ask, selector }) => {
    const { el, land } = mount(ask);
    await sendFromComposer(el);
    dropFocus();
    land();
    await vi.waitFor(() => part(el, selector));
    const card = part(el, selector);
    expect(root(el).activeElement).toBe(card);
    expect(getComputedStyle(card).outlineStyle).toBe("solid");
    expect(getComputedStyle(card).outlineWidth).toBe("2px");
  });

  it("puts focus in a question's first field, which submits nothing by itself", async () => {
    const { el, land } = mount(askChoice);
    await sendFromComposer(el);
    dropFocus();
    land();
    await vi.waitFor(() => part(el, ".question"));

    expect(root(el).activeElement).toBe(part(el, ".question-choice input"));
    expect(part<HTMLButtonElement>(el, ".question-btn").disabled).toBe(true);
  });
});

/** Something on the page, outside any chat, given focus; `held` says whether it still is. */
const HOLDERS: Record<string, () => { held: () => boolean }> = {
  "a page input": () => {
    const input = document.body.appendChild(document.createElement("input"));
    input.focus();
    return { held: () => document.activeElement === input };
  },
  "a contenteditable": () => {
    const editor = document.body.appendChild(document.createElement("div"));
    editor.contentEditable = "true";
    editor.focus();
    return { held: () => document.activeElement === editor };
  },
  "an iframe": () => {
    const frame = document.body.appendChild(document.createElement("iframe"));
    const inside = frame.contentDocument as Document;
    const input = inside.body.appendChild(inside.createElement("input"));
    input.focus();
    return {
      held: () => document.activeElement === frame && inside.activeElement === input,
    };
  },
  "a field in an open shadow root": () => shadowField("open"),
  "a field in a closed shadow root": () => shadowField("closed"),
  "a button": () => {
    const button = document.body.appendChild(document.createElement("button"));
    button.focus();
    return { held: () => document.activeElement === button };
  },
  "a link": () => {
    const link = document.body.appendChild(document.createElement("a"));
    link.href = "#elsewhere";
    link.textContent = "elsewhere";
    link.focus();
    return { held: () => document.activeElement === link };
  },
};

function shadowField(mode: ShadowRootMode): { held: () => boolean } {
  const host = document.body.appendChild(document.createElement("div"));
  const inside = host.attachShadow({ mode });
  const input = inside.appendChild(document.createElement("input"));
  input.focus();
  return { held: () => document.activeElement === host && inside.activeElement === input };
}

const DRAWS: Record<string, (host: HTMLElement) => void> = {
  approval: (host) => void requestApproval(host, {}),
  confirmation: (host) => void requestConfirmation(host, { toolName: "delete_rows", args: {} }),
  "free-text question": (host) => void requestQuestion(host, { question: "Which?" }),
  "question with options": (host) =>
    void requestQuestion(host, { question: "Which?", options: ["A", "B"] }),
};

describe.each(Object.entries(HOLDERS))("focus held by %s", (_name, hold) => {
  it.each(Object.entries(DRAWS))("stays there when a bare %s card is drawn", (_kind, draw) => {
    const { held } = hold();
    expect(held()).toBe(true);
    expect(document.hasFocus()).toBe(true);
    draw(document.body.appendChild(document.createElement("div")));
    expect(held()).toBe(true);
  });
});

/** An approval card with an Always allow box, on a connector's call. */
function connectorApproval(host: HTMLElement, signal: AbortSignal): Promise<boolean> {
  return requestApproval(
    host,
    {},
    {
      signal,
      metadata: { connector: { id: "c1", name: "Files", host: "files.example", editable: true } },
      alwaysAllow: { tool: "delete_rows", save: async () => ({ kind: "saved" }) },
    },
  );
}

/** A way to answer a card while one of its controls has focus. */
const ANSWERS = [
  {
    by: "its Approve button",
    draw: connectorApproval,
    control: ".approval-btn--approve",
    stop: false,
  },
  { by: "its Deny button", draw: connectorApproval, control: ".approval-btn--deny", stop: false },
  { by: "a Stop on its box", draw: connectorApproval, control: "input", stop: true },
  {
    by: "a confirmation's Confirm button",
    draw: (host: HTMLElement) => requestConfirmation(host, { toolName: "delete_rows", args: {} }),
    control: ".confirm-btn--confirm",
    stop: false,
  },
];

describe("an approval asked in the frame the card before it was answered", () => {
  it.each(ANSWERS)("takes focus, the first answered by $by", ({ draw, control, stop }) => {
    dropFocus();
    const host = document.body.appendChild(document.createElement("div"));
    const run = new AbortController();
    void draw(host, run.signal);
    const answered = host.querySelector(control) as HTMLElement;
    answered.focus();
    expect(document.activeElement).toBe(answered);
    if (stop) {
      run.abort();
    } else {
      answered.click();
    }

    void requestApproval(host, {});

    expect(document.activeElement).toBe([...host.querySelectorAll(".approval")].at(-1));
  });
});

/** A same-origin frame on the page, with a place in it for a card. */
function frame(): { readonly view: Window; readonly doc: Document; readonly host: HTMLElement } {
  const node = document.body.appendChild(document.createElement("iframe"));
  const doc = node.contentDocument as Document;
  const host = doc.body.appendChild(doc.createElement("div"));
  return { view: node.contentWindow as Window, doc, host };
}

describe.each(Object.entries(DRAWS))("a bare %s card drawn in a frame", (_kind, draw) => {
  it("leaves focus with a field of the page around it", async () => {
    const { doc, host } = frame();
    const input = document.body.appendChild(document.createElement("input"));
    input.focus();
    expect(doc.hasFocus()).toBe(false);

    draw(host);

    expect(document.activeElement).toBe(input);
    await userEvent.keyboard("x");
    expect(input.value).toBe("x");
  });

  it("takes focus where the frame has it and nothing holds it", () => {
    const { view, doc, host } = frame();
    view.focus();
    expect(doc.hasFocus()).toBe(true);
    expect(doc.activeElement).toBe(doc.body);

    draw(host);

    expect(host.contains(doc.activeElement)).toBe(true);
  });
});

describe("a confirmation a host's renderer asks", () => {
  it("moves no focus while the renderer asks, and none to the card that follows its failure", async () => {
    const { el, land } = mount(askConfirmation);
    let fail: () => void = () => {};
    const renderer = vi.fn(
      () =>
        new Promise<boolean>((_resolve, reject) => {
          fail = () => reject(new Error("no dialog"));
        }),
    );
    el.confirmationRenderer = renderer;
    await sendFromComposer(el);
    land();
    await vi.waitFor(() => expect(renderer).toHaveBeenCalledOnce());
    expect(root(el).activeElement).toBe(composer(el));

    fail();
    await vi.waitFor(() => expect(root(el).querySelector(".confirm")).not.toBeNull());
    expect(root(el).activeElement).toBe(composer(el));
  });

  it("focuses that card, not a button in it, when nothing holds focus", async () => {
    const { el, land } = mount(askConfirmation);
    const renderer = vi.fn(() => Promise.reject(new Error("no dialog")));
    el.confirmationRenderer = renderer;
    await sendFromComposer(el);
    dropFocus();
    land();
    await vi.waitFor(() => expect(renderer).toHaveBeenCalledOnce());
    await vi.waitFor(() => expect(root(el).activeElement?.className).toBe("confirm"));
  });
});
