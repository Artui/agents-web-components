import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { MentionsServer, mentionsAnswer } from "../helpers/mentions_server.js";

let server: MentionsServer;

beforeEach(() => {
  defineChat();
  sessionStorage.clear();
  server = new MentionsServer();
  vi.stubGlobal("fetch", server.fetch);
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

async function mount() {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("data-mentions-url", "/agent/mentions/");
  el.setAttribute("placement", "inline");
  el.style.height = "500px";
  document.body.appendChild(el);
  const root = el.shadowRoot as ShadowRoot;
  const input = root.querySelector("textarea") as HTMLTextAreaElement;
  const palette = root.querySelector("#mention-palette") as HTMLElement;
  await vi.waitFor(() => expect(server.requests).toContain("/agent/mentions/"));
  await new Promise((resolve) => setTimeout(resolve, 50));
  input.focus();
  const rows = () => [...palette.querySelectorAll<HTMLElement>("[role=option]")];
  const opened = () => vi.waitFor(() => expect(rows().length).toBeGreaterThan(0));
  return { el, root, input, palette, rows, opened };
}

/** Long enough for a search to have gone out and been answered. */
const quiet = () => new Promise((resolve) => setTimeout(resolve, 300));

it("puts a person chosen in the middle of a sentence in place, and sends the reference", async () => {
  const { input, opened } = await mount();
  await userEvent.keyboard("Ask  about the plan");
  input.setSelectionRange(4, 4);
  await userEvent.keyboard("@ana");
  await opened();
  await userEvent.keyboard("{Enter}");
  expect(input.value).toBe("Ask @Ana Silva about the plan");
  expect([input.selectionStart, input.selectionEnd]).toEqual([14, 14]);

  await userEvent.keyboard("{Enter}");
  await vi.waitFor(() => expect(server.runs).toHaveLength(1));
  const message = server.runs[0]?.messages.at(-1);
  expect(message?.content).toBe("Ask @Ana Silva about the plan");
  expect(message?.metadata?.["mentions"]).toEqual([
    { id: "42", kind: "person", label: "Ana Silva", text: "@Ana Silva" },
  ]);
});

it("takes a click on a row, with focus and the caret left in the field", async () => {
  const { root, input, rows, opened } = await mount();
  await userEvent.keyboard("Hi @");
  await opened();
  await userEvent.click(rows()[1] as HTMLElement);
  expect(input.value).toBe("Hi @Anders Berg");
  expect(root.activeElement).toBe(input);
  await userEvent.keyboard("!");
  expect(input.value).toBe("Hi @Anders Berg!");
});

it("takes out all of a chosen mention at one Backspace, and its reference with it", async () => {
  const { input, opened } = await mount();
  await userEvent.keyboard("Ask @ana");
  await opened();
  await userEvent.keyboard("{Tab}");
  expect(input.value).toBe("Ask @Ana Silva");
  await userEvent.keyboard("{Backspace}");
  expect(input.value).toBe("Ask ");
  // An ordinary Backspace still takes one character, and a retyped name is plain text.
  await userEvent.keyboard("{Backspace}{Backspace}k @Ana Silva now{Enter}");
  await vi.waitFor(() => expect(server.runs).toHaveLength(1));
  expect(server.runs[0]?.messages.at(-1)?.content).toBe("Ask @Ana Silva now");
  expect(server.runs[0]?.messages.at(-1)?.metadata?.["mentions"]).toBeUndefined();
});

it.each(["a@b.com", "# Heading", "/#"])(
  "opens nothing for %s, and Enter sends it",
  async (text) => {
    const { palette } = await mount();
    await userEvent.keyboard(text);
    await quiet();
    expect(palette.hidden).toBe(true);
    // A lone trigger at the start of a line is a mention being typed until the space after it.
    expect(server.searches.filter((asked) => asked.get("q") !== "")).toEqual([]);
    await userEvent.keyboard("{Enter}");
    await vi.waitFor(() => expect(server.runs[0]?.messages.at(-1)?.content).toBe(text));
  },
);

it("sends on Enter while the search is out, and when it found nothing", async () => {
  const { palette } = await mount();
  let answer: (response: Response) => void = () => {};
  server.next.push(() => new Promise((resolve) => (answer = resolve)));
  await userEvent.keyboard("@ana");
  await vi.waitFor(() => expect(server.searches).toHaveLength(1));
  await userEvent.keyboard("{Enter}");
  await vi.waitFor(() => expect(server.runs).toHaveLength(1));
  answer(mentionsAnswer("matches"));
  await quiet();
  expect(palette.hidden).toBe(true);

  await userEvent.keyboard("@zzz");
  await vi.waitFor(() => expect(server.searches).toHaveLength(2));
  await quiet();
  expect(palette.hidden).toBe(true);
  await userEvent.keyboard("{Enter}");
  await vi.waitFor(() => expect(server.runs).toHaveLength(2));
});

it("leaves Enter and the arrows to an input method that is composing", async () => {
  const { input, palette, rows, opened } = await mount();
  await userEvent.keyboard("@an");
  await opened();
  const press = (init: KeyboardEventInit) =>
    input.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }));
  expect(press({ key: "ArrowDown", isComposing: true })).toBe(true);
  expect(press({ key: "Enter", isComposing: true })).toBe(true);
  // Safari ends the composition before the key arrives, and marks it by its code alone.
  expect(press({ key: "Enter", keyCode: 229 } as KeyboardEventInit)).toBe(true);
  expect(input.value).toBe("@an");
  expect(palette.hidden).toBe(false);
  expect(rows()[0]?.getAttribute("aria-selected")).toBe("true");
  expect(server.runs).toEqual([]);
});

