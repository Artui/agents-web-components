import { afterEach, describe, expect, it, vi } from "vitest";
import { type AgUiAnswer, ANSWER_TAG, defineAnswer } from "../../src/answer.js";
import recorded from "../fixtures/answers.json";
import { bytes, inkContrast } from "../helpers/ink_contrast.js";

/** What the standalone answer writes in a host's accent and danger colour: 4.5:1 for text, 3:1 for an icon. */

const LIGHT = { fg: "#1b1b1d", bg: "#ffffff" };
const DARK = { fg: "#ececee", bg: "#161618" };
const SCHEMES = [
  { name: "a pale colour on a light panel", panel: LIGHT, accent: "#79aec8", danger: "#ff8a80" },
  { name: "a deep colour on a dark panel", panel: DARK, accent: "#1e3a5f", danger: "#7f1d1d" },
];
const READING = [
  { name: "light", panel: LIGHT, accent: "#0b5cad", danger: "#a3161a" },
  { name: "dark", panel: DARK, accent: "#7cc4ff", danger: "#ffa198" },
];
type Scheme = (typeof SCHEMES)[number];

async function answer(scheme: Scheme, status: number): Promise<ShadowRoot> {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(status === 200 ? recorded.getDone.body : "{}", {
          status,
          headers: { "Content-Type": recorded.getDone.content_type },
        }),
    ),
  );
  defineAnswer();
  const element = document.createElement(ANSWER_TAG) as AgUiAnswer;
  for (const [name, value] of Object.entries({
    src: "/answers/",
    skill: "explain-event",
    subject: "42",
    "data-message-actions": "copy,feedback",
  })) {
    element.setAttribute(name, value);
  }
  for (const [name, value] of Object.entries({
    "--ag-ui-fg": scheme.panel.fg,
    "--ag-ui-bg": scheme.panel.bg,
    "--ag-ui-accent": scheme.accent,
    "--ag-ui-danger": scheme.danger,
  })) {
    element.style.setProperty(name, value);
  }
  element.style.background = scheme.panel.bg;
  document.body.append(element);
  const root = element.shadowRoot as ShadowRoot;
  (root.querySelector('[part="trigger"]') as HTMLElement).click();
  await vi.waitFor(() => expect(element.state).toBe(status === 200 ? "done" : "failed"));
  return root;
}

async function confirmed(root: ShadowRoot): Promise<HTMLElement> {
  vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
  (root.querySelector(".message-action") as HTMLElement).click();
  return vi.waitFor(() => {
    const button = root.querySelector<HTMLElement>(".message-action--confirmed");
    expect(button).not.toBeNull();
    return button as HTMLElement;
  });
}

function pressed(root: ShadowRoot): HTMLElement {
  (root.querySelector(".message-action[aria-pressed]") as HTMLElement).click();
  return root.querySelector('.message-action[aria-pressed="true"]') as HTMLElement;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe("a host's colours on the standalone answer", () => {
  it.each(SCHEMES)("draws a confirmed copy readably in $name", async (scheme) => {
    expect(inkContrast(await confirmed(await answer(scheme, 200)))).toBeGreaterThanOrEqual(3);
  });

  it.each(SCHEMES)("draws a pressed rating readably in $name", async (scheme) => {
    expect(inkContrast(pressed(await answer(scheme, 200)))).toBeGreaterThanOrEqual(3);
  });

  it.each(SCHEMES)("writes a failure readably in $name", async (scheme) => {
    const status = (await answer(scheme, 500)).querySelector(".status") as HTMLElement;
    expect(inkContrast(status)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(READING)("leaves colours that read on a $name panel as given", async (scheme) => {
    const rated = pressed(await answer(scheme, 200));
    expect(bytes(getComputedStyle(rated).color)).toEqual(bytes(scheme.accent));
    const status = (await answer(scheme, 500)).querySelector(".status") as HTMLElement;
    expect(bytes(getComputedStyle(status).color)).toEqual(bytes(scheme.danger));
  });
});
