import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import recorded from "../fixtures/skill_editor.json";
import { EDITOR_URLS, EditorsServer } from "../helpers/editors_server.js";
import { inkContrast } from "../helpers/ink_contrast.js";
import { type MountedEditor, mountEditor, settleEditor } from "../helpers/mount_editor.js";

/**
 * A skill the person may only read, as it is laid out and as a keyboard goes through it: the rows are
 * what a released django-ag-ui answered to `?include=readonly`, in which 108 is managed.
 */

const ROWS = recorded.answers.managingListReadOnly.body.skills;
const MANAGED = ROWS[1] as Record<string, unknown>;
/** A name with a word that no line of a phone holds. */
const LONG = `Northwind Traders International ${"Customersuccess".repeat(6)} for Europe, the Middle East and Africa`;

let server: EditorsServer;

beforeEach(() => {
  server = new EditorsServer();
  server.lists[EDITOR_URLS.skills] = [...ROWS];
  server.install();
});

afterEach(() => {
  document.body.replaceChildren();
  document.documentElement.style.colorScheme = "";
  vi.unstubAllGlobals();
});

const byLong = (): void => {
  const reason = `${LONG} keeps it up to date.`;
  const managed = { by: LONG, reason, link: { url: "https://help.example/", label: LONG } };
  server.lists[EDITOR_URLS.skills] = [{ ...MANAGED, managed }];
};

async function mounted(...given: HTMLElement[]): Promise<MountedEditor> {
  const at = mountEditor("skills");
  at.el.style.width = "375px";
  at.el.append(...given);
  await settleEditor();
  return at;
}

const row = (at: MountedEditor): HTMLElement => at.inRow("108", "skill-row-button");
const focused = (at: MountedEditor): string | null | undefined =>
  at.el.shadowRoot?.activeElement?.getAttribute("part");
const box = (element: Element): DOMRect => element.getBoundingClientRect();

/** What a mark draws: the page's own elements, or the words where it gives none. */
const drawn = (mark: HTMLElement): readonly (Node | string | null)[] =>
  (mark.querySelector("slot") as HTMLSlotElement)
    .assignedNodes({ flatten: true })
    .map((node) => (node instanceof Text ? node.data : node));