it("names the active row from the field, and scrolls it into view", async () => {
  const { root, input, palette, rows, opened } = await mount();
  const many = Array.from({ length: 30 }, (_, at) => ({
    id: String(at),
    kind: "person",
    label: `Person ${at}`,
  }));
  server.next.push(() => Response.json(many));
  await userEvent.keyboard("@");
  await opened();
  const active = () => root.getElementById(input.getAttribute("aria-activedescendant") ?? "");
  expect(input.getAttribute("aria-controls")).toBe(palette.id);
  expect(palette.getAttribute("role")).toBe("listbox");
  expect(palette.getAttribute("aria-label")).toBe("People");
  expect(active()).toBe(rows()[0]);
  await userEvent.keyboard("{ArrowUp}");
  expect(active()).toBe(rows()[29]);
  const box = palette.getBoundingClientRect();
  const row = (rows()[29] as HTMLElement).getBoundingClientRect();
  expect(row.bottom).toBeLessThanOrEqual(box.bottom);
  expect(row.top).toBeGreaterThanOrEqual(box.top);
  await userEvent.keyboard("{Escape}");
  expect(palette.hidden).toBe(true);
  expect(input.hasAttribute("aria-activedescendant")).toBe(false);
  expect(root.activeElement).toBe(input);
});

it("shows which row is active, as the / palette does", async () => {
  const { el, root, input, rows, opened } = await mount();
  const backgrounds = (items: HTMLElement[]) =>
    items.map((item) => getComputedStyle(item).backgroundColor);
  await userEvent.keyboard("@an");
  await opened();
  const [active, resting] = backgrounds(rows());
  expect(active).not.toBe(resting);

  el.setAttribute("data-slash-commands", "");
  el.setAttribute("data-skills", JSON.stringify(["a", "b"].map((name) => ({ name, title: name }))));
  el.remove();
  document.body.appendChild(el);
  input.value = "";
  input.focus();
  await userEvent.keyboard("/");
  const skills = () => [...root.querySelectorAll<HTMLElement>("[part~=skill-item]")];
  await vi.waitFor(() => expect(skills()).toHaveLength(2));
  expect(backgrounds(skills())).toEqual([active, resting]);
});

it("closes when the caret leaves the mention, and opens nothing when it comes back", async () => {
  const { input, palette, opened } = await mount();
  await userEvent.keyboard("Ask @an");
  await opened();
  await userEvent.keyboard("{ArrowLeft}");
  await vi.waitFor(() => expect(palette.hidden).toBe(true));
  await userEvent.keyboard("{ArrowRight}");
  await quiet();
  expect(palette.hidden).toBe(true);

  await userEvent.keyboard("a");
  await opened();
  // A click at the start of the field puts the caret before the mention.
  await userEvent.click(input, { position: { x: 2, y: 8 } });
  expect(input.selectionStart).toBeLessThan(4);
  expect(palette.hidden).toBe(true);
});

it("knows a chosen mention again after another is chosen, and one of two alike", async () => {
  const { input, palette, opened } = await mount();
  await userEvent.keyboard("@analy");
  await opened();
  await userEvent.keyboard("{Enter} @anders");
  await opened();
  await userEvent.keyboard("{Enter}");
  expect(input.value).toBe("@Analytics @Anders Berg");
  input.setSelectionRange(10, 10);
  await userEvent.keyboard("x{Backspace}");
  await quiet();
  expect(palette.hidden).toBe(true);
  expect(input.value).toBe("@Analytics @Anders Berg");

  input.setSelectionRange(input.value.length, input.value.length);
  await userEvent.keyboard(" @analy");
  await opened();
  await userEvent.keyboard("{Enter}{Backspace}");
  expect(input.value).toBe("@Analytics @Anders Berg ");
});
