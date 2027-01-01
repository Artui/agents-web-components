import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import type { UiStrings } from "../../src/ui/ui_strings.js";
import { makeFakeAgent } from "../helpers/fake_agent.js";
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
  vi.restoreAllMocks();
});

async function mount(strings: Partial<UiStrings> = {}) {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.strings = strings;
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
  // Past the space that was there.
  expect([input.selectionStart, input.selectionEnd]).toEqual([15, 15]);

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
  expect(input.value).toBe("Hi @Anders Berg ");
  expect(root.activeElement).toBe(input);
  await userEvent.keyboard("!");
  expect(input.value).toBe("Hi @Anders Berg!");
});

it("takes out the space after a chosen mention, then all of it and its reference, by Backspace", async () => {
  const { input, opened } = await mount();
  await userEvent.keyboard("Ask @ana");
  await opened();
  await userEvent.keyboard("{Tab}");
  expect(input.value).toBe("Ask @Ana Silva ");
  await userEvent.keyboard("{Backspace}");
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
  await vi.waitFor(() => expect(palette.textContent).toBe("No matches"));
  await userEvent.keyboard("{Enter}");
  await vi.waitFor(() => expect(server.runs).toHaveLength(2));
  expect(server.runs[1]?.messages.at(-1)?.content).toBe("@zzz");
  expect(palette.hidden).toBe(true);
});

it("says that a first search is out once it is slow, in a row no key or press can choose", async () => {
  const { root, input, palette, rows, opened } = await mount();
  const answer = held();
  await userEvent.keyboard("@an");
  await vi.waitFor(() => expect(server.searches).toHaveLength(1));
  expect(palette.hidden).toBe(true);
  await vi.waitFor(() => expect(palette.textContent).toBe("Searching..."));
  const note = palette.querySelector("[part=mention-note]") as HTMLElement;
  const ring = note.querySelector("[part=spinner]") as HTMLElement;
  const box = note.getBoundingClientRect();
  const turning = ring.getBoundingClientRect();
  expect(turning.width).toBeGreaterThan(0);
  expect(turning.left).toBeGreaterThan(box.left);
  // One line with the note's own padding, and none of a paragraph's margins.
  expect(box.height).toBeLessThan(45);

  expect(rows()).toEqual([]);
  expect([palette.getAttribute("role"), input.getAttribute("aria-activedescendant")]).toEqual([
    null,
    null,
  ]);
  expect(root.querySelector(".sr-only[role=status]")?.textContent).toBe("Searching...");
  await userEvent.click(note);
  expect([input.value, root.activeElement]).toEqual(["@an", input]);

  // Typing on keeps it, and the answer takes its place.
  const second = held();
  await userEvent.keyboard("a");
  await vi.waitFor(() => expect(server.searches).toHaveLength(2));
  expect(palette.textContent).toBe("Searching...");
  second(mentionsAnswer("matches"));
  await opened();
  expect(palette.textContent).not.toContain("Searching...");
  answer(mentionsAnswer("matches"));
});

it.each([
  ["Searching...", () => held()],
  ["No matches", () => server.next.push(() => Response.json([]))],
])(
  "lets Enter send over a row that says %s, and Escape and a space close it",
  async (said, next) => {
    const { input, palette } = await mount();
    const says = () => vi.waitFor(() => expect(palette.textContent).toBe(said));
    next();
    await userEvent.keyboard("Meet @ noon");
    input.setSelectionRange(6, 6);
    await userEvent.keyboard("x");
    await says();
    await userEvent.keyboard(" ");
    expect(palette.hidden).toBe(true);

    next();
    input.select();
    await userEvent.keyboard("Meet @");
    await says();
    await userEvent.keyboard("{Escape}");
    expect([palette.hidden, input.value]).toEqual([true, "Meet @"]);

    next();
    input.select();
    await userEvent.keyboard("Mail @");
    await says();
    await userEvent.keyboard("{Enter}");
    await vi.waitFor(() => expect(server.runs).toHaveLength(1));
    expect(server.runs[0]?.messages.at(-1)?.content).toBe("Mail @");
    expect([palette.hidden, input.value]).toEqual([true, ""]);
  },
);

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
  await userEvent.keyboard("{Enter}@anders");
  await opened();
  await userEvent.keyboard("{Enter}");
  expect(input.value).toBe("@Analytics @Anders Berg ");
  input.setSelectionRange(10, 10);
  await userEvent.keyboard("x{Backspace}");
  await quiet();
  expect(palette.hidden).toBe(true);
  expect(input.value).toBe("@Analytics @Anders Berg ");

  input.setSelectionRange(input.value.length, input.value.length);
  await userEvent.keyboard("@analy");
  await opened();
  await userEvent.keyboard("{Enter}{Backspace}{Backspace}");
  expect(input.value).toBe("@Analytics @Anders Berg ");
});

