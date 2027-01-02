/** How this works: who is offered it, what its panel says of a chat, and what opens from it. */

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ELEMENT_TAG,
  HOW_IT_WORKS_EVENT,
  LINK_EVENT,
  OPEN_EDITOR_EVENT,
} from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import type { LinkDetail } from "../src/core/events/link_detail.js";
import { DEFAULT_UI_STRINGS } from "../src/ui/ui_strings.js";
import { settleChunks } from "./helpers/settle_chunks.js";

const {
  welcomePlace: PLACE,
  welcomeApproval: APPROVAL,
  welcomeStop: STOP,
  howItWorks: TITLE,
} = DEFAULT_UI_STRINGS;

const EDITORS = {
  "data-skill-editor-url": "/skills/editor/",
  "data-routines-url": "/routines/",
  "data-connectors-url": "/connectors/",
};
const WIDGETS = { "data-widgets-url": "/widgets/" };
const SKILLS = { "data-skills": '[{"name":"digest","title":"Digest","prompt":"Sum up."}]' };

beforeAll(() => {
  defineChat();
});

beforeEach(() => {
  vi.stubGlobal("fetch", async (url: string) =>
    url === "/caps/"
      ? Response.json({ surfaces: ["routines"] })
      : Response.json({ skills: [], routines: [], connectors: [], threads: [] }),
  );
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

const settle = (ms = 20) => new Promise((resolve) => setTimeout(resolve, ms));
const find = <T extends HTMLElement = HTMLElement>(el: AgUiChat, selector: string) =>
  el.shadowRoot?.querySelector<T>(selector) ?? null;
const texts = (el: AgUiChat, selector: string) =>
  [...(el.shadowRoot?.querySelectorAll(selector) ?? [])].map((each) => each.textContent);

async function mount(
  attributes: Record<string, string> = {},
  configure: (el: AgUiChat) => void = () => {},
): Promise<AgUiChat> {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  const all = { endpoint: "/agent/", "data-start-open": "", "data-welcome": "card", ...attributes };
  for (const [name, value] of Object.entries(all)) {
    el.setAttribute(name, value);
  }
  configure(el);
  // One chat at a time: happy-dom throws on the focus held in another's shadow tree.
  document.body.replaceChildren(el);
  await settle();
  return el;
}

const item = (el: AgUiChat) => find(el, ".header-menu > .header-btn--how-it-works");
const panel = (el: AgUiChat) => find(el, ".panel-view") as HTMLElement;
const title = (el: AgUiChat) =>
  panel(el).hidden ? null : find(el, ".panel-view-title")?.textContent;
const facts = (el: AgUiChat) => texts(el, ".panel-view .welcome-fact");
const rows = (el: AgUiChat) => texts(el, ".how-name");
const opener = (el: AgUiChat, feature: string) => find(el, `#ag-ui-how-${feature}-open`);

async function opened(
  attributes: Record<string, string> = {},
  configure?: (el: AgUiChat) => void,
): Promise<AgUiChat> {
  const el = await mount(attributes, configure);
  el.openHowItWorks();
  await settleChunks();
  return el;
}

describe("the way in", () => {
  it("is in the More menu while data-welcome names a form, and follows the attribute", async () => {
    const el = await mount();
    expect(item(el)?.getAttribute("aria-label")).toBe(TITLE);
    el.removeAttribute("data-welcome");
    expect(item(el)).toBeNull();
    expect(find(el, ".header-btn--more")).toBeNull();
    el.setAttribute("data-welcome", "message");
    expect(item(el)).not.toBeNull();
  });

  it("is in no chat without one, where the method does nothing either", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    for (const form of ["", "banner"]) {
      const el = await opened({ "data-welcome": form });
      expect(find(el, ".header-btn--how-it-works")).toBeNull();
      expect(title(el)).toBeNull();
    }
    const el = await opened({}, (chat) => chat.removeAttribute("data-welcome"));
    expect(find(el, ".header-btn--how-it-works")).toBeNull();
    expect(title(el)).toBeNull();
    warn.mockRestore();
  });

  it("is a control a host leaves out of the header, and the link stays", async () => {
    const el = await mount({ "data-hidden-controls": "how-it-works" });
    expect(find(el, ".header-btn--how-it-works")).toBeNull();
    expect(find(el, ".welcome > .welcome-how")?.textContent).toBe(TITLE);
  });

  it.each(["true", "false"])("is a link on the card for a person who is new: %s", async (is) => {
    const el = await mount({ "data-newcomer": is });
    find(el, ".welcome-how")?.click();
    await settleChunks();
    expect(title(el)).toBe(TITLE);
  });

  it.each([
    ["true", false],
    ["false", true],
  ])("is a link on the full message alone: a new person %s", async (is, hidden) => {
    const el = await mount({ "data-welcome": "message", "data-newcomer": is });
    const link = find(el, ".welcome-message > .welcome-how");
    expect(link?.hidden).toBe(hidden);
    link?.click();
    await settleChunks();
    expect(title(el)).toBe(TITLE);
  });

  it("says so first in an event the page cancels to open help of its own", async () => {
    const el = await mount();
    const heard: unknown[] = [];
    let cancel = true;
    el.parentElement?.addEventListener(HOW_IT_WORKS_EVENT, (event) => {
      heard.push((event as CustomEvent<unknown>).detail);
      if (cancel) {
        event.preventDefault();
      }
    });
    item(el)?.click();
    find(el, ".welcome-how")?.click();
    await settleChunks();
    expect(heard).toEqual([null, null]);
    expect(title(el)).toBeNull();

    // The page's own call opens the panel, and asks the page nothing.
    el.openHowItWorks();
    await settleChunks();
    expect(title(el)).toBe(TITLE);
    expect(heard.length).toBe(2);

    cancel = false;
    item(el)?.click();
    await settleChunks();
    expect(heard.length).toBe(3);
    expect(title(el)).toBe(TITLE);
  });
});

describe("what it says", () => {
  it("is what the welcome tells a new person, to anyone", async () => {
    const el = await opened({ "data-newcomer": "false" });
    expect(texts(el, ".welcome .welcome-fact")).toEqual([]);
    expect(facts(el)).toEqual([APPROVAL, STOP]);
    expect(rows(el)).toEqual([]);
  });

  it("is the chat's controls as they are, and the host's own lines in their place", async () => {
    const controls = await opened({}, (chat) => {
      chat.getPlace = () => ({ label: "Orders" });
      chat.approvalRenderer = async () => true;
    });
    expect(facts(controls)).toEqual([PLACE, STOP]);
    const own = await opened({ "data-welcome-facts": '["<b>I ask</b> first."]' });
    expect(facts(own)).toEqual(["<b>I ask</b> first."]);
  });

  it("is never nothing: an empty list of facts holds only beside something else", async () => {
    const none = { "data-welcome-facts": "[]" };
    expect(facts(await opened(none))).toEqual([APPROVAL, STOP]);
    expect(facts(await opened({ ...none, ...WIDGETS }))).toEqual([]);
    const slotted = await opened(none, (chat) => {
      chat.innerHTML = '<p slot="how-it-works">Call the desk.</p>';
    });
    expect(facts(slotted)).toEqual([]);
    expect(find(slotted, '.panel-view slot[name="how-it-works"]')).not.toBeNull();
  });

  it("has a line for each feature of this chat, and none for the others", async () => {
    expect(rows(await opened({ ...EDITORS, ...WIDGETS }))).toEqual([
      "Skills",
      "Routines",
      "Widgets",
      "Connectors",
    ]);
    expect(rows(await opened({ "data-routines-url": "/routines/" }))).toEqual(["Routines"]);
    expect(rows(await opened({ "data-widgets-url": " " }))).toEqual([]);
    // Skills nobody can type a slash for are its chips, which are on show.
    expect(rows(await opened(SKILLS))).toEqual([]);
    expect(rows(await opened({ "data-slash-commands": "" }))).toEqual([]);
  });

  it("leaves out what the server's document does not declare", async () => {
    const el = await opened({ ...EDITORS, ...WIDGETS, "data-capabilities-url": "/caps/" });
    expect(rows(el)).toEqual(["Routines"]);
  });
});

describe("what opens from it", () => {
  it.each([
    ["skills", "Skills"],
    ["routines", "Routines"],
    ["connectors", "Connectors"],
  ])("is the chat's own panel of %s, in its place", async (feature, name) => {
    const el = await opened(EDITORS);
    opener(el, feature)?.click();
    await settleChunks();
    expect(title(el)).toBe(name);
    expect(rows(el)).toEqual([]);
    // Back is that panel's now.
    find(el, ".header-btn--back")?.click();
    expect(title(el)).toBeNull();
  });

  it("is the page's editor where the page has them, with the conversation back", async () => {
    const el = await opened({ ...EDITORS, "data-editors": "external" });
    const heard: unknown[] = [];
    el.addEventListener(OPEN_EDITOR_EVENT, (event) => {
      heard.push([(event as CustomEvent).detail.editor, title(el)]);
    });
    for (const feature of ["skills", "routines", "connectors"]) {
      el.openHowItWorks();
      await settleChunks();
      opener(el, feature)?.click();
    }
    expect(heard).toEqual([
      ["skills", null],
      ["routines", null],
      ["connectors", null],
    ]);
  });

  it("is the slash palette for skills without an editor, over a draft or none", async () => {
    const el = await opened({ ...SKILLS, "data-slash-commands": "" });
    const input = find<HTMLTextAreaElement>(el, "textarea");
    opener(el, "skills")?.click();
    expect(title(el)).toBeNull();
    expect(find(el, ".skill-palette")?.hidden).toBe(false);
    expect(input?.value).toBe("/");

    el.draft = "About order 7";
    el.openHowItWorks();
    await settleChunks();
    expect(find(el, ".skill-palette")?.hidden).toBe(true);
    opener(el, "skills")?.click();
    expect(find(el, ".skill-palette")?.hidden).toBe(false);
    expect(input?.value).toBe("About order 7");
  });

  it("is the page of widgets the host names, as a link the page may route", async () => {
    expect(opener(await opened(WIDGETS), "widgets")).toBeNull();
    const el = await opened({ ...WIDGETS, "data-widgets-page": "/saved/" });
    const link = opener(el, "widgets") as HTMLAnchorElement;
    expect(link.getAttribute("href")).toBe("/saved/");
    const heard: LinkDetail[] = [];
    el.addEventListener(LINK_EVENT, (event) => {
      heard.push((event as CustomEvent<LinkDetail>).detail);
      event.preventDefault();
    });
    const click = new MouseEvent("click", { bubbles: true, cancelable: true, composed: true });
    link.dispatchEvent(click);
    expect(heard).toEqual([{ href: link.href, messageId: null }]);
    expect(click.defaultPrevented).toBe(true);
  });

  it.each(["javascript:alert(1)", " JavaScript:alert(1)", "data:text/html,hi", "http://["])(
    "has no button for the widgets page %j, which is no web address",
    async (page) => {
      const el = await opened({ ...WIDGETS, "data-widgets-page": page });

      expect(rows(el)).toContain("Widgets");
      expect(opener(el, "widgets")).toBeNull();
    },
  );

  it.each(["saved?all=1", "https://example.com/saved/"])(
    "links the widgets page %j as the host wrote it",
    async (page) => {
      const el = await opened({ ...WIDGETS, "data-widgets-page": page });

      expect(opener(el, "widgets")?.getAttribute("href")).toBe(page);
    },
  );
});

describe("the way out", () => {
  it("is Back, and the welcome going", async () => {
    const el = await opened();
    find(el, ".header-btn--back")?.click();
    expect(title(el)).toBeNull();
    expect(find(el, ".chat")?.hasAttribute("data-panel-view")).toBe(false);

    el.openHowItWorks();
    await settleChunks();
    el.removeAttribute("data-welcome");
    expect(title(el)).toBeNull();
  });

  it("is not taken by the welcome going once another panel has its place", async () => {
    const el = await opened(EDITORS);
    el.openRoutines();
    await settleChunks();

    el.removeAttribute("data-welcome");

    expect(title(el)).toBe(DEFAULT_UI_STRINGS.routines);
  });
});
