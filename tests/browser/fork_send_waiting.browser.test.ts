import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { FakeAgUiServer } from "../helpers/fake_ag_ui_server.js";

beforeAll(() => {
  defineChat();
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

async function mount() {
  document.body.replaceChildren();
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("data-runs-url", "/agent/runs/");
  el.setAttribute("data-threads-url", "/agent/threads/");
  el.setAttribute("placement", "page");
  document.body.append(el);
  await vi.waitFor(() => expect(el.hasAttribute("data-restoring")).toBe(false));
  const root = el.shadowRoot as ShadowRoot;
  return { el, root, input: root.querySelector("textarea.input") as HTMLTextAreaElement };
}

it("shows a turn above the composer while its fork is read, then below the earlier ones", async () => {
  const server = new FakeAgUiServer();
  vi.stubGlobal("fetch", server.fetch);
  server.seed("source", "one", "first");
  server.threadsDown = true;
  const first = await mount();
  first.el.openCheckpoints();
  await vi.waitFor(() => expect(first.root.querySelector(".checkpoint-fork")).not.toBeNull());
  first.input.value = "instead";
  first.root.querySelector<HTMLButtonElement>(".checkpoint-fork")?.click();
  await vi.waitFor(() => expect(first.el.running).toBe(false));
  await vi.waitFor(() => expect(first.root.textContent).toContain("ok"));

  const { root, input } = await mount();
  server.threadsDown = false;
  let open: () => void = () => {};
  server.gate = new Promise((resolve) => {
    open = resolve;
  });
  input.value = "go on";
  root.querySelector<HTMLButtonElement>("button.send")?.click();
  await new Promise((resolve) => setTimeout(resolve, 50));

  const chip = root.querySelector<HTMLElement>(".queued-chip");
  expect(chip?.textContent).toBe("go on");
  const box = (chip as HTMLElement).getBoundingClientRect();
  expect(box.height).toBeGreaterThan(10);
  expect(box.bottom).toBeLessThanOrEqual(input.getBoundingClientRect().top);
  // On top where it is drawn, not behind the composer or past the panel's edge.
  expect(root.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)).toBe(chip);

  open();
  await vi.waitFor(() => expect(root.querySelectorAll(".message")).toHaveLength(6));
  expect(chip?.isConnected).toBe(false);
  const bubbles = [...root.querySelectorAll<HTMLElement>(".message--user")].map((bubble) => ({
    text: bubble.textContent,
    top: bubble.getBoundingClientRect().top,
  }));
  bubbles.sort((a, b) => a.top - b.top);
  expect(bubbles.map(({ text }) => text)).toEqual([
    expect.stringContaining("one"),
    expect.stringContaining("instead"),
    expect.stringContaining("go on"),
  ]);
});