function logo(width = 90): HTMLImageElement {
  const image = document.createElement("img");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="20"><rect width="${width}" height="20"/></svg>`;
  image.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  image.alt = "Made by Northwind";
  image.slot = "managed-mark-108";
  return image;
}

/** Everything in `inside` stays within `outer`, side to side, and nothing of it is scrolled to. */
function expectWithin(outer: HTMLElement, inside: readonly Element[]): void {
  const { left, right } = box(outer);
  for (const each of inside) {
    expect(box(each).width).toBeGreaterThan(0);
    expect(box(each).left).toBeGreaterThanOrEqual(left);
    expect(box(each).right).toBeLessThanOrEqual(right);
    expect(each.scrollWidth).toBeLessThanOrEqual(each.clientWidth || each.scrollWidth);
  }
  expect(outer.scrollWidth).toBeLessThanOrEqual(outer.clientWidth);
}

describe("a keyboard on a skill the person may only read", () => {
  it("opens it on the back arrow, and goes on to its link, its copy and back to the list", async () => {
    const at = await mounted();
    row(at).focus();
    await userEvent.keyboard("{Enter}");
    expect(at.title()).toBe("View skill");
    expect(focused(at)).toContain("back-button");
    await userEvent.keyboard("{Tab}");
    expect(focused(at)).toBe("managed-link");
    await userEvent.keyboard("{Tab}");
    expect(focused(at)).toContain("skill-copy");

    at.part("back-button").focus();
    await userEvent.keyboard("{Enter}");
    await settleEditor();
    expect(at.title()).toBe("Skills");
    expect(focused(at)).toBe("panel-view-title");
  });

  it("leaves it with Escape", async () => {
    const at = await mounted();
    row(at).focus();
    await userEvent.keyboard("{Enter}{Escape}");
    await settleEditor();
    expect(at.title()).toBe("Skills");
    expect(focused(at)).toBe("panel-view-title");
  });

  it("keeps the focus in the view when a copy takes the place of the skill", async () => {
    const at = await mounted();
    row(at).click();
    at.part("skill-copy").focus();
    await userEvent.keyboard("{Enter}");
    expect(at.title()).toBe("New skill");
    expect(focused(at)).toContain("back-button");
    await userEvent.keyboard("{Tab}");
    const name = at.el.shadowRoot?.activeElement as HTMLInputElement;
    expect(name.value).toBe("renewal-brief");
  });
});

describe("a manager's very long name at 375px", () => {
  it("wraps in its row, under the description and above who can use it", async () => {
    byLong();
    const at = await mounted();
    const mark = at.inRow("108", "managed-mark");
    const lines = [...row(at).children];
    expect(lines.indexOf(mark)).toBe(2);
    expectWithin(row(at), lines);
    expect(box(mark).height).toBeGreaterThan(
      2 * Number.parseFloat(getComputedStyle(mark).fontSize),
    );
    lines.slice(1).forEach((line, i) => {
      expect(box(line).top).toBeGreaterThanOrEqual(box(lines[i] as Element).bottom - 0.5);
    });
  });

  it("wraps with its reason and its link where the skill opens", async () => {
    byLong();
    const at = await mounted();
    row(at).click();
    const notice = at.part("skill-view-notice");
    expectWithin(notice, [...notice.children]);
    const body = at.part("panel-view-body");
    expectWithin(body, [notice, at.part("skill-view")]);
  });
});

describe("the page's own logo in place of the words", () => {
  it("stands on the row and where the skill opens, and names both", async () => {
    const own = logo();
    const at = await mounted(own);
    await own.decode();
    expectWithin(row(at), [own]);
    expect(drawn(at.inRow("108", "managed-mark"))).toEqual([own]);
    // Room from the lines around it, which words do not have.
    const [above, below] = [row(at).children[1], row(at).children[3]] as [Element, Element];
    expect(box(own).top - box(above).bottom).toBeGreaterThanOrEqual(3);
    expect(box(below).top - box(own).bottom).toBeGreaterThanOrEqual(3);

    row(at).click();
    expectWithin(at.part("skill-view-notice"), [own]);
    own.remove();
    await settleEditor();
    expect(drawn(at.part("managed-mark"))).toEqual(["Managed by Northwind"]);
  });

  it("is made to fit a phone when it is wider", async () => {
    const own = logo(900);
    const at = await mounted(own);
    await own.decode();
    expectWithin(row(at), [own]);
    row(at).click();
    expectWithin(at.part("skill-view-notice"), [own]);
  });

  it("is a child of the chat where the chat draws the skills", async () => {
    defineChat();
    const chat = document.createElement(ELEMENT_TAG) as AgUiChat;
    chat.setAttribute("data-start-open", "");
    chat.setAttribute("data-skill-editor-url", EDITOR_URLS.skills);
    const own = logo();
    chat.append(own);
    document.body.append(chat);
    chat.openSkillEditor();
    await vi.waitFor(() => expect(own.checkVisibility()).toBe(true));
    await own.decode();
    expectWithin(row(mountEditor("skills", chat)), [own]);
  });
});

describe("how a read-only skill looks", () => {
  it.each(["light", "dark"])("is readable in %s", async (theme) => {
    const at = await mounted();
    at.el.setAttribute("theme", theme);
    document.documentElement.style.colorScheme = theme;
    document.body.style.background = "Canvas";
    expect(inkContrast(at.inRow("108", "managed-mark"))).toBeGreaterThanOrEqual(4.5);
    row(at).click();
    for (const name of ["managed-mark", "managed-reason", "managed-link", "skill-view-text"]) {
      expect(inkContrast(at.part(name)), name).toBeGreaterThanOrEqual(4.5);
    }
    document.body.style.background = "";
  });

  it("keeps the line ends of its text", async () => {
    server.lists[EDITOR_URLS.skills] = [{ ...MANAGED, body: "# Brief\n\n1. Read it.\n2. Say it." }];
    const at = await mounted();
    row(at).click();
    const text = at.parts("skill-view-text").at(-1) as HTMLElement;
    expect(text.textContent).toBe("# Brief\n\n1. Read it.\n2. Say it.");
    expect(box(text).height).toBeGreaterThan(
      4 * Number.parseFloat(getComputedStyle(text).fontSize),
    );
  });

  it("is taken off the list by the page's own rule, and the others stay", async () => {
    const sheet = document.createElement("style");
    sheet.textContent = "ag-ui-skills::part(skill-row-read-only) { display: none; }";
    document.body.append(sheet);
    const at = await mounted();
    expect(at.parts("skill-row").map((each) => each.checkVisibility())).toEqual([true, false]);
  });
});
