import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG, OPEN_EDITOR_EVENT, SKILL_COPY_EVENT, SKILLS_TAG } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import type { SkillCopyDetail } from "../src/core/events/skill_copy_detail.js";
import type { AgUiSkills } from "../src/skills/ag_ui_skills.js";
import { defineSkills } from "../src/skills/define_skills.js";
import recorded from "./fixtures/skill_editor.json";

type Row = Record<string, unknown>;

/** The recorded list of a person who has one skill, and may only read the one Northwind sent. */
const [OWN, SENT] = recorded.answers.managingListReadOnly.body.skills as readonly Row[] as [
  Row,
  Row,
];
const URL_BASE = "/s/";
const TEMPLATE = {
  name: "renewal-brief",
  description: "Prepare a renewal call.",
  body: "Read the account, then list the open risks.",
  userInvocable: true,
  modelInvocable: true,
};
const SENTENCE = "You can use this skill, but not change it.";

let rows: Row[];
let sent: { readonly route: string; readonly headers: Headers; readonly body: unknown }[];
let created: { readonly status: number; readonly body: unknown };
let refuseQuery: boolean;

beforeEach(() => {
  defineSkills();
  defineChat();
  rows = [OWN, SENT];
  sent = [];
  created = recorded.answers.copied;
  refuseQuery = false;
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? "GET";
    const body = typeof init.body === "string" ? JSON.parse(init.body) : null;
    sent.push({ route: `${method} ${url}`, headers: new Headers(init.headers), body });
    if (!url.startsWith(URL_BASE)) {
      return Response.json([]);
    }
    if (method === "POST") {
      return Response.json(created.body, { status: created.status });
    }
    if (url.includes("?") && refuseQuery) {
      return Response.json({ error: "unknown parameter" }, { status: 400 });
    }
    const all = url.endsWith("?include=readonly");
    return Response.json({ skills: rows.filter((row) => all || row["editable"] !== false) });
  });
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