/** A search the test answers when it likes. */
function held(): (response: Response) => void {
  let answer: (response: Response) => void = () => {};
  server.next.push(() => new Promise((resolve) => (answer = resolve)));
  return (response) => answer(response);
}

const end = (input: HTMLTextAreaElement) =>
  input.setSelectionRange(input.value.length, input.value.length);

it.each([
  ["a chosen one", "{Enter}", "@an"],
  ["an escaped one", "{Escape}", "@an"],
  ["an escaped one, by another trigger", "{Escape}", "#"],
])("opens for a mention typed over a selection that covered %s", async (_what, key, typed) => {
  const { input, palette, opened } = await mount();
  await userEvent.keyboard("@ana");
  await opened();
  await userEvent.keyboard(key);
  input.select();
  await userEvent.keyboard(typed);
  await vi.waitFor(() => expect([input.value, palette.hidden]).toEqual([typed, false]));
});

it("keeps an escaped mention closed when text goes in or out before it", async () => {
  const { input, palette, opened } = await mount();
  await userEvent.keyboard("@an");
  await opened();
  await userEvent.keyboard("{Escape}");
  input.setSelectionRange(0, 0);
  await userEvent.keyboard("Hi ");
  end(input);
  await userEvent.keyboard("a");
  await quiet();
  expect([input.value, palette.hidden]).toEqual(["Hi @ana", true]);
  input.setSelectionRange(3, 3);
  await userEvent.keyboard("{Backspace}{Backspace}");
  end(input);
  await userEvent.keyboard("l");
  await quiet();
  expect([input.value, palette.hidden]).toEqual(["H@anal", true]);
});

it("opens again once the page replaced the draft that held an escaped mention", async () => {
  const { el, input, palette, opened } = await mount();
  await userEvent.keyboard("@an");
  await opened();
  await userEvent.keyboard("{Escape}");
  el.draft = "@be";
  await userEvent.keyboard("r");
  await vi.waitFor(() => expect([input.value, palette.hidden]).toEqual(["@ber", false]));
});

it("keeps an escaped mention closed when the page appends to the draft", async () => {
  const { el, input, palette, opened } = await mount();
  await userEvent.keyboard("@an");
  await opened();
  await userEvent.keyboard("{Escape}");
  el.draft += " today";
  input.setSelectionRange(3, 3);
  await userEvent.keyboard("a");
  await quiet();
  expect([input.value, palette.hidden, server.searches.length]).toEqual(["@ana today", true, 1]);
});

it("keeps an escaped mention closed when a selection after its trigger is typed over", async () => {
  const { input, palette, opened } = await mount();
  await userEvent.keyboard("@analyt");
  await opened();
  await userEvent.keyboard("{Escape}");
  input.setSelectionRange(3, 7);
  await userEvent.keyboard("x");
  await quiet();
  expect([input.value, palette.hidden]).toEqual(["@anx", true]);
});

it("searches nothing after a chosen mention that text before it moved", async () => {
  const { input, palette, opened } = await mount();
  await userEvent.keyboard("@analy");
  await opened();
  await userEvent.keyboard("{Enter}");
  input.setSelectionRange(0, 0);
  await userEvent.keyboard("Hi ");
  end(input);
  await userEvent.keyboard(",");
  await quiet();
  expect(server.searches.map((each) => each.get("q"))).toEqual(["analy"]);
  expect(palette.hidden).toBe(true);
});

it("deletes a selection that starts where a chosen mention ends, and keeps the mention", async () => {
  const { input, opened } = await mount();
  await userEvent.keyboard("@ana");
  await opened();
  await userEvent.keyboard("{Enter} and more");
  input.setSelectionRange("@Ana Silva".length, input.value.length);
  await userEvent.keyboard("{Backspace}");
  expect(input.value).toBe("@Ana Silva");
});

it("sends no request for an empty data-mentions-url", async () => {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("data-mentions-url", "");
  document.body.appendChild(el);
  await quiet();
  expect(server.requests).toEqual([]);
});

/** Move `el` to the page again with its mentions route at `url`, whose reads fail. */
async function rereadFailing(el: AgUiChat, url: string): Promise<void> {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubGlobal("fetch", async (input: string) =>
    input.includes("trigger=") ? server.fetch(input) : new Response("no", { status: 500 }),
  );
  el.remove();
  el.setAttribute("data-mentions-url", url);
  document.body.appendChild(el);
  await quiet();
}

it.each([
  ["drops", "another route", "/agent/mentions/?agent=2", 0],
  ["keeps", "the same route", "/agent/mentions/", 1],
])("%s the triggers when reading %s fails", async (_does, _which, url, searches) => {
  const { el, input } = await mount();
  await rereadFailing(el, url);
  input.focus();
  await userEvent.keyboard("@an");
  await quiet();
  expect(server.searches).toHaveLength(searches);
});

