import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { DEFAULT_UI_STRINGS } from "../../src/ui/ui_strings.js";
import { type Emit, makeFakeAgent } from "../helpers/fake_agent.js";

/**
 * The `pending` slot, measured: which of the host's loader and the built-in
 * indicator is laid out is the engine's answer, not the DOM's. Fallback content
 * stays in the tree either way, so only a box tells them apart.
 */

interface Mounted {
  readonly root: ShadowRoot;
  readonly emit: () => Emit;
  readonly finish: () => void;
}

function mount(loader?: HTMLElement): Mounted {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("placement", "page");
  let emit: Emit | undefined;
  let finish = (): void => {};
  el.agentFactory = () =>
    makeFakeAgent({
      script: (given) => {
        emit = given;
        given.runStart();
        return new Promise<void>((resolve) => {
          finish = resolve;
        });
      },
    }).agent;
  if (loader !== undefined) {
    el.append(loader);
  }
  document.body.append(el);
  const root = el.shadowRoot as ShadowRoot;
  return {
    root,
    emit: () => emit as Emit,
    finish: () => finish(),
  };
}

function brandLoader(): HTMLElement {
  const loader = document.createElement("div");
  loader.slot = "pending";
  loader.textContent = "Brewing";
  return loader;
}

async function send({ root }: Mounted): Promise<void> {
  const input = root.querySelector<HTMLTextAreaElement>(".input") as HTMLTextAreaElement;
  input.value = "hello";
  root.querySelector<HTMLButtonElement>(".send")?.click();
  await vi.waitFor(() => expect(root.querySelector(".pending")).not.toBeNull());
}

function widthOf(root: ShadowRoot, selector: string): number {
  return (root.querySelector(selector) as HTMLElement).offsetWidth;
}

describe("the pending slot", () => {
  beforeAll(() => {
    defineChat();
  });

  afterEach(() => {
    document.body.replaceChildren();
    sessionStorage.clear();
    localStorage.clear();
  });

  it("shows a slotted loader in place of the built-in indicator while a run is pending", async () => {
    const loader = brandLoader();
    const chat = mount(loader);
    expect(loader.offsetWidth).toBe(0);

    await send(chat);

    expect(loader.offsetWidth).toBeGreaterThan(0);
    expect(widthOf(chat.root, ".pending")).toBe(0);
    for (const dot of chat.root.querySelectorAll<HTMLElement>(".pending-dot")) {
      expect(dot.offsetWidth).toBe(0);
    }

    chat.emit().text("Here");
    await vi.waitFor(() => expect(loader.offsetWidth).toBe(0));
    chat.finish();
  });

  it("does not stretch a slotted loader across the answer", async () => {
    const loader = brandLoader();
    const chat = mount(loader);
    await send(chat);

    expect(loader.offsetWidth).toBeLessThan(widthOf(chat.root, ".answer") / 2);
    chat.finish();
  });

  it("lets a loader that asks for the full width have it", async () => {
    const loader = brandLoader();
    loader.style.width = "100%";
    const chat = mount(loader);
    await send(chat);

    expect(loader.offsetWidth).toBe(widthOf(chat.root, ".answer"));
    chat.finish();
  });

  it("still announces the run to a screen reader with a loader slotted", async () => {
    const chat = mount(brandLoader());
    await send(chat);

    expect(chat.root.querySelector(".sr-only")?.textContent).toBe(
      DEFAULT_UI_STRINGS.announceResponding,
    );
    chat.finish();
  });

  it("draws the built-in dots, hugging the start of the answer, with nothing slotted", async () => {
    const chat = mount();
    await send(chat);

    const dots = [...chat.root.querySelectorAll<HTMLElement>(".pending-dot")];
    expect(dots.map((dot) => dot.offsetWidth)).toEqual([6, 6, 6]);
    // Three 6px dots, two 4px gaps and 14px of padding on each side.
    expect(widthOf(chat.root, ".pending")).toBe(54);
    chat.finish();
  });
});