async function settle(): Promise<void> {
  for (let i = 0; i < 5; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

async function mount(): Promise<AgUiSkills> {
  const element = document.createElement(SKILLS_TAG) as AgUiSkills;
  element.setAttribute("data-skill-editor-url", URL_BASE);
  document.body.append(element);
  await settle();
  return element;
}

const all = (element: Element, selector: string) => [
  ...(element.shadowRoot as ShadowRoot).querySelectorAll<HTMLElement>(selector),
];
const words = (element: Element, selector: string) =>
  all(element, selector).map((each) => each.textContent);
const part = (element: Element, name: string) => all(element, `[part~="${name}"]`)[0];

function press(element: Element, selector: string): void {
  const [found] = all(element, selector);
  expect(found, selector).toBeDefined();
  found?.click();
}

const openRow = (element: Element, id: unknown) =>
  press(element, `[data-row="${id}"] .skill-row-open`);
const value = (element: Element, name: string) =>
  (part(element, name) as HTMLInputElement | undefined)?.value;
const form = (element: Element) => ({
  name: value(element, "skill-name-input"),
  description: value(element, "skill-description-input"),
  body: value(element, "skill-body-input"),
  reach: all(element, '[part~="skill-switch-input"]').map(
    (box) => (box as HTMLInputElement).checked,
  ),
});
const writes = () => sent.filter(({ route }) => !route.startsWith("GET"));

describe("a skill that someone manages, in the list", () => {
  it("says who manages it on its own row, and marks the row as read only", async () => {
    const element = await mount();
    expect(words(element, `[data-row="${SENT["id"]}"] [part~="managed-mark"]`)).toEqual([
      "Managed by Northwind",
    ]);
    expect(words(element, '[part~="managed-mark"]')).toHaveLength(1);
    expect(all(element, '[part~="skill-row-read-only"]').map((row) => row.dataset["row"])).toEqual([
      SENT["id"],
    ]);
  });

  it("offers no Turn on for one that is off and may only be read", async () => {
    rows = [
      { ...OWN, enabled: false },
      { ...SENT, enabled: false },
    ];
    const element = await mount();
    expect(words(element, `[data-row="${OWN["id"]}"] button`)).toContain("Turn on");
    expect(words(element, `[data-row="${SENT["id"]}"] button`)).toHaveLength(1);
  });

  it("says it in the page's words, and leaves out a name that is blank", async () => {
    rows = [SENT, { ...SENT, id: "b", managed: { by: " " } }];
    const element = await mount();
    element.strings = { managedBy: "Gerido por {name}" };
    await element.refresh();
    expect(words(element, '[part~="managed-mark"]')).toEqual(["Gerido por Northwind"]);
  });

  it("takes the page's own content for a skill by its id, on the row and where it opens", async () => {
    const element = await mount();
    const logo = document.createElement("img");
    logo.slot = `managed-mark-${SENT["id"]}`;
    element.append(logo);
    const given = () =>
      all(element, '[part~="managed-mark"] slot').map((slot) =>
        (slot as HTMLSlotElement).assignedElements(),
      );
    expect(given()).toEqual([[logo]]);
    openRow(element, SENT["id"]);
    expect(given()).toEqual([[logo]]);
  });

  it("tells the page each skill's id, name and who manages it, never its text", async () => {
    const element = await mount();
    const expected = [
      { id: OWN["id"], name: "weekly-report" },
      { id: SENT["id"], name: "renewal-brief", managed: SENT["managed"] },
    ];
    expect(element.skills).toStrictEqual(expected);
    (element.skills[1]?.managed?.custom as Row)["templateId"] = "changed";
    expect(element.skills).toStrictEqual(expected);
  });

  it("has told it by the time a refresh settles, and tells none before the first answer", async () => {
    const element = document.createElement(SKILLS_TAG) as AgUiSkills;
    element.setAttribute("data-skill-editor-url", URL_BASE);
    document.body.append(element);
    expect(element.skills).toEqual([]);
    await element.refresh();
    expect(element.skills).toHaveLength(2);
  });
});

describe("a skill the person may only read, opened", () => {
  it("shows what it says and why it is as it is, and nothing that would change it", async () => {
    rows = [OWN, { ...SENT, scope: "personal", scopes: ["shared"] }];
    const element = await mount();
    openRow(element, SENT["id"]);
    expect(words(element, ".panel-view-title")).toEqual(["View skill"]);
    expect(words(element, '[part~="skill-view-text"]')).toEqual([
      TEMPLATE.description,
      "In the / menu\nAgent may load it on its own",
      TEMPLATE.body,
    ]);
    expect(part(element, "managed-mark")?.textContent).toBe("Managed by Northwind");
    expect(part(element, "managed-reason")?.textContent).toBe(
      "Customer Success keeps it up to date with each release.",
    );
    expect(part(element, "skill-view-notice")?.textContent).toContain(SENTENCE);
    expect(all(element, "input, textarea, select, form")).toEqual([]);
    expect(words(element, ".panel-view-body button, .panel-view-footer button")).toEqual([
      "Copy as my own",
    ]);
  });

  it("links to the server's address in a tab that cannot reach this page", async () => {
    const element = await mount();
    openRow(element, SENT["id"]);
    const link = part(element, "managed-link") as HTMLAnchorElement;
    expect([link.getAttribute("href"), link.target, link.rel, link.textContent]).toEqual([
      "https://help.example/templates",
      "_blank",
      "noopener noreferrer",
      "About templates",
    ]);
  });

  it("draws no link for an address that is a script", async () => {
    rows = [{ ...SENT, managed: { by: "N", link: { url: "javascript:alert(1)", label: "Go" } } }];
    const element = await mount();
    openRow(element, SENT["id"]);
    expect(part(element, "managed-mark")?.textContent).toBe("Managed by N");
    expect(all(element, "a")).toEqual([]);
  });

  it("shows one nobody manages, off and without a description, as what there is of it", async () => {
    const { managed: _managed, ...plain } = SENT;
    rows = [
      { ...plain, description: "", enabled: false, userInvocable: false, modelInvocable: false },
    ];
    const element = await mount();
    openRow(element, SENT["id"]);
    expect(words(element, '[part~="skill-view-text"]')).toEqual(["Off", TEMPLATE.body]);
    expect(part(element, "skill-view-notice")?.children).toHaveLength(1);
  });

  it("offers no copy where the server says so, and says nothing of one", async () => {
    rows = [{ ...SENT, copyable: false }];
    const element = await mount();
    openRow(element, SENT["id"]);
    expect(part(element, "skill-copy")).toBeUndefined();
    expect(part(element, "skill-view-notice")?.lastElementChild?.textContent).toBe(SENTENCE);
  });

  it("goes back to the list", async () => {
    const element = await mount();
    openRow(element, SENT["id"]);
    press(element, ".header-btn--back");
    expect(all(element, "[data-row]")).toHaveLength(2);
    expect(part(element, "skill-view")).toBeUndefined();
  });

  it("is decided by editable alone: a managed skill the person may write opens in the form", async () => {
    const { editable: _editable, ...writable } = SENT;
    rows = [
      { ...writable, editable: true, copyable: false, scopes: [] },
      { ...OWN, editable: false },
    ];
    const element = await mount();
    expect(all(element, '[part~="skill-row-read-only"]').map((row) => row.dataset["row"])).toEqual([
      OWN["id"],
    ]);
    openRow(element, SENT["id"]);
    expect(form(element).body).toBe(TEMPLATE.body);
    expect(part(element, "skill-save")?.textContent).toBe("Save");
  });
});

describe("Copy as my own", () => {
  /** Press it on the sent skill, with `listener` on the event, and give what the event carried. */
  async function copy(
    element: HTMLElement,
    listener: (event: CustomEvent<SkillCopyDetail>) => void = () => {},
  ): Promise<SkillCopyDetail[]> {
    const heard: SkillCopyDetail[] = [];
    document.body.addEventListener(
      SKILL_COPY_EVENT,
      (event) => {
        const copied = event as CustomEvent<SkillCopyDetail>;
        heard.push(structuredClone(copied.detail));
        listener(copied);
      },
      { once: true },
    );
    openRow(element, SENT["id"]);
    press(element, '[part~="skill-copy"]');
    await settle();
    return heard;
  }

  it("opens the new-skill form with what the skill says, and saves nothing", async () => {
    const element = await mount();
    expect(await copy(element)).toEqual([{ id: SENT["id"], draft: TEMPLATE }]);
    expect(form(element)).toEqual({
      name: TEMPLATE.name,
      description: TEMPLATE.description,
      body: TEMPLATE.body,
      reach: [true, true],
    });
    expect(part(element, "skill-save")?.textContent).toBe("Create");
    expect(writes()).toEqual([]);
  });

  it("creates an ordinary skill once the person saves, beside the one it was copied from", async () => {
    const element = await mount();
    await copy(element);
    press(element, '[part~="skill-save"]');
    await settle();
    expect(writes().map(({ route, body }) => [route, body])).toEqual([["POST /s/", TEMPLATE]]);
    expect(element.skills.map(({ id }) => id)).toEqual(["109", OWN["id"], SENT["id"]]);
  });

  it("says on the field that a name is taken, and keeps the form", async () => {
    created = { status: 400, body: { error: "You have one of that name.", field: "name" } };
    const element = await mount();
    await copy(element);
    press(element, '[part~="skill-save"]');
    await settle();
    expect(words(element, '[data-field="name"] [part~="skill-field-error"]')).toEqual([
      "You have one of that name.",
    ]);
    expect(form(element).body).toBe(TEMPLATE.body);
  });

  it("opens the form with what a listener made of the draft", async () => {
    const element = await mount();
    await copy(element, ({ detail }) => {
      detail.draft.name = "my-renewals";
      detail.draft.modelInvocable = false;
    });
    expect(form(element)).toMatchObject({ name: "my-renewals", reach: [true, false] });
  });

  it("opens no form where the page cancels it", async () => {
    const element = await mount();
    expect(await copy(element, (event) => event.preventDefault())).toHaveLength(1);
    expect(all(element, "form")).toEqual([]);
    expect(part(element, "skill-view")).toBeDefined();
  });

  it("opens no form in an element the listener took off the page", async () => {
    const element = await mount();
    expect(await copy(element, () => element.remove())).toHaveLength(1);
    expect(all(element, "form")).toEqual([]);
  });

  it("starts an empty form for a new skill after a copy was left", async () => {
    const element = await mount();
    await copy(element);
    press(element, '[part~="skill-cancel"]');
    press(element, ".header-btn--new-skill");
    expect(form(element)).toMatchObject({ name: "", body: "" });
  });

  it.each([null, "external"])(
    "opens in the chat's own panel, where the skill was read, with data-editors %s",
    async (editors) => {
      const chat = document.createElement(ELEMENT_TAG) as AgUiChat;
      chat.setAttribute("endpoint", "/a/");
      chat.setAttribute("data-start-open", "");
      chat.setAttribute("data-skill-editor-url", URL_BASE);
      if (editors !== null) {
        chat.setAttribute("data-editors", editors);
      }
      const opened = vi.fn();
      chat.addEventListener(OPEN_EDITOR_EVENT, opened);
      document.body.append(chat);
      await settle();
      chat.openSkillEditor();
      await vi.waitFor(() => expect(all(chat, "[data-row]")).toHaveLength(2));
      expect(await copy(chat)).toEqual([{ id: SENT["id"], draft: TEMPLATE }]);
      expect(form(chat).body).toBe(TEMPLATE.body);
      expect(opened).not.toHaveBeenCalled();
    },
  );
});

describe("the list on a server that refuses the query", () => {
  it("is read without it, with the host's headers on both requests", async () => {
    refuseQuery = true;
    const chat = document.createElement(ELEMENT_TAG) as AgUiChat;
    chat.setAttribute("endpoint", "/a/");
    chat.getHeaders = () => ({ "X-Tenant": "7" });
    const element = document.createElement(SKILLS_TAG) as AgUiSkills;
    element.setAttribute("data-skill-editor-url", URL_BASE);
    element.chat = chat;
    document.body.append(chat, element);
    await settle();
    expect(all(element, "[data-row]").map((row) => row.dataset["row"])).toEqual([OWN["id"]]);
    expect(
      sent
        .filter(({ route }) => route.startsWith(`GET ${URL_BASE}`))
        .map(({ route, headers }) => [route, headers.get("X-Tenant")]),
    ).toEqual([
      ["GET /s/?include=readonly", "7"],
      ["GET /s/", "7"],
    ]);
  });
});
