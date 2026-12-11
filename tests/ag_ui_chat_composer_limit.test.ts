import { beforeEach, describe, expect, it } from "vitest";
import { ELEMENT_TAG, SUBMIT_EVENT } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import type { SubmitDetail } from "../src/core/events/submit_detail.js";
import { makeFakeAgent } from "./helpers/fake_agent.js";

defineChat();

function shadow(el: AgUiChat): ShadowRoot {
  const root = el.shadowRoot;
  if (root === null) {
    throw new Error("expected a shadow root");
  }
  return root;
}

function input(el: AgUiChat): HTMLTextAreaElement {
  const box = shadow(el).querySelector<HTMLTextAreaElement>("textarea");
  if (box === null) {
    throw new Error("expected a composer");
  }
  return box;
}

function counter(el: AgUiChat): HTMLElement {
  const found = shadow(el).querySelector<HTMLElement>(".composer-counter");
  if (found === null) {
    throw new Error("expected a composer counter");
  }
  return found;
}

function hint(el: AgUiChat): HTMLElement {
  const found = shadow(el).querySelector<HTMLElement>('[part="skill-hint"]');
  if (found === null) {
    throw new Error("expected a composer hint");
  }
  return found;
}

async function flush(): Promise<void> {
  for (let i = 0; i < 8; i += 1) {
    await Promise.resolve();
  }
}

/** A chat whose runs start and never finish, recording every message it sends. */
function mount(attributes: Record<string, string> = {}): { el: AgUiChat; sent: string[] } {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  for (const [name, value] of Object.entries(attributes)) {
    el.setAttribute(name, value);
  }
  const handle = makeFakeAgent({
    script: async (emit) => {
      emit.runStart();
      await new Promise<void>(() => {});
    },
  });
  el.agentFactory = () => handle.agent;
  const sent: string[] = [];
  el.addEventListener(SUBMIT_EVENT, (event) => {
    sent.push((event as CustomEvent<SubmitDetail>).detail.content);
  });
  document.body.append(el);
  return { el, sent };
}

function type(el: AgUiChat, text: string): void {
  const box = input(el);
  box.value = text;
  box.dispatchEvent(new Event("input"));
}

function pressEnter(el: AgUiChat): void {
  input(el).dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
}

describe("maxlength", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("is off by default: no cap on the field and no counter", () => {
    const { el } = mount();
    expect(el.maxLength).toBe(-1);
    expect(input(el).hasAttribute("maxlength")).toBe(false);
    type(el, "x".repeat(5000));
    expect(counter(el).hidden).toBe(true);
  });

  it("caps the field natively, so typing and paste stop at the limit", () => {
    const { el } = mount({ maxlength: "500" });
    expect(el.maxLength).toBe(500);
    expect(input(el).maxLength).toBe(500);
  });

  it("is a property that reflects the attribute, and a negative or non-integer clears it", () => {
    const { el } = mount();
    el.maxLength = 20;
    expect(el.getAttribute("maxlength")).toBe("20");
    expect(input(el).maxLength).toBe(20);
    el.maxLength = -1;
    expect(el.hasAttribute("maxlength")).toBe(false);
    expect(input(el).hasAttribute("maxlength")).toBe(false);
    el.maxLength = 12.5;
    expect(el.hasAttribute("maxlength")).toBe(false);
    el.setAttribute("maxlength", "lots");
    expect(el.maxLength).toBe(-1);
    expect(input(el).hasAttribute("maxlength")).toBe(false);
  });

  it("applies a limit set before the element connects", () => {
    const el = document.createElement(ELEMENT_TAG) as AgUiChat;
    el.maxLength = 40;
    document.body.append(el);
    expect(input(el).maxLength).toBe(40);
  });

  it("shows the counter from four fifths of the limit, with its text in strings", () => {
    const { el } = mount({ maxlength: "100" });
    type(el, "x".repeat(79));
    expect(counter(el).hidden).toBe(true);
    type(el, "x".repeat(80));
    expect(counter(el).hidden).toBe(false);
    expect(counter(el).textContent).toBe("80 / 100");
    expect(counter(el).dataset["state"]).toBe("near");
  });

  it("takes the counter's text from strings", () => {
    const el = document.createElement(ELEMENT_TAG) as AgUiChat;
    el.strings = { composerCount: "{count} of {max}" };
    el.setAttribute("maxlength", "10");
    document.body.append(el);
    type(el, "x".repeat(9));
    expect(counter(el).textContent).toBe("9 of 10");
  });

  it("follows a programmatic draft and clears on send", async () => {
    const { el } = mount({ maxlength: "10" });
    el.draft = "123456789";
    expect(counter(el).hidden).toBe(false);
    expect(counter(el).textContent).toBe("9 / 10");
    pressEnter(el);
    await flush();
    expect(counter(el).hidden).toBe(true);
  });

  it("does not send a message over the limit, and says why", async () => {
    const { el, sent } = mount({ maxlength: "10" });
    el.draft = "x".repeat(11);
    expect(counter(el).dataset["state"]).toBe("over");
    pressEnter(el);
    await flush();
    expect(sent).toEqual([]);
    expect(el.draft).toBe("x".repeat(11));
    expect(hint(el).hidden).toBe(false);
    expect(hint(el).textContent).toContain("10");
  });

  it("takes the too-long hint down when a script replaces the draft", async () => {
    const { el } = mount({ maxlength: "5" });
    el.draft = "123456789";
    pressEnter(el);
    await flush();
    expect(hint(el).hidden).toBe(false);
    el.draft = "ok";
    expect(hint(el).hidden).toBe(true);
  });

  it("measures the message as sent: surrounding whitespace does not count", async () => {
    const { el, sent } = mount({ maxlength: "5" });
    el.draft = "  12345  ";
    pressEnter(el);
    await flush();
    expect(sent).toEqual(["12345"]);
  });

  it("applies to a turn queued behind a running one", async () => {
    const { el, sent } = mount({ maxlength: "5" });
    type(el, "first");
    pressEnter(el);
    await flush();
    el.draft = "second";
    pressEnter(el);
    await flush();
    expect(shadow(el).querySelectorAll(".queued-chip")).toHaveLength(0);
    expect(el.draft).toBe("second");
    expect(sent).toEqual(["first"]);
  });

  it("leaves a host's own sendMessage alone", async () => {
    const { el, sent } = mount({ maxlength: "3" });
    void el.sendMessage("longer than three");
    await flush();
    expect(sent).toEqual(["longer than three"]);
  });
});