it("closes when focus leaves the field", async () => {
  const { palette, opened } = await mount();
  const other = document.body.appendChild(document.createElement("input"));
  await userEvent.keyboard("@an");
  await opened();
  other.focus();
  expect(palette.hidden).toBe(true);
});

it("opens nothing late once focus left the field", async () => {
  const { palette } = await mount();
  const other = document.body.appendChild(document.createElement("input"));
  const answer = held();
  await userEvent.keyboard("@an");
  await vi.waitFor(() => expect(server.searches).toHaveLength(1));
  other.focus();
  answer(mentionsAnswer("matches"));
  await quiet();
  expect(palette.hidden).toBe(true);
});

it.each([
  ["a panel", ""],
  ["a sheet", "sheet"],
])("takes Escape while the first search is out mid-run, in %s", async (_shape, small) => {
  await page.viewport(390, 700);
  const { el, input, palette } = await mount();
  el.setAttribute("data-small-viewport", small);
  el.setAttribute("placement", "floating");
  el.setCollapsed(false);
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  const run = makeFakeAgent({
    script: async (emit) => {
      emit.runStart();
      await gate;
    },
  });
  el.agentFactory = () => run.agent;
  void el.sendMessage("hello");
  await vi.waitFor(() => expect(el.running).toBe(true));
  input.focus();
  const answer = held();
  await userEvent.keyboard("@an");
  await vi.waitFor(() => expect(server.searches).toHaveLength(1));
  await userEvent.keyboard("{Escape}");
  answer(mentionsAnswer("matches"));
  await quiet();
  expect([run.abortRuns, el.running, el.collapsed, palette.hidden]).toEqual([0, true, false, true]);
  // Dismissed, not only closed: typing on searches for it no more.
  await userEvent.keyboard("a");
  await quiet();
  expect(server.searches).toHaveLength(1);
  release();
  await page.viewport(1280, 800);
});

it("closes when a search found nothing and the host emptied the string for it", async () => {
  const { palette } = await mount({ mentionsNone: "" });
  let answer: (response: Response) => void = () => {};
  server.next.push(() => new Promise((resolve) => (answer = resolve)));
  await userEvent.keyboard("@zzz");
  await vi.waitFor(() => expect(palette.textContent).toBe("Searching..."));
  answer(Response.json([]));
  await vi.waitFor(() => expect(palette.hidden).toBe(true));
});

it("leaves Escape to the run once the row that says No matches is closed", async () => {
  const { el, input, palette } = await mount();
  const stop = vi.spyOn(el, "stop");
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  const run = makeFakeAgent({
    script: async (emit) => {
      emit.runStart();
      await gate;
    },
  });
  el.agentFactory = () => run.agent;
  void el.sendMessage("hello");
  await vi.waitFor(() => expect(el.running).toBe(true));
  input.focus();
  await userEvent.keyboard("@zzz");
  await vi.waitFor(() => expect(palette.textContent).toBe("No matches"));
  server.next.push(() => new Promise(() => {}));
  await userEvent.keyboard("z");
  await userEvent.keyboard("{Escape}");
  expect([palette.hidden, stop.mock.calls.length]).toEqual([true, 0]);
  await userEvent.keyboard("{Escape}");
  expect(stop).toHaveBeenCalledTimes(1);
  release();
});

const undo = () => userEvent.keyboard("{ControlOrMeta>}z{/ControlOrMeta}");
const redo = () => userEvent.keyboard("{ControlOrMeta>}{Shift>}z{/Shift}{/ControlOrMeta}");
const field = ({ value, selectionStart, selectionEnd }: HTMLTextAreaElement) => [
  value,
  selectionStart,
  selectionEnd,
];

/** What the message that Enter sends carries: its text, and the ids of its mentions. */
async function sentOnEnter(): Promise<[unknown, string[] | undefined]> {
  await userEvent.keyboard("{Enter}");
  await vi.waitFor(() => expect(server.runs).toHaveLength(1));
  const message = server.runs[0]?.messages.at(-1);
  const mentions = message?.metadata?.["mentions"] as { id: string }[] | undefined;
  return [message?.content, mentions?.map(({ id }) => id)];
}

const ana = (id: string) => () => Response.json([{ id, kind: "person", label: "Ana Silva" }]);

it("gives back what was typed when a pick is undone, and the mention when it is redone", async () => {
  const { input, opened } = await mount();
  await userEvent.keyboard("Ask @ana");
  await opened();
  await userEvent.keyboard("{Enter}");
  expect(field(input)).toEqual(["Ask @Ana Silva ", 15, 15]);
  await undo();
  expect(field(input)).toEqual(["Ask @ana", 8, 8]);
  await redo();
  expect(field(input)).toEqual(["Ask @Ana Silva ", 15, 15]);
  expect(await sentOnEnter()).toEqual(["Ask @Ana Silva", ["42"]]);
});

