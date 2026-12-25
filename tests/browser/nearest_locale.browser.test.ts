import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { A2UI_CATALOG } from "../../src/a2ui/a2ui_catalog.js";
import { registerA2ui } from "../../src/a2ui.js";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { buildRoutineForm } from "../../src/ui/routines/build_routine_form.js";
import { DEFAULT_UI_STRINGS } from "../../src/ui/ui_strings.js";
import type { AgUiWidget } from "../../src/widget/ag_ui_widget.js";
import { defineWidget } from "../../src/widget/define_widget.js";
import recorded from "../fixtures/routines.json";
import { type Emit, makeFakeAgent } from "../helpers/fake_agent.js";

/**
 * What is written outside the tool cards follows the page's `lang`. In Chromium,
 * where `navigator.language` and `Intl`'s default are the browser's own: English.
 */
const CATALOG_ID = A2UI_CATALOG.catalogId;
const SAVED_AT = "2026-12-01T09:00:00Z";
const VIEWER_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

const call = (name: string, args: Record<string, unknown>) => ({ "@call": name, args });
const text = (id: string, value: unknown) => ({ id, component: "Text", text: value });
const TEXTS = [
  text("number", call("formatNumber", { value: 1234.5 })),
  text("money", call("formatCurrency", { value: 1234.5, currency: "EUR" })),
  text("day", call("formatDate", { value: "2026-12-01", format: "EEEE, d. MMMM" })),
  // 0 is "one" in French, "other" in English and German.
  text("count", call("pluralize", { value: 0, one: "un", other: "many" })),
];
const OPERATIONS = [
  {
    version: "1.0",
    createSurface: {
      surfaceId: "s",
      catalogId: CATALOG_ID,
      components: [
        { id: "root", component: "Column", children: TEXTS.map(({ id }) => id) },
        ...TEXTS,
      ],
    },
  },
];

const ENGLISH = ["1,234.5", "€1,234.50", "Tuesday, 1. December", "many"];
const GERMAN = ["1.234,5", "1.234,50 €", "Dienstag, 1. Dezember", "many"];

/** The surface's texts, a no-break space read as a space. */
function words(root: ParentNode): string[] {
  return TEXTS.map(({ id }) =>
    (root.querySelector(`[data-a2ui-id="${id}"]`)?.textContent ?? "").replace(/\s/g, " ").trim(),
  );
}

const inLocale = (locale: string | undefined, options: Intl.DateTimeFormatOptions, at: Date) =>
  new Intl.DateTimeFormat(locale, options).format(at);
const savedIn = (locale: string | undefined) =>
  inLocale(
    locale,
    { dateStyle: "medium", timeStyle: "short", timeZone: VIEWER_ZONE },
    new Date(SAVED_AT),
  );

let pageLang: string | null = null;

beforeEach(() => {
  pageLang = document.documentElement.getAttribute("lang");
  document.documentElement.removeAttribute("lang");
  defineChat();
  defineWidget();
});

afterEach(() => {
  window.dispatchEvent(new Event("afterprint"));
  document.body.replaceChildren();
  document.documentElement.removeAttribute("lang");
  if (pageLang !== null) {
    document.documentElement.lang = pageLang;
  }
  vi.unstubAllGlobals();
});

async function widget(): Promise<AgUiWidget> {
  const detail = {
    id: "1",
    title: "Report",
    scope: "personal",
    mode: "snapshot",
    savedAt: SAVED_AT,
    savedBy: null,
    pinned: false,
    catalogId: CATALOG_ID,
    operations: OPERATIONS,
    paths: [],
    actions: [],
    minRefreshSeconds: 0,
  };
  vi.stubGlobal("print", () => {});
  vi.stubGlobal("fetch", async () => Response.json(detail));
  const element = document.createElement("ag-ui-widget");
  element.setAttribute("data-widgets-url", "/widgets/");
  element.setAttribute("data-print-page-header", "date");
  element.setAttribute("widget-id", "1");
  document.body.append(element);
  await vi.waitUntil(() => element.shadowRoot?.querySelector('[data-a2ui-id="count"]'));
  return element as AgUiWidget;
}

const savedLine = (element: Element) =>
  element.shadowRoot?.querySelector('[part~="saved"]')?.textContent ?? "";

async function chatSurface(): Promise<ParentNode> {
  const { agent } = makeFakeAgent({
    script: (emit: Emit) => {
      emit.runStart();
      emit.activity("a2ui-surface", { a2ui_operations: OPERATIONS }, "m1");
      emit.runEnd();
    },
  });
  const chat = document.createElement(ELEMENT_TAG) as AgUiChat;
  chat.setAttribute("endpoint", "/agent/");
  chat.setAttribute("placement", "embedded");
  chat.agentFactory = () => agent;
  registerA2ui(chat);
  document.body.append(chat);
  void chat.sendMessage("go");
  await vi.waitUntil(() => chat.shadowRoot?.querySelector('[data-a2ui-id="count"]'));
  return chat.shadowRoot as ShadowRoot;
}

function weekdays(): string[] {
  const host = document.createElement("div");
  document.body.append(host);
  const { form } = buildRoutineForm(
    {
      name: "",
      prompt: "",
      schedule: { kind: "weekly", weekdays: [0], at: "09:00" },
      timezone: "UTC",
      enabled: true,
      preapprovedTools: [],
      confirmDestructive: [],
    },
    [],
    DEFAULT_UI_STRINGS,
    () => {},
    host,
  );
  return [...form.querySelectorAll(".routine-day")].map((day) => day.textContent ?? "");
}

