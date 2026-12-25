/**
 * `confirmationRenderer`: a host's own UI in place of the confirmation card. Each test sets the
 * public property on the element and reads what ran, what the agent was told and what was drawn.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import type { ConfirmationRenderer } from "../src/index.js";
import { type FakeAgentHandle, makeFakeAgent } from "./helpers/fake_agent.js";

defineChat();

const DECLINED = "User declined the action.";
const ARGS = { id: 7, tags: ["draft"] };

beforeEach(() => {
  document.body.innerHTML = "";
  sessionStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

interface Mounted {
  readonly el: AgUiChat;
  readonly root: ShadowRoot;
  readonly handle: FakeAgentHandle;
  readonly handler: ReturnType<typeof vi.fn>;
}

/** An element whose every turn calls `delete_record` once, a destructive tool. */
function mount(
  attributes: Record<string, string> = {},
  parameters: Record<string, unknown> = {},
): Mounted {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  for (const [name, value] of Object.entries(attributes)) {
    el.setAttribute(name, value);
  }
  let calls = 0;
  const handle = makeFakeAgent({
    script: (emit) => {
      emit.runStart();
      if (handle.messages.at(-1)?.role === "user") {
        calls += 1;
        emit.toolCall(`call-${calls}`, "delete_record", structuredClone(ARGS));
      }
      emit.runEnd();
    },
  });
  el.agentFactory = () => handle.agent;
  const handler = vi.fn(() => "deleted");
  el.registerTool({
    name: "delete_record",
    description: "Delete a record",
    parameters: { type: "object", "x-destructive": true, ...parameters },
    handler,
  });
  document.body.appendChild(el);
  return { el, root: el.shadowRoot as ShadowRoot, handle, handler };
}

async function flush(): Promise<void> {
  for (let i = 0; i < 30; i += 1) {
    await Promise.resolve();
  }
}

async function send({ root }: Mounted): Promise<void> {
  const input = root.querySelector<HTMLTextAreaElement>(".input") as HTMLTextAreaElement;
  input.value = "delete record 7";
  root.querySelector<HTMLButtonElement>(".send")?.click();
  await flush();
}

function toolCard(root: ShadowRoot): HTMLElement {
  return [...root.querySelectorAll<HTMLElement>(".tool-call")].at(-1) as HTMLElement;
}

function toolResult(handle: FakeAgentHandle): unknown {
  return handle.messages.find((message) => message.role === "tool")?.content;
}

/** A renderer the test answers itself, with every call it was given. */
function held() {
  const calls: Parameters<ConfirmationRenderer>[] = [];
  let resolve: (value: boolean) => void = () => {};
  let reject: (error: Error) => void = () => {};
  const renderer = vi.fn<ConfirmationRenderer>((request, options) => {
    calls.push([request, options]);
    return new Promise<boolean>((res, rej) => {
      resolve = res;
      reject = rej;
    });
  });
  return {
    renderer,
    calls,
    answer: async (value: unknown) => {
      resolve(value as boolean);
      await flush();
    },
    /** Answer without letting anything run after it. */
    answerNow: (value: boolean) => resolve(value),
    fail: async () => {
      reject(new Error("dialog library not loaded"));
      await flush();
    },
  };
}