it("sends no reference for a pick that was undone", async () => {
  const { palette, opened } = await mount();
  await userEvent.keyboard("Ask @ana");
  await opened();
  await userEvent.keyboard("{Enter}");
  await undo();
  await userEvent.keyboard("{Escape}");
  expect(palette.hidden).toBe(true);
  expect(await sentOnEnter()).toEqual(["Ask @ana", undefined]);
});

it("undoes the text typed after a pick before the pick", async () => {
  const { input, opened } = await mount();
  await userEvent.keyboard("@ana");
  await opened();
  await userEvent.keyboard("{Enter}and more");
  await undo();
  expect(field(input)).toEqual(["@Ana Silva ", 11, 11]);
});

it("searches nothing for its own edit, and offers the names again once a pick is undone", async () => {
  const { input, palette, opened } = await mount();
  await userEvent.keyboard("@analy");
  await opened();
  await userEvent.keyboard("{Enter}");
  await quiet();
  expect([input.value, palette.hidden]).toEqual(["@Analytics ", true]);
  expect(server.searches).toHaveLength(1);

  await undo();
  await opened();
  expect(server.searches.map((each) => each.get("q"))).toEqual(["analy", "analy"]);
});

it("brings a mention back whole when the Backspace that took it out is undone", async () => {
  const { input, palette, opened } = await mount();
  await userEvent.keyboard("Ask @analy");
  await opened();
  await userEvent.keyboard("{Enter}{Backspace}{Backspace}");
  expect(input.value).toBe("Ask ");
  await undo();
  expect(field(input)).toEqual(["Ask @Analytics", 14, 14]);
  // It is a chosen one again: typing after it searches for nothing.
  await userEvent.keyboard(",");
  await quiet();
  expect([server.searches.length, palette.hidden]).toEqual([1, true]);
  await userEvent.keyboard("{Backspace}{Backspace}");
  expect(input.value).toBe("Ask ");
  await undo();
  expect(await sentOnEnter()).toEqual(["Ask @Analytics", [expect.any(String)]]);
});

it("leaves the caret after one of two alike that is brought back", async () => {
  const { input, opened } = await mount();
  await userEvent.keyboard("@ana");
  await opened();
  await userEvent.keyboard("{Enter}@ana");
  await opened();
  await userEvent.keyboard("{Enter}{Backspace}{Backspace}");
  await undo();
  expect(field(input)).toEqual(["@Ana Silva @Ana Silva", 21, 21]);
});

it("keeps a name typed by hand plain text when text after it is undone", async () => {
  const { input, opened } = await mount();
  await userEvent.keyboard("@ana");
  await opened();
  await userEvent.keyboard("{Enter}{Backspace}{Backspace}@Ana Silva");
  input.setSelectionRange(0, 0);
  await userEvent.keyboard("x");
  await undo();
  expect(await sentOnEnter()).toEqual(["@Ana Silva", undefined]);
});

it("brings a name back as plain text when two people of that name were chosen", async () => {
  const { input, opened } = await mount();
  server.next.push(ana("42"), ana("43"));
  await userEvent.keyboard("@ana");
  await opened();
  await userEvent.keyboard("{Enter}{Backspace}{Backspace}@ana");
  await opened();
  await userEvent.keyboard("{Enter}");
  await undo();
  await undo();
  await undo();
  expect(input.value).toBe("@Ana Silva");
  await userEvent.keyboard("{Escape}");
  expect(await sentOnEnter()).toEqual(["@Ana Silva", undefined]);
});

it("forgets the first of two people of one name once the page wrote the text", async () => {
  const { el, input, opened } = await mount();
  server.next.push(ana("42"), ana("43"));
  await userEvent.keyboard("@ana");
  await opened();
  await userEvent.keyboard("{Enter}");
  el.draft = "";
  await userEvent.keyboard("@ana");
  await opened();
  await userEvent.keyboard("{Enter}{Backspace}{Backspace}");
  await undo();
  expect(input.value).toBe("@Ana Silva");
  expect(await sentOnEnter()).toEqual(["@Ana Silva", ["43"]]);
});

it("puts in all of a name that passes the field's limit, and keeps the limit", async () => {
  const { el, input, opened } = await mount();
  el.maxLength = 6;
  await userEvent.keyboard("@ana");
  await opened();
  await userEvent.keyboard("{Enter}");
  expect([input.value, input.maxLength]).toEqual(["@Ana Silva", 6]);
  await undo();
  expect(input.value).toBe("@ana");
});

it("knows the first of two people of one name no more for the next user", async () => {
  const { el, input, opened } = await mount();
  el.setAttribute("user-key", "ana");
  await quiet();
  input.focus();
  server.next.push(ana("42"), ana("43"));
  await userEvent.keyboard("@ana");
  await opened();
  await userEvent.keyboard("{Enter}");
  el.setAttribute("user-key", "bo");
  await quiet();
  input.focus();
  await userEvent.keyboard("@ana");
  await opened();
  await userEvent.keyboard("{Enter}{Backspace}{Backspace}");
  await undo();
  expect(await sentOnEnter()).toEqual(["@Ana Silva", ["43"]]);
});

