import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import {
  problems,
  SEVERAL_EXPORTS,
  thinDirectories,
  unreadExports,
} from "../scripts/check-structure.mjs";

const run = (source: string, path = "src/dom/fill_field.ts"): string[] => problems(path, source);

describe("check-structure", () => {
  it("passes the tree it is run on", () => {
    expect(execFileSync("node", ["scripts/check-structure.mjs"], { encoding: "utf8" })).toBe("");
  });

  it("allows one exported class or function, beside constants and types", () => {
    const one = "export function fillField(): void {}\n";
    expect(run(`export const LIMIT = 1;\nexport interface Field {}\n${one}`)).toEqual([]);
    expect(run(`${one}export async function fillAll(): Promise<void> {}\n`)).toEqual([
      expect.stringContaining("2 exported classes or functions (fillField, fillAll), and 1 may be"),
    ]);
    expect(run(`${one}export abstract class FillField {}\n`)).toHaveLength(1);
    expect(run(`${one}export function other(): void {}\n`, "src/dom/utils.ts")).toEqual([]);
  });

  it.each([
    "export const fillAll = (): void => {};",
    "export const fillAll = async <T>(a: T): Promise<void> => {};",
    "export const fillAll: (fill: (a: string) => void) => void = (fill) => fill(LIMIT);",
    "export const fillAll = function (): void {};",
    "export const fillAll: Fill = field => {};",
    "export const fillAll = (fill: (a: string) => void): void => {};",
    "export const FillAll = class {};",
  ])("counts a function or class held in a constant: %s", (source) => {
    const one = "export function fillField(): void {}\n";
    expect(run(`${one}${source}\n`)).toEqual([expect.stringContaining("2 exported classes")]);
  });

  it("reads code, not what a string or a comment says", () => {
    const one = "export function fillField(): void {}\n";
    expect(run(`${one}export const HINT = "use = () => x";\n`)).toEqual([]);
    expect(run("/*\nlet last = 0;\n*/\n")).toEqual([]);
  });

  it("does not count a constant that is worked out by a function", () => {
    const one = "export function fillField(): void {}\n";
    expect(run(`${one}export const ALL = (LIST as Row[]).map((row) => row.id);\n`)).toEqual([]);
    expect(run(`${one}export const ALL = (1 + 2) * 3;\n`)).toEqual([]);
  });

  it("wants an export stated where the thing is declared, except in an entry", () => {
    const listed =
      "function fillField(): void {}\nfunction b(): void {}\nexport { fillField, b };\n";
    expect(run(listed)).toEqual([expect.stringContaining("exports in a list")]);
    expect(run('export { fillField } from "./dom/fill_field.js";\n')).toEqual([]);
    expect(run("import { b } from './b.js';\nexport { b };\n", "src/index.ts")).toEqual([]);
    expect(run("declare global {}\nexport {};\n")).toEqual([]);
  });

  it("holds each listed file to its count, in both directions", () => {
    const [path, count] = Object.entries(SEVERAL_EXPORTS)[0] as [string, number];
    const source = (many: number): string =>
      Array.from({ length: many }, (_, i) => `export function client${i}(): void {}\n`).join("");
    expect(run(source(count), path)).toEqual([]);
    expect(run(source(count + 1), path)).toHaveLength(1);
    expect(run(source(count - 1), path)).toEqual([expect.stringContaining("lower its count")]);
  });

  it("wants the file named for what it exports", () => {
    expect(run("export function openDrawer(): void {}\n")).toEqual([
      expect.stringContaining("openDrawer, which shares no word with the file name"),
    ]);
    expect(run("export class SubAgentPanel {}\n", "src/ui/progress/subagent_panel.ts")).toEqual([]);
    expect(run("export function subAgent(): void {}\n", "src/ui/progress/subagent.ts")).toEqual([]);
  });

  it.each([
    "let last = 0;",
    "export let last: string | undefined;",
    "const seen = new Set<string>();",
    "const seen: Map<string, number> = new Map();",
    "export const cache = new WeakMap<object, string>();",
    "const queue: string[] = [];",
    "const memo: Record<string, string> = {};",
    "const handlers: Map<string, () => void> = new Map();",
    "const handlers: Map<string, SomeVeryLongTypeName> =\n  new Map();",
    "const state = { last: 0 };\nfunction next(): void {\n  state.last += 1;\n}",
    "const state = { last: 0 };\nfunction next(): void {\n  state.last++;\n}",
    "const table = { a: 1 };\nfunction put(key: string): void {\n  table[key] = 2;\n}",
    "const state = { last: 0 };\nfunction next(): void {\n  ++state.last;\n}",
    "const state = { last: 0 };\nfunction next(): void {\n  delete state.last;\n}",
    "const state = { last: 0 };\nfunction next(): void {\n  Object.assign(state, { last: 1 });\n}",
    "const queue = [first];\nfunction put(): void {\n  queue.push(1);\n}",
    "export class FillField {\n  static cache = new Map<string, string>();\n}",
    "export class FillField {\n  static #last: string | null = null;\n}",
    "export class FillField {\n  private static readonly seen: Set<string> = new Set();\n}",
  ])("refuses mutable module state: %s", (source) => {
    expect(run(`${source}\n`)).toEqual([expect.stringContaining("is mutable module state")]);
  });

  it("allows constants, state inside a function, and the registries it lists", () => {
    expect(run('const TAGS: ReadonlySet<string> = new Set(["p"]);\n')).toEqual([]);
    expect(run("const NONE: readonly string[] = [];\n")).toEqual([]);
    expect(run("function count(): void {\n  let last = 0;\n}\n")).toEqual([]);
    expect(run("const TABLE = { a: 1 };\nconst same = TABLE.a === 1;\n")).toEqual([]);
    const element = "function show(el: HTMLElement): void {\n  el.style.color = this.#style.a;\n";
    expect(run(`const style = { a: "" };\n${element}  this.#style.a = "";\n}\n`)).toEqual([]);
    const fields =
      '  static readonly observedAttributes: string[] = ["for"];\n' +
      "  static readonly NONE: ReadonlySet<string> = new Set();\n" +
      "  static async from(last = 0): Promise<void> {}\n  static get all(): number {}\n";
    expect(run(`export class FillField {\n${fields}}\n`)).toEqual([]);
    const registry = "const CONNECTED_CHATS = new Set<HTMLElement>();\n";
    expect(run(registry, "src/core/chat_registry.ts")).toEqual([]);
    expect(run(registry, "src/core/mention.ts")).toHaveLength(1);
  });

  it("allows import() only where it is listed, and in a comment", () => {
    const source = 'const load = () => import("./x.js");\n';
    expect(run(source)).toEqual([expect.stringContaining("import() is for a part")]);
    expect(run(source, "src/ui/composer/skills_menu.ts")).toEqual([]);
    expect(run("// import() would do.\n/* import(x) */\n")).toEqual([]);
    expect(run('const a = 1; // not import("./x.js")\nconst b = "import(x)";\n')).toEqual([]);
    expect(run('type X = import("./x.js").Y;\ntype Z = typeof import("./x.js");\n')).toEqual([]);
    expect(run('const y = import("./x.js").then((x) => x.Y);\n')).toHaveLength(1);
  });

  it("finds a backtick or a hole in a CSS comment, and not in the module's own", () => {
    const sheet = (comment: string): string =>
      `/** The \`host\`. */\nexport const DOCK_STYLES = \`\n/* ${comment} */\n:host {}\n\`;\n`;
    const path = "src/ui/placement/dock_styles.ts";
    expect(run(sheet("The host."), path)).toEqual([]);
    expect(run(sheet("The `host`."), path)).toEqual([expect.stringContaining("CSS comment")]);
    // biome-ignore lint/suspicious/noTemplateCurlyInString: the hole is what the check looks for.
    expect(run(sheet("The ${host}."), path)).toEqual([expect.stringContaining("CSS comment")]);
  });

  it("holds directories to two levels, named for a concern, with three modules", () => {
    expect(run("", "src/ui/progress/rows/row.ts")).toEqual([
      expect.stringContaining("two directories deep"),
    ]);
    expect(run("", "src/ui/helpers/row.ts")).toEqual([
      expect.stringContaining("names a kind of thing"),
    ]);
    const two = ["src/ui/rows/a.ts", "src/ui/rows/b.ts", "src/dom/a.ts"];
    expect(thinDirectories(two)).toEqual([expect.stringContaining("src/ui/rows: fewer than")]);
    expect(thinDirectories([...two, "src/ui/rows/c.ts"])).toEqual([]);
  });

  it("keeps tests/ flat", () => {
    expect(run("", "tests/fill_field.test.ts")).toEqual([]);
    expect(run("", "tests/dom/fill_field.test.ts")).toEqual([
      expect.stringContaining("tests/ is flat"),
    ]);
  });

  it("finds an export no other module of src/ uses", () => {
    const files = {
      "src/dom/fill_field.ts": "export function fillField(): void {}\n",
      "src/dom/press.ts": "/** Unlike fillField. */\nexport const press = 1;\n",
      "tests/fill_field.test.ts": "fillField();\n",
    };
    expect(unreadExports(files)).toEqual([expect.stringContaining("no other module uses")]);
    const read = { ...files, "src/index.ts": 'export { fillField } from "./dom/fill_field.js";\n' };
    expect(unreadExports(read)).toEqual([]);
    const accept = 'const accept = "image/*";\nfillField();\n/* The end. */\n';
    expect(unreadExports({ ...files, "src/dom/open.ts": accept })).toEqual([]);
    const url = "const url = `https://x`; fillField();\n";
    expect(unreadExports({ ...files, "src/dom/open.ts": url })).toEqual([]);
    // biome-ignore lint/suspicious/noTemplateCurlyInString: a template in the source it is given.
    const quoted = 'const html = `<a title="${fillField()}">`;\n';
    expect(unreadExports({ ...files, "src/dom/open.ts": quoted })).toEqual([]);
    const held = { "src/dom/fill_field.ts": "export const fillField = (): void => {};\n" };
    expect(unreadExports(held)).toHaveLength(1);
  });
});
