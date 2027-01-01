import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";

/**
 * What is open in a row of the drawer while the list is drawn again. Here because Chromium blurs a
 * field that is removed, and leaving the field commits its rename.
 */
describe("the drawer's list drawn again under an edit (real browser)", () => {
  const ROWS = ["Flights", "Hotels"].map((title, at) => ({
    thread_id: `t${at + 1}`,
    title,
    updated_at: "2026-12-14T12:00:00Z",
    preview: "",
  }));
  let chat: AgUiChat;
  /** The title of every rename sent. */
  let renames: string[];
  /** Answers the deletes, all refused. */
  let answer: () => void;

  const root = (): ShadowRoot => chat.shadowRoot as ShadowRoot;
  const row = (at: number): HTMLElement =>
    root().querySelectorAll<HTMLElement>(".drawer-row")[at] as HTMLElement;
  const press = (at: number, control: string): void =>
    row(at).querySelector<HTMLElement>(`.${control}`)?.click();
  const settled = () => new Promise((resolve) => setTimeout(resolve, 20));

  /** Start renaming the second row, as far as "Hot" with the caret after its first letter. */
  function type(): HTMLInputElement {
    press(1, "drawer-row-rename");
    const field = row(1).querySelector("input") as HTMLInputElement;
    expect(root().activeElement).toBe(field);
    field.value = "Hot";
    field.setSelectionRange(1, 2, "backward");
    return field;
  }

  function expectKept(): HTMLInputElement {
    const field = row(1).querySelector("input") as HTMLInputElement;
    expect(renames).toEqual([]);
    expect(root().activeElement).toBe(field);
    expect(field.value).toBe("Hot");
    expect([field.selectionStart, field.selectionEnd, field.selectionDirection]).toEqual([
      1,
      2,
      "backward",
    ]);
    return field;
  }

  beforeEach(async () => {
    defineChat();
    renames = [];
    const held = new Promise<void>((resolve) => {
      answer = resolve;
    });
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (init?.method === "DELETE") {
        await held;
        return Response.json({ error: "a child still runs" }, { status: 409 });
      }
      if (init?.method === "PATCH") {
        renames.push(JSON.parse(String(init.body)).title);
        return Response.json({});
      }
      return url === "/threads/"
        ? Response.json({ threads: ROWS })
        : new Response(null, { status: 404 });
    });
    chat = document.createElement(ELEMENT_TAG) as AgUiChat;
    chat.setAttribute("endpoint", "/agent/");
    chat.setAttribute("data-threads-url", "/threads/");
    chat.setAttribute("placement", "embedded");
    chat.style.height = "500px";
    document.body.append(chat);
    chat.openThreads();
    await vi.waitFor(() => expect(row(1)).toBeDefined());
    await settled();
  });

  afterEach(() => {
    document.body.replaceChildren();
    vi.unstubAllGlobals();
  });

  it("sends no title half typed when the delete of another row is refused", async () => {
    press(0, "drawer-row-delete");
    press(0, "drawer-confirm-yes");
    await vi.waitFor(() => expect(row(1)).toBeUndefined());
    press(0, "drawer-row-rename");
    const field = row(0).querySelector("input") as HTMLInputElement;
    field.value = "Hot";
    field.setSelectionRange(1, 2, "backward");
    answer();
    await vi.waitFor(() => expect(root().querySelector(".drawer-row-refused")).not.toBeNull());
    expect(row(0).textContent).toContain("Flights");
    expectKept();
  });

  it("keeps the edit through a list read again, and commits it once it is left", async () => {
    type();
    chat.openThreads();
    await settled();
    expectKept().blur();
    await settled();
    expect(renames).toEqual(["Hot"]);
    expect(row(1).textContent).toContain("Hot");
  });

  it("still cancels the edit after a list read again", async () => {
    type();
    chat.openThreads();
    await settled();
    expectKept().dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await settled();
    expect(renames).toEqual([]);
    expect(row(1).textContent).toContain("Hotels");
    expect(root().querySelector<HTMLElement>(".drawer")?.hidden).toBe(false);
  });

  it("keeps a delete question, and the focus on its button", async () => {
    press(1, "drawer-row-delete");
    const yes = row(1).querySelector<HTMLElement>(".drawer-confirm-yes");
    yes?.focus();
    chat.openThreads();
    await settled();
    expect(row(1).querySelector(".drawer-confirm-yes")).toBe(yes);
    expect(root().activeElement).toBe(yes);
    press(1, "drawer-confirm-no");
    expect(row(1).textContent).toContain("Hotels");
  });
});