it("keeps an escaped mention closed when text after it is undone", async () => {
  const { input, palette, opened } = await mount();
  await userEvent.keyboard("@an");
  await opened();
  await userEvent.keyboard("{Escape}");
  input.setSelectionRange(0, 0);
  end(input);
  await userEvent.keyboard("a");
  await undo();
  await quiet();
  expect([input.value, palette.hidden, server.searches.length]).toEqual(["@an", true, 1]);
});

it("searches nothing after a chosen mention once text put before it is undone", async () => {
  const { input, opened } = await mount();
  await userEvent.keyboard("@analy");
  await opened();
  await userEvent.keyboard("{Enter}");
  input.setSelectionRange(0, 0);
  await userEvent.keyboard("Hi ");
  await undo();
  expect(input.value).toBe("@Analytics ");
  end(input);
  await userEvent.keyboard(",");
  await quiet();
  expect(server.searches).toHaveLength(1);
});

it("keeps the reference of one chosen a second time when other text is undone", async () => {
  const { input, opened } = await mount();
  await userEvent.keyboard("@ana");
  await opened();
  await userEvent.keyboard("{Enter}{Backspace}{Backspace}@ana");
  await opened();
  await userEvent.keyboard("{Enter}");
  input.setSelectionRange(0, 0);
  await userEvent.keyboard("x");
  await undo();
  expect(await sentOnEnter()).toEqual(["@Ana Silva", ["42"]]);
});

it.each([
  ["Backspace", false],
  ["a deleted selection", true],
])("brings back a mention of a recalled message whole after %s", async (_what, selected) => {
  const { input, opened } = await mount();
  await userEvent.keyboard("@ana");
  await opened();
  await userEvent.keyboard("{Enter}");
  await sentOnEnter();
  await quiet();
  server.runs.length = 0;
  await userEvent.keyboard("{ArrowUp}");
  expect(input.value).toBe("@Ana Silva");
  if (selected) {
    input.select();
  }
  await userEvent.keyboard("{Backspace}");
  expect(input.value).toBe("");
  await undo();
  expect(await sentOnEnter()).toEqual(["@Ana Silva", ["42"]]);
});

it("leaves selected what an undo brings back that is no mention", async () => {
  const { input } = await mount();
  await userEvent.keyboard("Ask about the plan");
  input.setSelectionRange(4, 9);
  await userEvent.keyboard("{Backspace}");
  await undo();
  expect(field(input)).toEqual(["Ask about the plan", 4, 9]);
});

it("leaves selected the end of a name and its space that an undo brings back", async () => {
  const { input, opened } = await mount();
  await pick(opened, "@ana");
  input.setSelectionRange(5, 11);
  await userEvent.keyboard("{Backspace}");
  expect(input.value).toBe("@Ana ");
  await undo();
  expect(field(input)).toEqual(["@Ana Silva ", 5, 11]);
});

it("keeps the reference of a name an undo leaves of a longer recalled one", async () => {
  const { input, opened } = await mount();
  server.next.push(ana("42"), () => Response.json([{ id: "7", kind: "person", label: "Ana" }]));
  await userEvent.keyboard("@ana");
  await opened();
  await userEvent.keyboard("{Enter}@ana");
  await opened();
  await userEvent.keyboard("{Enter}");
  await sentOnEnter();
  await quiet();
  server.runs.length = 0;
  await userEvent.keyboard("{ArrowUp}");
  expect(input.value).toBe("@Ana Silva @Ana");
  // Cut to the short name, then write the long one over it in one step.
  input.setSelectionRange(0, 11);
  await userEvent.keyboard("{Backspace}");
  input.select();
  document.execCommand("insertText", false, "@Ana Silva");
  await undo();
  expect(input.value).toBe("@Ana");
  await userEvent.keyboard("{Escape}");
  expect(await sentOnEnter()).toEqual(["@Ana", ["7"]]);
});

/** An emoji of two UTF-16 units, offered for people beside the recorded `#`. */
const EMOJI = "\u{1F44D}";

function offer(triggers: readonly { name: string; trigger: string; label: string }[]): void {
  vi.stubGlobal("fetch", async (url: RequestInfo | URL, init?: RequestInit) => {
    const response = await server.fetch(url, init);
    return String(url).endsWith("/agent/mentions/") ? Response.json(triggers) : response;
  });
}

const offerEmoji = () =>
  offer([
    { name: "people", trigger: EMOJI, label: "People" },
    { name: "threads", trigger: "#", label: "Conversations" },
  ]);

/** As an emoji picker writes it: `userEvent.keyboard` sends the two units as two broken characters. */
const typeEmoji = () => document.execCommand("insertText", false, EMOJI);

