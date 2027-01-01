import { afterEach, describe, expect, it, vi } from "vitest";
import type { A2uiHost } from "../src/a2ui/a2ui_host.js";
import { ChatGate } from "../src/a2ui/chat_gate.js";

type State = "running" | "asking";

/** An element with a chat's two flags, reflected as the chat reflects them. */
function chatElement() {
  const element = Object.assign(document.createElement("div"), { running: false, asking: false });
  const set = async (state: State, on: boolean): Promise<void> => {
    element[state] = on;
    element.toggleAttribute(`data-${state}`, on);
    // A mutation is told on a microtask, or later under happy-dom.
    await new Promise((resolve) => setTimeout(resolve));
  };
  return { chat: element as unknown as A2uiHost, set };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ChatGate", () => {
  it.each<State>(["running", "asking"])("is closed while the chat is %s alone", async (state) => {
    const { chat, set } = chatElement();
    const gate = new ChatGate(chat);
    const told = vi.fn();
    gate.subscribe(told);
    expect(gate.allows("go")).toBe(true);

    await set(state, true);
    expect(gate.allows("go")).toBe(false);
    await set(state, false);
    expect(gate.allows("go")).toBe(true);
    expect(told).toHaveBeenCalledTimes(2);
  });

  it("is closed at once for the first surface drawn in a chat already running", async () => {
    const { chat, set } = chatElement();
    await set("running", true);
    const gate = new ChatGate(chat);
    gate.subscribe(() => {});
    expect(gate.held).toBe(true);
  });

  it("watches the chat until the last surface leaves, and again for the next", async () => {
    const disconnect = vi.spyOn(MutationObserver.prototype, "disconnect");
    const { chat, set } = chatElement();
    const gate = new ChatGate(chat);
    const gone = vi.fn();
    const leaveFirst = gate.subscribe(gone);
    const leaveSecond = gate.subscribe(() => {});
    leaveFirst();
    expect(disconnect).not.toHaveBeenCalled();
    await set("running", true);
    expect([gate.held, gone.mock.calls.length]).toEqual([true, 0]);

    leaveSecond();
    expect(disconnect).toHaveBeenCalledTimes(1);
    await set("running", false);
    expect(gate.held).toBe(true);
    gate.subscribe(() => {});
    expect(gate.held).toBe(false);
  });

  it("is closed from a press until what it sends settles, however that ends", async () => {
    const { chat } = chatElement();
    const gate = new ChatGate(chat);
    gate.subscribe(() => {});
    let answer: (sent: boolean) => void = () => {};
    const sent = gate.press(
      () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    );
    expect(gate.held).toBe(true);
    answer(false);
    expect(await sent).toBe(false);
    expect(gate.held).toBe(false);

    await expect(gate.press(() => Promise.reject(new Error("offline")))).rejects.toThrow("offline");
    expect(gate.held).toBe(false);
  });

  it("lets go of a press when the last surface leaves, and its late end releases no newer one", async () => {
    const { chat } = chatElement();
    const gate = new ChatGate(chat);
    const answers: ((sent: boolean) => void)[] = [];
    const press = (): Promise<boolean> =>
      gate.press(() => new Promise((resolve) => answers.push(resolve)));
    const leave = gate.subscribe(() => {});
    const old = press();

    leave();
    gate.subscribe(() => {});
    expect(gate.held).toBe(false);

    const newer = press();
    answers[0]?.(true);
    await old;
    expect(gate.held).toBe(true);
    answers[1]?.(true);
    await newer;
    expect(gate.held).toBe(false);
  });

  it("leaves a chat that is no element to refuse a press itself", () => {
    const gate = new ChatGate({ running: true, asking: true } as unknown as A2uiHost);
    const leave = gate.subscribe(() => {});
    expect(gate.held).toBe(false);
    leave();
  });
});