describe("a confirmationRenderer that answers", () => {
  it("runs the call on true, with no built-in card", async () => {
    const mounted = mount({}, { "x-confirm": "Delete it?" });
    const host = held();
    mounted.el.confirmationRenderer = host.renderer;
    await send(mounted);

    expect(mounted.root.querySelector(".confirm")).toBeNull();
    expect(host.renderer).toHaveBeenCalledOnce();
    expect(host.renderer.mock.contexts[0]).toBe(mounted.el);
    expect(host.calls[0]?.[0]).toEqual({
      toolName: "delete_record",
      args: ARGS,
      message: "Delete it?",
    });
    expect(host.calls[0]?.[1].signal.aborted).toBe(false);
    expect(toolCard(mounted.root).hasAttribute("data-asking")).toBe(true);
    expect(mounted.handler).not.toHaveBeenCalled();

    await host.answer(true);
    expect(mounted.handler).toHaveBeenCalledOnce();
    expect(toolCard(mounted.root).hasAttribute("data-asking")).toBe(false);
    expect(toolCard(mounted.root).getAttribute("data-decision")).toBe("approved");
    expect(toolCard(mounted.root).getAttribute("data-status")).toBe("done");
    expect(toolResult(mounted.handle)).toBe(JSON.stringify("deleted"));
  });

  it.each([
    ["false", false],
    ["undefined", undefined],
    ["a truthy value that is not true", "cancel"],
  ])("declines the call on %s, and the run carries on", async (_name, value) => {
    const mounted = mount();
    const host = held();
    mounted.el.confirmationRenderer = host.renderer;
    await send(mounted);
    expect(host.renderer).toHaveBeenCalledOnce();
    expect(host.calls[0]?.[0]).not.toHaveProperty("message");

    await host.answer(value);
    expect(mounted.handler).not.toHaveBeenCalled();
    expect(toolCard(mounted.root).hasAttribute("data-asking")).toBe(false);
    expect(toolCard(mounted.root).getAttribute("data-decision")).toBe("declined");
    expect(toolCard(mounted.root).getAttribute("data-status")).toBe("declined");
    expect(toolResult(mounted.handle)).toBe(DECLINED);
    expect(mounted.handle.runParams).toHaveLength(2);
  });

  it("runs the call as the agent made it, whatever the renderer does to its request", async () => {
    const mounted = mount();
    mounted.el.confirmationRenderer = async (request) => {
      request.args["id"] = 8;
      (request.args["tags"] as string[]).push("changed");
      return true;
    };
    await send(mounted);
    expect(mounted.root.querySelector(".confirm")).toBeNull();
    expect(mounted.handler).toHaveBeenCalledWith(ARGS, "call-1");
  });

  it("is not asked about a call no rule gates", async () => {
    const mounted = mount();
    const host = held();
    mounted.el.confirmationRenderer = host.renderer;
    mounted.el.confirmPredicate = () => false;
    await send(mounted);
    expect(host.renderer).not.toHaveBeenCalled();
    expect(mounted.handler).toHaveBeenCalledOnce();
  });
});

describe("a confirmationRenderer that fails", () => {
  it.each<[string, () => Promise<boolean>]>([
    [
      "throws",
      () => {
        throw new Error("dialog library not loaded");
      },
    ],
    ["rejects", () => Promise.reject(new Error("dialog library not loaded"))],
  ])("hands the question to the built-in card when it %s", async (_how, fail) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const mounted = mount();
    const renderer = vi.fn(fail);
    mounted.el.confirmationRenderer = renderer;
    await send(mounted);

    expect(renderer).toHaveBeenCalledOnce();
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("confirmationRenderer failed for tool delete_record"),
      expect.objectContaining({ message: "dialog library not loaded" }),
    );
    expect(mounted.root.querySelector(".confirm")).not.toBeNull();
    expect(mounted.root.querySelector(".confirm-btn--always")).not.toBeNull();
    expect(toolCard(mounted.root).hasAttribute("data-asking")).toBe(true);
    expect(mounted.handler).not.toHaveBeenCalled();

    mounted.root.querySelector<HTMLButtonElement>(".confirm-btn--confirm")?.click();
    await flush();
    expect(mounted.handler).toHaveBeenCalledOnce();
    expect(toolCard(mounted.root).getAttribute("data-status")).toBe("done");
  });
});