it("opens at an emoji trigger, and searches for what follows it alone", async () => {
  offerEmoji();
  const { input, opened } = await mount();
  await userEvent.keyboard("Hi ");
  typeEmoji();
  await userEvent.keyboard("a");
  expect(input.value).toBe(`Hi ${EMOJI}a`);
  await opened();
  await vi.waitFor(() => expect(server.searches.at(-1)?.get("q")).toBe("a"));
  expect(server.searches.at(-1)?.get("trigger")).toBe("people");
});

it("replaces an emoji trigger and its query at a pick, and gives them back at Undo", async () => {
  offerEmoji();
  const { input, opened } = await mount();
  await userEvent.keyboard("Ask  about the plan");
  input.setSelectionRange(4, 4);
  typeEmoji();
  await userEvent.keyboard("ana");
  await opened();
  await userEvent.keyboard("{Enter}");
  const chosen = `Ask ${EMOJI}Ana Silva about the plan`;
  const after = `Ask ${EMOJI}Ana Silva `.length;
  expect(field(input)).toEqual([chosen, after, after]);

  await undo();
  const typed = `Ask ${EMOJI}ana`.length;
  expect(field(input)).toEqual([`Ask ${EMOJI}ana about the plan`, typed, typed]);
  await opened();
  await userEvent.keyboard("{Enter}");
  expect(await sentOnEnter()).toEqual([chosen, ["42"]]);
});

it("takes out all of a mention picked from an emoji trigger at the Backspace after its space", async () => {
  offerEmoji();
  const { input, opened } = await mount();
  await userEvent.keyboard("Hi ");
  typeEmoji();
  await userEvent.keyboard("ana");
  await opened();
  await userEvent.keyboard("{Enter}");
  expect(input.value).toBe(`Hi ${EMOJI}Ana Silva `);
  await userEvent.keyboard("{Backspace}");
  expect(input.value).toBe(`Hi ${EMOJI}Ana Silva`);
  await userEvent.keyboard("{Backspace}");
  expect(input.value).toBe("Hi ");
});

it.each([
  ["a variation selector", "\uFE0F"],
  ["a skin tone", "\u{1F3FD}"],
])("searches past %s after an emoji trigger, and replaces it at a pick", async (_what, added) => {
  offerEmoji();
  const { input, opened } = await mount();
  await userEvent.keyboard("Ask  about the plan");
  input.setSelectionRange(4, 4);
  document.execCommand("insertText", false, `${EMOJI}${added}`);
  await userEvent.keyboard("a");
  expect(input.value).toBe(`Ask ${EMOJI}${added}a about the plan`);
  await vi.waitFor(() => expect(server.searches.at(-1)?.get("q")).toBe("a"));
  expect(server.searches.at(-1)?.get("trigger")).toBe("people");

  await opened();
  await userEvent.keyboard("{Enter}");
  const chosen = `Ask ${EMOJI}Ana Silva about the plan`;
  const after = `Ask ${EMOJI}Ana Silva `.length;
  expect(field(input)).toEqual([chosen, after, after]);
  expect(await sentOnEnter()).toEqual([chosen, ["42"]]);
});

/** Type `typed`, whose end is a mention being typed, and choose the first row. */
async function pick(opened: () => Promise<void>, typed: string): Promise<void> {
  await userEvent.keyboard(typed);
  await opened();
  await userEvent.keyboard("{Enter}");
}

it("puts a space after a chosen name, so that typing on does not run into it", async () => {
  const { input, opened } = await mount();
  await pick(opened, "Ask @ana");
  await userEvent.keyboard("in?");
  expect(input.value).toBe("Ask @Ana Silva in?");
  expect(await sentOnEnter()).toEqual(["Ask @Ana Silva in?", ["42"]]);
});

it("keeps the added space out of the reference and out of the message", async () => {
  const { input, opened } = await mount();
  await pick(opened, "Ask @ana");
  expect(field(input)).toEqual(["Ask @Ana Silva ", 15, 15]);
  await userEvent.keyboard("{Enter}");
  await vi.waitFor(() => expect(server.runs).toHaveLength(1));
  const message = server.runs[0]?.messages.at(-1);
  expect(message?.content).toBe("Ask @Ana Silva");
  expect(message?.metadata?.["mentions"]).toEqual([
    { id: "42", kind: "person", label: "Ana Silva", text: "@Ana Silva" },
  ]);
});

/** Choose Ana in the middle of `before` and `after`, and type `typed` straight on. */
async function pickBetween(before: string, after: string, typed: string): Promise<string> {
  const { input, opened } = await mount();
  input.focus();
  document.execCommand("insertText", false, `${before}${after}`);
  input.setSelectionRange(before.length, before.length);
  await pick(opened, "@ana");
  if (typed !== "") {
    await userEvent.keyboard(typed);
  }
  return input.value;
}

