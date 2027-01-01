import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { PAPER_STYLES } from "../../src/widget/paper_styles.js";
import { WIDGET_STYLES } from "../../src/widget/widget_styles.js";
import { all, one } from "../helpers/control_looks.js";
import { bytes, inkContrast } from "../helpers/ink_contrast.js";
import {
  failedInbox,
  failedSurface,
  failedWidget,
  markedThreads,
  type Scheme,
} from "../helpers/inked_elements.js";

/**
 * What the thread list, the inbox, the widget and an A2UI surface write in a host's accent and danger
 * colour: at 4.5:1 on their panel where the colour itself does not read, and as given where it does.
 */

type Coloured = Required<Scheme>;
const TEXT = 4.5;
const FAINT: readonly Coloured[] = [
  { scheme: "light", accent: "#79aec8", danger: "#ff8a80" },
  { scheme: "dark", accent: "#1e3a5f", danger: "#7f1d1d" },
];
const READING: readonly Coloured[] = [
  { scheme: "light", accent: "#0b5cad", danger: "#a3161a" },
  { scheme: "dark", accent: "#7cc4ff", danger: "#ffa198" },
];
type Written = readonly (readonly [
  el: HTMLElement,
  which: "accent" | "danger",
  property?: "background-color",
])[];

const name = (el: HTMLElement): string => el.getAttribute("part") ?? el.className;

async function threads(scheme: Scheme): Promise<Written> {
  const list = await markedThreads(scheme);
  const bin = one(list, ".delete");
  // At rest it has no width, so the row takes the pointer first.
  await userEvent.hover(one(list, ".row"));
  await userEvent.hover(bin);
  return [
    [one(list, "[part~='mark-running']"), "accent"],
    [one(list, "[part~='mark-unread']"), "accent", "background-color"],
    [one(list, "[part~='mark-failed']"), "danger", "background-color"],
    [bin, "danger"],
  ];
}

async function inbox(scheme: Scheme): Promise<Written> {
  const element = await failedInbox(scheme);
  return [
    [one(element, ".destructive"), "danger"],
    [one(element, ".answer-error"), "danger"],
  ];
}

async function widget(scheme: Scheme): Promise<Written> {
  const card = await failedWidget(scheme);
  return [
    [one(card, ".tool-call-raw-toggle"), "accent"],
    [one(card, ".messages[data-failed] .status"), "danger"],
    [one(card, ".frame-button.delete"), "danger"],
    [one(card, ".question-status[data-failed]"), "danger"],
  ];
}

async function surface(scheme: Scheme): Promise<Written> {
  const el = await failedSurface(scheme);
  return [
    [one(el, "[part~='a2ui-text-field-message'][data-severity='error']"), "danger"],
    [one(el, "[part~='a2ui-save-error']:not(:empty)"), "danger"],
  ];
}

const ELEMENTS = [
  ["the thread list", threads],
  ["the inbox", inbox],
  ["the widget", widget],
  ["an A2UI surface", surface],
] as const;

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn());
});

afterEach(async () => {
  await userEvent.unhover(document.body);
  vi.unstubAllGlobals();
  document.body.replaceChildren();
  document.documentElement.style.colorScheme = "";
});

describe.each(ELEMENTS)("a host's colours in %s", (_, drawn) => {
  it.each(FAINT)("are written readably where they are faint on a $scheme page", async (scheme) => {
    for (const [el, , property] of await drawn(scheme)) {
      expect.soft(inkContrast(el, property), name(el)).toBeGreaterThanOrEqual(TEXT);
    }
  });

  it.each(READING)("are written as given where they read on a $scheme page", async (scheme) => {
    for (const [el, which] of await drawn(scheme)) {
      expect.soft(bytes(getComputedStyle(el).color), name(el)).toEqual(bytes(scheme[which]));
    }
  });
});

describe("a fill and a line in a host's faint colour", () => {
  it("keep the colour itself", async () => {
    const [scheme] = FAINT as [Coloured];
    const list = await markedThreads(scheme);
    one(list, ".delete").click();
    const agree = one(list, ".confirm .yes");
    expect(bytes(getComputedStyle(agree).backgroundColor)).toEqual(bytes(scheme.danger));
    const el = await failedSurface(scheme);
    const line = getComputedStyle(one(el, "[part~='a2ui-save-input'][aria-invalid='true']"));
    expect(bytes(line.borderTopColor)).toEqual(bytes(scheme.danger));
  });
});

describe("the themes' own colours", () => {
  it.each(["light", "dark"] as const)("are written as they were on a %s page", async (scheme) => {
    const [accent, danger] = scheme === "light" ? ["#232326", "#b91c1c"] : ["#f0f0f2", "#f87171"];
    for (const drawn of [threads, inbox, widget, surface]) {
      for (const [el, which] of await drawn({ scheme })) {
        const given = which === "accent" ? accent : danger;
        expect.soft(bytes(getComputedStyle(el).color), name(el)).toEqual(bytes(given as string));
      }
    }
  });
});

describe("a widget on paper", () => {
  it("writes a failure in the paper's own red, whatever the page's is", () => {
    const paper = document.createElement("div");
    paper.style.setProperty("--ag-ui-danger", "#ff8a80");
    document.body.append(paper);
    const root = paper.attachShadow({ mode: "open" });
    root.innerHTML = `<style>${WIDGET_STYLES}${PAPER_STYLES}</style><p class="failed">No.</p>`;
    const [failed] = all(paper, ".failed") as [HTMLElement];
    expect(bytes(getComputedStyle(failed).color)).toEqual(bytes("#b91c1c"));
  });
});