describe("a confirmationRenderer still asking when the run ends", () => {
  it("declines at once on Stop, and a later true runs nothing", async () => {
    const mounted = mount();
    const host = held();
    mounted.el.confirmationRenderer = host.renderer;
    await send(mounted);
    expect(host.renderer).toHaveBeenCalledOnce();

    mounted.el.stop();
    await flush();
    // The renderer has not answered: the run ends without it, as with the built-in card.
    expect(host.calls[0]?.[1].signal.aborted).toBe(true);
    expect(toolCard(mounted.root).hasAttribute("data-asking")).toBe(false);
    expect(toolCard(mounted.root).getAttribute("data-status")).toBe("declined");
    expect(mounted.el.running).toBe(false);

    await host.answer(true);
    expect(mounted.handler).not.toHaveBeenCalled();
    expect(toolCard(mounted.root).getAttribute("data-status")).toBe("declined");
    expect(mounted.handle.runParams).toHaveLength(1);
  });

  it("draws no card and warns of nothing when it rejects on the signal", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const mounted = mount();
    const renderer = vi.fn<ConfirmationRenderer>(
      (_request, { signal }) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener("abort", () => reject(new DOMException("Gone", "AbortError")));
        }),
    );
    mounted.el.confirmationRenderer = renderer;
    await send(mounted);
    expect(renderer).toHaveBeenCalledOnce();

    mounted.el.stop();
    await flush();
    expect(mounted.root.querySelector(".confirm")).toBeNull();
    expect(toolCard(mounted.root).getAttribute("data-status")).toBe("declined");
    expect(warn).not.toHaveBeenCalled();
  });

  it("draws no card when it stops the run itself and then throws", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const mounted = mount();
    const renderer = vi.fn(() => {
      mounted.el.stop();
      throw new Error("closed");
    });
    mounted.el.confirmationRenderer = renderer;
    await send(mounted);
    expect(renderer).toHaveBeenCalledOnce();
    expect(mounted.root.querySelector(".confirm")).toBeNull();
    expect(mounted.handler).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });

  it("does not run a call answered in the same task as Stop, and records the answer", async () => {
    const mounted = mount();
    const host = held();
    mounted.el.confirmationRenderer = host.renderer;
    await send(mounted);
    expect(host.renderer).toHaveBeenCalledOnce();
    host.calls[0]?.[1].onAlwaysAllow?.();
    host.answerNow(true);
    mounted.el.stop();
    await flush();
    expect(mounted.handler).not.toHaveBeenCalled();
    expect(toolCard(mounted.root).getAttribute("data-decision")).toBe("approved");
    expect(toolCard(mounted.root).getAttribute("data-status")).toBe("interrupted");

    // Nothing ran on that answer, so nothing is waived by it either.
    await send(mounted);
    expect(host.renderer).toHaveBeenCalledTimes(2);
  });

  it("draws nothing into a new chat, and runs nothing", async () => {
    const mounted = mount();
    const host = held();
    mounted.el.confirmationRenderer = host.renderer;
    await send(mounted);
    expect(host.renderer).toHaveBeenCalledOnce();
    mounted.el.newChat();
    await flush();
    await host.answer(true);
    expect(mounted.handler).not.toHaveBeenCalled();
    expect(mounted.root.querySelector(".tool-call, .confirm, .pending")).toBeNull();
    expect(mounted.el.hasAttribute("data-empty")).toBe(true);
  });

  it("gives the next principal neither the call nor its waiver", async () => {
    const mounted = mount({ "user-key": "alice" });
    const host = held();
    mounted.el.confirmationRenderer = host.renderer;
    await send(mounted);
    expect(host.renderer).toHaveBeenCalledOnce();
    host.calls[0]?.[1].onAlwaysAllow?.();
    host.answerNow(true);
    mounted.el.setAttribute("user-key", "bob");
    await flush();
    host.calls[0]?.[1].onAlwaysAllow?.();
    await flush();
    expect(mounted.handler).not.toHaveBeenCalled();
    expect(mounted.root.querySelector(".tool-call, .confirm, .pending")).toBeNull();

    await send(mounted);
    expect(host.renderer).toHaveBeenCalledTimes(2);
  });
});