it.each([
  ["a space", "Ask ", " about it", "x", "Ask @Ana Silva xabout it"],
  ["a tab", "Ask ", "\tabout it", "x", "Ask @Ana Silva\txabout it"],
  ["a letter", "Ask ", "about it", "x", "Ask @Ana Silva xabout it"],
  ["a digit", "Ask ", "2 things", "x", "Ask @Ana Silva x2 things"],
  ["an opening bracket", "Ask ", "(or Bo)", "x", "Ask @Ana Silva x(or Bo)"],
  ["a line break", "Ask ", "\nthen Bo", "x", "Ask @Ana Silva x\nthen Bo"],
  ["a closing bracket", "(cc ", ")", "", "(cc @Ana Silva)"],
  ["a question mark", "Is it ", "?", "", "Is it @Ana Silva?"],
  ["an Arabic question mark", "", "\u061F", "", "@Ana Silva\u061F"],
  ["an ellipsis", "", "\u2026", "", "@Ana Silva\u2026"],
  ["a closing quote", "", "\u201D", "", "@Ana Silva\u201D"],
  ["a straight quote", '"ask ', '"', "", '"ask @Ana Silva"'],
  ["an apostrophe", "", "'s turn", "", "@Ana Silva's turn"],
  ["another trigger", "", "#plan", "", "@Ana Silva #plan"],
])("spaces a name chosen before %s", async (_what, before, after, typed, expected) => {
  expect(await pickBetween(before, after, typed)).toBe(expected);
});

it.each(["?", ",", ".", ")", "'", "\u2026", "\u061F", "\u3002"])(
  "puts %s in place of the space it added, and the rest after it",
  async (mark) => {
    const { input, opened } = await mount();
    await pick(opened, "Ask @ana");
    await userEvent.keyboard(mark);
    expect(field(input)).toEqual([`Ask @Ana Silva${mark}`, 15, 15]);
    await userEvent.keyboard(" ok");
    expect(await sentOnEnter()).toEqual([`Ask @Ana Silva${mark} ok`, ["42"]]);
  },
);

it.each(["-", "(", '"', "x", "&"])("keeps the space it added before %s", async (typed) => {
  const { input, opened } = await mount();
  await pick(opened, "Ask @ana");
  await userEvent.keyboard(typed);
  expect(input.value).toBe(`Ask @Ana Silva ${typed}`);
});

it("keeps the space before a mark that is a trigger, which opens the menu after it", async () => {
  offer([
    { name: "people", trigger: "@", label: "People" },
    { name: "threads", trigger: "!", label: "Conversations" },
  ]);
  const { input, rows, opened } = await mount();
  await pick(opened, "@ana");
  await userEvent.keyboard("!");
  expect(input.value).toBe("@Ana Silva !");
  await vi.waitFor(() => expect(rows().length).toBeGreaterThan(0));
});

it.each([
  ["a mark that is pasted", "insertFromPaste", "?"],
  ["two marks at once", "insertText", "?!"],
])("leaves %s to the browser", async (_what, inputType, data) => {
  const { input, opened } = await mount();
  await pick(opened, "@ana");
  const event = new InputEvent("beforeinput", { inputType, data, cancelable: true });
  expect(input.dispatchEvent(event)).toBe(true);
  expect(input.value).toBe("@Ana Silva ");
});

it("searches nothing when the space after a redone pick is taken out and the name typed on", async () => {
  const { input, palette, opened } = await mount();
  await pick(opened, "@analy");
  await undo();
  await redo();
  await userEvent.keyboard("{Backspace}x");
  await quiet();
  expect([input.value, palette.hidden]).toEqual(["@Analyticsx", true]);
});

it("replaces the added space after Undo and Redo of the pick, and of the mark", async () => {
  const { input, palette, opened } = await mount();
  await pick(opened, "Ask @ana");
  await undo();
  expect(field(input)).toEqual(["Ask @ana", 8, 8]);
  await redo();
  expect([...field(input), palette.hidden]).toEqual(["Ask @Ana Silva ", 15, 15, true]);
  await userEvent.keyboard("?");
  expect(input.value).toBe("Ask @Ana Silva?");

  await undo();
  expect(field(input)).toEqual(["Ask @Ana Silva ", 15, 15]);
  await userEvent.keyboard(",");
  expect(field(input)).toEqual(["Ask @Ana Silva,", 15, 15]);
  await undo();
  await redo();
  expect(field(input)).toEqual(["Ask @Ana Silva,", 15, 15]);
  await undo();
  await undo();
  expect(field(input)).toEqual(["Ask @ana", 8, 8]);
  await redo();
  await userEvent.keyboard("!");
  expect(await sentOnEnter()).toEqual(["Ask @Ana Silva!", ["42"]]);
});