const NEXT_AT = "2026-12-01T09:00:00Z";
const LAST_AT = "2026-10-06T07:30:00Z";
const nextIn = (locale: string | undefined) =>
  inLocale(
    locale,
    {
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZone: VIEWER_ZONE,
    },
    new Date(NEXT_AT),
  );
const lastIn = (locale: string | undefined) =>
  inLocale(
    locale,
    {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZone: VIEWER_ZONE,
    },
    new Date(LAST_AT),
  );

/** One routine's schedule, next run and last run, as the chat's routines view lists them. */
async function routineRow(): Promise<string[]> {
  const routine = {
    ...recorded.answers.created.body,
    id: "1",
    schedule: { kind: "weekly", weekdays: [0, 2], at: "18:05" },
    timezone: VIEWER_ZONE,
    enabled: true,
    nextFireAt: NEXT_AT,
  };
  const run = { runId: "r", threadId: "t", state: "finished", startedAt: LAST_AT };
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) =>
    Response.json(
      String(input).includes("/runs") ? { runs: [run] } : { routines: [routine], grantable: [] },
    ),
  );
  const chat = document.createElement(ELEMENT_TAG) as AgUiChat;
  chat.setAttribute("endpoint", "/agent/");
  chat.setAttribute("placement", "embedded");
  chat.setAttribute("data-routines-url", "/routines/");
  document.body.append(chat);
  await vi.waitUntil(() => chat.shadowRoot !== null);
  chat.openRoutines();
  const read = (part: string) =>
    chat.shadowRoot?.querySelector(`[part~="${part}"]`)?.textContent ?? "";
  await vi.waitUntil(() => read("routine-last").includes(","));
  return ["routine-schedule", "routine-next", "routine-last"].map(read);
}

/** The date the page's own box prints, from the sheet a print puts on the page. */
async function printedDate(element: AgUiWidget): Promise<string> {
  void element.print();
  await vi.waitUntil(() => document.adoptedStyleSheets.length > 0);
  const rules = [...document.adoptedStyleSheets].flatMap((sheet) =>
    [...sheet.cssRules].map((rule) => rule.cssText),
  );
  return /@bottom-left\s*\{[^}]*content:\s*"([^"]*)"/.exec(rules.join("\n"))?.[1] ?? "";
}

describe("a page whose lang is not the browser's", () => {
  it("writes a surface's numbers, money, days and plurals in the page's language", async () => {
    document.documentElement.lang = "de";
    expect(words(await chatSurface())).toEqual(GERMAN);
    expect(words((await widget()).shadowRoot as ShadowRoot)).toEqual(GERMAN);
  });

  it("chooses a plural by the page's language", async () => {
    document.documentElement.lang = "fr";
    expect(words(await chatSurface())[3]).toBe("un");
  });

  it("writes when a widget was saved in the page's language and the viewer's zone", async () => {
    document.documentElement.lang = "de";
    expect(savedLine(await widget())).toContain(savedIn("de"));
    // The premise: the browser writes it another way.
    expect(savedIn("de")).not.toBe(savedIn(undefined));
  });

  it("prints the page's date in the page's language", async () => {
    document.documentElement.lang = "de";
    const element = await widget();
    expect(await printedDate(element)).toBe(inLocale("de", { dateStyle: "medium" }, new Date()));
  });

  it("names a routine's weekdays in the page's language", () => {
    document.documentElement.lang = "de";
    expect(weekdays()).toEqual(["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"]);
  });

  it("lists a routine's schedule, next run and last run in the page's language", async () => {
    document.documentElement.lang = "de";
    const [schedule, next, last] = await routineRow();
    expect.soft(schedule).toBe("Mo und Mi at 18:05");
    expect.soft(next).toBe(`Next ${nextIn("de")}`);
    expect.soft(last).toBe(`Finished, ${lastIn("de")}`);
    // The premise: the browser writes both another way.
    expect(nextIn("de")).not.toBe(nextIn(undefined));
    expect(lastIn("de")).not.toBe(lastIn(undefined));
  });
});

describe.each([null, "", "de_DE", "not a language"])("a page whose lang is %j", (lang) => {
  beforeEach(() => {
    if (lang !== null) {
      document.documentElement.setAttribute("lang", lang);
    }
  });

  it("writes all of it in the browser's language", async () => {
    expect(words(await chatSurface())).toEqual(ENGLISH);
    const element = await widget();
    expect(words(element.shadowRoot as ShadowRoot)).toEqual(ENGLISH);
    expect(savedLine(element)).toContain(savedIn(undefined));
    expect(await printedDate(element)).toBe(
      inLocale(undefined, { dateStyle: "medium" }, new Date()),
    );
    expect(weekdays()).toEqual(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
  });

  it("lists a routine in the browser's language", async () => {
    expect((await routineRow()).map((line) => line.replace(/\s/g, " "))).toEqual([
      "Mon and Wed at 6:05 PM",
      `Next ${nextIn(undefined)}`.replace(/\s/g, " "),
      `Finished, ${lastIn(undefined)}`.replace(/\s/g, " "),
    ]);
  });
});