describe("the waiver a confirmationRenderer may offer", () => {
  it("stops the asking for the session once the call is approved with it", async () => {
    const mounted = mount();
    const host = held();
    mounted.el.confirmationRenderer = host.renderer;
    await send(mounted);
    expect(host.calls[0]?.[1].onAlwaysAllow).toBeTypeOf("function");
    host.calls[0]?.[1].onAlwaysAllow?.();
    await host.answer(true);
    expect(mounted.handler).toHaveBeenCalledOnce();

    await send(mounted);
    expect(host.renderer).toHaveBeenCalledOnce();
    expect(mounted.root.querySelector(".confirm")).toBeNull();
    expect(mounted.handler).toHaveBeenCalledTimes(2);
  });

  it("is not granted by a call that was then declined", async () => {
    const mounted = mount();
    const host = held();
    mounted.el.confirmationRenderer = host.renderer;
    await send(mounted);
    host.calls[0]?.[1].onAlwaysAllow?.();
    await host.answer(false);
    await send(mounted);
    expect(host.renderer).toHaveBeenCalledTimes(2);
    expect(mounted.handler).not.toHaveBeenCalled();
  });

  it("is not granted by an approval that did not ask for it", async () => {
    const mounted = mount();
    const host = held();
    mounted.el.confirmationRenderer = host.renderer;
    await send(mounted);
    await host.answer(true);
    await send(mounted);
    expect(host.renderer).toHaveBeenCalledTimes(2);
  });

  it("is not offered where confirmPredicate gated the call", async () => {
    const mounted = mount();
    const host = held();
    mounted.el.confirmationRenderer = host.renderer;
    mounted.el.confirmPredicate = () => true;
    await send(mounted);
    expect(host.renderer).toHaveBeenCalledOnce();
    expect(host.calls[0]?.[1]).not.toHaveProperty("onAlwaysAllow");
  });
});

describe("a tool catalog that lands while a confirmationRenderer asks", () => {
  /** The one catalog fetch, answered by the returned function; it names the arguments. */
  function holdCatalog(): () => Promise<void> {
    let answer: (response: unknown) => void = () => {};
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise((resolve) => {
            answer = resolve;
          }),
      ),
    );
    return async () => {
      const titles = { id: { title: "Record" } };
      const catalog = [{ name: "delete_record", summary: "Delete a record", arguments: titles }];
      answer({ json: () => Promise.resolve(catalog) });
      await flush();
    };
  }

  function labels(root: ShadowRoot): (string | null)[] {
    return [...root.querySelectorAll(".confirm .tool-call-field-label")].map(
      (label) => label.textContent,
    );
  }

  it("neither asks it again nor draws a card", async () => {
    const land = holdCatalog();
    const mounted = mount({ "data-tools-url": "/tools/" });
    const host = held();
    mounted.el.confirmationRenderer = host.renderer;
    await send(mounted);
    await land();
    expect(host.renderer).toHaveBeenCalledOnce();
    expect(mounted.root.querySelector(".confirm")).toBeNull();
    await host.answer(true);
    expect(mounted.handler).toHaveBeenCalledOnce();
  });

  it("titles the built-in card, whether it lands before the renderer fails or after", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    for (const order of ["before", "after"]) {
      const land = holdCatalog();
      const mounted = mount({ "data-tools-url": "/tools/" });
      const host = held();
      mounted.el.confirmationRenderer = host.renderer;
      await send(mounted);
      if (order === "before") {
        await land();
        await host.fail();
      } else {
        await host.fail();
        expect(labels(mounted.root)).not.toContain("Record");
        await land();
      }
      expect(labels(mounted.root), order).toContain("Record");
      expect(host.renderer).toHaveBeenCalledOnce();
      mounted.el.remove();
    }
  });
});