it("replaces the added space once words typed after it are gone, or text before it changed", async () => {
  const { input, opened } = await mount();
  await pick(opened, "@ana");
  await userEvent.keyboard("in{Backspace}{Backspace}");
  input.setSelectionRange(0, 0);
  await userEvent.keyboard("Hi ");
  end(input);
  await userEvent.keyboard("?");
  expect(input.value).toBe("Hi @Ana Silva?");
});

it("replaces the space of the first of two names, and then of the second", async () => {
  const { input, opened } = await mount();
  await pick(opened, "@ana");
  await pick(opened, "@anders");
  input.setSelectionRange(11, 11);
  await userEvent.keyboard(",");
  expect(input.value).toBe("@Ana Silva,@Anders Berg ");
  end(input);
  await userEvent.keyboard("?");
  expect(input.value).toBe("@Ana Silva,@Anders Berg?");
});

it("knows its space once a name was chosen before it, in a document without the edit command", async () => {
  const { input, opened } = await mount();
  vi.spyOn(document, "execCommand").mockReturnValue(false);
  await pick(opened, "@analy");
  input.setSelectionRange(0, 0);
  await pick(opened, "@ana");
  expect(input.value).toBe("@Ana Silva @Analytics ");
  end(input);
  await userEvent.keyboard("?");
  expect(input.value).toBe("@Ana Silva @Analytics?");
});

it("never takes out a space that was there, or that the person typed", async () => {
  const { input, opened } = await mount();
  await userEvent.keyboard("Ask  now");
  input.setSelectionRange(4, 4);
  await pick(opened, "@ana");
  await userEvent.keyboard("?");
  expect(input.value).toBe("Ask @Ana Silva ?now");

  input.select();
  await pick(opened, "Ask @ana");
  await userEvent.keyboard("{Backspace} ?");
  expect(input.value).toBe("Ask @Ana Silva ?");
  // Back past the typed one to the added one, which reads the same.
  await userEvent.keyboard("{Backspace}");
  expect(input.value).toBe("Ask @Ana Silva ");
  await userEvent.keyboard("?");
  expect(input.value).toBe("Ask @Ana Silva ?");

  input.select();
  await pick(opened, "Ask @ana");
  // Typed over the added one, which changes no character.
  input.setSelectionRange(14, 15);
  await userEvent.keyboard(" ?");
  expect(input.value).toBe("Ask @Ana Silva ?");

  input.select();
  await pick(opened, "Ask @ana");
  await userEvent.keyboard(" ?");
  expect(input.value).toBe("Ask @Ana Silva ?");
});

it("takes the first space typed after a name as the one it added", async () => {
  const { input, opened } = await mount();
  await pick(opened, "Ask @ana");
  await userEvent.keyboard(" ");
  expect(field(input)).toEqual(["Ask @Ana Silva ", 15, 15]);
  await userEvent.keyboard("in");
  expect(input.value).toBe("Ask @Ana Silva in");

  // A second one is a second one.
  input.select();
  await pick(opened, "Ask @ana");
  await userEvent.keyboard("  in");
  expect(input.value).toBe("Ask @Ana Silva  in");
});

it("leaves a space the page wrote", async () => {
  const { el, input, opened } = await mount();
  await pick(opened, "@ana");
  el.draft = "";
  el.draft = "@Ana Silva ";
  input.focus();
  end(input);
  await userEvent.keyboard("?");
  expect(input.value).toBe("@Ana Silva ?");
});

it("adds no space that would fill the field, so that a mark still fits", async () => {
  const { el, input, opened } = await mount();
  el.maxLength = 11;
  await pick(opened, "@ana");
  expect(field(input)).toEqual(["@Ana Silva", 10, 10]);
  await userEvent.keyboard("?");
  expect(input.value).toBe("@Ana Silva?");

  el.maxLength = 12;
  input.select();
  await pick(opened, "@ana");
  expect(field(input)).toEqual(["@Ana Silva ", 11, 11]);
  await userEvent.keyboard("?!");
  expect([input.value, input.maxLength]).toEqual(["@Ana Silva?!", 12]);
});

it("does the same for a right-to-left name", async () => {
  const { el, input, opened } = await mount();
  el.dir = "rtl";
  const name = "\u0646\u0648\u0631 \u062D\u062F\u0627\u062F";
  const noor = () => Response.json([{ id: "9", kind: "person", label: name }]);
  server.next.push(noor, noor);
  await pick(opened, "@n");
  await userEvent.keyboard("\u0647\u0646\u0627");
  expect(input.value).toBe(`@${name} \u0647\u0646\u0627`);
  input.select();
  await pick(opened, "@n");
  expect(field(input)).toEqual([`@${name} `, name.length + 2, name.length + 2]);
  await userEvent.keyboard("\u061F");
  expect(input.value).toBe(`@${name}\u061F`);
  await userEvent.keyboard("{Backspace}{Backspace}");
  expect(input.value).toBe("");
});
