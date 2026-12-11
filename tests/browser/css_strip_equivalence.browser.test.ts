import { beforeAll, describe, expect, inject, it, vi } from "vitest";
import { stripCssLiteral } from "../../scripts/strip_css_literal.mjs";
import type * as Bundle from "../../src/bundle.js";
import { CONNECT_ROW_STYLES } from "../../src/connectors/connect_row_styles.js";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { composeStyles } from "../../src/ui/styles.js";
import { makeFakeAgent } from "../helpers/fake_agent.js";
import { STYLES } from "../helpers/full_styles.js";

declare global {
  interface ImportMeta {
    glob(pattern: string, options: { eager: true }): Record<string, Record<string, unknown>>;
  }
}

/** Every stylesheet module, as Vite serves the source: comments and spacing intact. */
const MODULES = import.meta.glob("../../src/**/*_styles.ts", { eager: true });

/** Every string a stylesheet module exports, named `path#export`. */
const SHEETS: [string, string][] = Object.entries(MODULES).flatMap(([path, exports]) =>
  Object.entries(exports).flatMap(([name, value]): [string, string][] =>
    typeof value === "string" ? [[`${path}#${name}`, value]] : [],
  ),
);

/** A quoted CSS string, which the comparison never normalises. */
const QUOTED = /("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')/;

/**
 * A declared value, each run of whitespace outside its strings collapsed.
 * Chromium serialises a custom property, or any value holding a var(), as the
 * token stream written, line breaks and indents included, and substitution
 * reads tokens, so only a run's presence carries meaning; one that vanished
 * still shows. Every other value is serialised canonically already.
 */
function tokens(value: string): string {
  return value
    .split(QUOTED)
    .map((part, n) => (n % 2 === 1 ? part : part.replace(/\s+/g, " ")))
    .join("")
    .trim();
}

/** One rule as Chromium parsed it: its prelude, its declarations and its nested rules. */
function describeRule(rule: CSSRule): string[] {
  const prelude = rule.cssText.slice(0, rule.cssText.indexOf("{")).trim();
  const style = "style" in rule ? (rule.style as CSSStyleDeclaration) : undefined;
  if (style === undefined && !("cssRules" in rule)) {
    return [rule.cssText];
  }
  const declarations = [...(style ?? [])].map((name) => {
    const value = style?.getPropertyValue(name) ?? "";
    const priority = style?.getPropertyPriority(name) ?? "";
    return `${name}: ${tokens(value)} ${priority}`;
  });
  const nested =
    "cssRules" in rule ? [...(rule.cssRules as CSSRuleList)].flatMap(describeRule) : [];
  return [`${prelude} {`, ...declarations, ...nested, "}"];
}

/** The sheet Chromium parses from `css`, rule by rule, in order. */
function rules(css: string): string[] {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  return [...sheet.cssRules].flatMap(describeRule);
}

describe("the stripped stylesheets parse as the source does", () => {
  it("finds every module, and strips something from them", () => {
    expect(Object.keys(MODULES).length).toBeGreaterThan(50);
    const source = SHEETS.reduce((sum, [, css]) => sum + css.length, 0);
    const stripped = SHEETS.reduce((sum, [, css]) => sum + stripCssLiteral(css).length, 0);
    expect(stripped).toBeLessThan(source * 0.75);
  });

  it.each(SHEETS)("%s keeps every rule, in order", (_, css) => {
    const source = rules(css);
    const stripped = rules(stripCssLiteral(css));
    expect(stripped).toEqual(source);
  });
});

describe("the vendored bundle's sheet", () => {
  let bundle: typeof Bundle;

  beforeAll(async () => {
    const dir = inject("vendoredDir");
    // Dynamic, because the file does not exist until the global setup built it.
    bundle = (await import(
      /* @vite-ignore */ `/${dir}/agents-web-components.bundle.js`
    )) as typeof Bundle;
    bundle.defineChat();
  });

  // Two literals keep theirs: a comment opened in one closes in the next.
  it("carries almost none of the source sheet's comments", () => {
    const comments = STYLES.match(/\/\*[\s\S]*?\*\//g) ?? [];
    const shipped = comments.filter((comment) => inject("vendoredBundle").includes(comment));
    expect(comments.length).toBeGreaterThan(200);
    expect(shipped.length).toBeLessThan(comments.length / 10);
  });

  it("is the source's sheet rule for rule, before a feature loads and with every feature loaded", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ routines: [], skills: [], connectors: [] })),
    );
    const el = document.createElement(ELEMENT_TAG) as AgUiChat;
    el.setAttribute("data-routines-url", "/agent/routines/");
    el.setAttribute("data-skill-editor-url", "/agent/skills/editor/");
    el.setAttribute("data-connectors-url", "/agent/connectors/");
    el.setAttribute("endpoint", "/agent/");
    el.setAttribute("data-slash-commands", "");
    document.body.appendChild(el);
    const [built] = el.shadowRoot?.adoptedStyleSheets ?? [];
    const parsed = () => [...(built?.cssRules ?? [])].flatMap(describeRule);
    expect(built).toBeDefined();
    expect(parsed()).toEqual(rules(`${composeStyles()}${CONNECT_ROW_STYLES}`));
    el.openRoutines();
    el.openSkillEditor();
    el.openConnectors();
    el.enableCharts();
    el.agentFactory = () =>
      makeFakeAgent({
        script: (emit) => {
          emit.subAgentStarted("run-0", "loader", "no-card");
          emit.runEnd();
        },
      }).agent;
    await el.sendMessage("load");
    // The shipped features' rules, each in its slot, as the source composes them.
    const full = rules(`${STYLES}${CONNECT_ROW_STYLES}`);
    await expect.poll(() => parsed().length).toBe(full.length);
    expect(parsed()).toEqual(full);
    el.remove();
    vi.unstubAllGlobals();
  });
});
