// The layout rules Biome and TypeScript cannot express, on the files of src/ and tests/.
// Declarations are read by pattern: Biome's formatter puts each at column 0, and TypeScript 7
// has no parser to import.
import { readdirSync, readFileSync } from "node:fs";
import { basename, dirname, join, sep } from "node:path";
import { fileURLToPath } from "node:url";

/** Files with several exported classes or functions, at the count they may not pass. Splitting one takes it off. */
export const SEVERAL_EXPORTS = {
  "src/core/agui_client.ts": 2,
  "src/core/conversation_store.ts": 5,
  "src/core/watch_stall.ts": 2,
  "src/dom/animations.ts": 9,
  "src/dom/dom_driver.ts": 6,
  "src/dom/native_setter.ts": 2,
  "src/mcp_apps/view_csp.ts": 2,
  "src/tools/chat_surface_tools.ts": 2,
  "src/tools/page_map_from.ts": 2,
  "src/ui/charts/chart_block.ts": 2,
  "src/ui/excerpts/quote_selection.ts": 2,
  "src/ui/placement/resize_handle.ts": 2,
  "src/ui/placement/small_viewport.ts": 2,
  "src/ui/progress/child_session_report.ts": 3,
  "src/ui/transcript/attachment_chips.ts": 3,
  "src/ui/transcript/message_actions.ts": 4,
  "src/ui/transcript/suggestion_chips.ts": 2,
};

/** Alias targets: each exports the names of the module it stands in for. */
const STUBS = ["src/core/proto_stub.ts", "src/core/zod_json_schema_stub.ts"];

/** The module-level state that is allowed; `.claude/rules/module-state.md` says why each is. */
const MODULE_STATE = {
  "src/core/chat_registry.ts": ["CONNECTED_CHATS"],
  "src/core/storage_scope.ts": ["CLAIMED_NAMESPACES"],
  "src/ui/transcript/render_markdown.ts": ["memo"],
};

/** The files that load a part of the chat on first use, to keep it out of the main bundle. */
const DEFERRED_IMPORTS = [
  "src/core/ag_ui_chat.ts",
  "src/ui/composer/composer_attachments.ts",
  "src/ui/composer/composer_voice.ts",
  "src/ui/composer/mentions_menu.ts",
  "src/ui/composer/skills_menu.ts",
  "src/ui/progress/deferred_subagents.ts",
];

/** Exports with no reader in src/: the MCP Apps proxy page's script, and two that only tests read. */
const READ_ELSEWHERE = ["runSandboxProxy", "seriesColor", "readBreakpoint"];

/** Directory names that say what shape the exports have, not what the code does. */
const KINDS = ["cards", "common", "helpers", "misc", "shared", "types", "widgets"];

const TEST_DIRECTORIES = [
  "tests",
  "tests/browser",
  "tests/browser/fixtures",
  "tests/conformance",
  "tests/fixtures",
  "tests/helpers",
];

const DECLARED = /^export (?:default )?(?:abstract |async )?(?:class|function\*?) (\w+)/gm;
/** A constant whose value is a function or a class; a call or a sum in brackets is neither. */
const HELD =
  /^export const (\w+)\b[^;]*?=\s*(?:async\s+)?(?:function\b|class\b|\w+\s*=>|(?:<[^;()]*>)?\((?:[^()]|\([^()]*\))*\)(?:\s*:\s*[^=;()]+)?\s*=>)/gm;
const LISTED = /^export (?:type )?\{\s*\w[^}]*\}(?!\s*from\b)/m;

const VARIABLE = /^(?:export )?(?:let|var) (\w+)/gm;
const EMPTY = String.raw`\s*(?:new (?:Map|Set|WeakMap|WeakSet)\b|\[\]|\{\})`;
/** `[^=;]` with `=>` let through, so that a function type in the annotation does not end it. */
const COLLECTION = new RegExp(
  String.raw`^(?:export )?const (\w+)\b(?!: (?:Readonly|readonly ))(?:=>|[^=;])*=${EMPTY}`,
  "gm",
);
const CONSTANT = /^(?:export )?const (\w+)\b/gm;
const FIELD = String.raw`^  (?:(?:public|private|protected|override) )*static `;
const STATIC = new RegExp(String.raw`${FIELD}(?!readonly )(?:accessor )?(#?\w+)[?!]?\s*[:=;]`, "gm");
const STATIC_COLLECTION = new RegExp(
  String.raw`${FIELD}readonly (#?\w+)\b(?!: (?:Readonly|readonly ))(?:=>|[^=;])*=${EMPTY}`,
  "gm",
);

/** `AgUiChat` and `ag_ui_chat` as the same lower-case words. */
function words(name) {
  return name
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/([A-Z])([A-Z][a-z])/g, "$1_$2")
    .toLowerCase()
    .split(/[_-]/);
}

/** The source with its comments gone and its strings empty; what a template works out is kept. */
function codeOf(source) {
  return source.replace(
    /"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\/\*[\s\S]*?\*\/|(?<!:)\/\/.*$/gm,
    (match) => (match.startsWith("/") ? "" : match.includes("${") ? match : '""'),
  );
}

function matched(pattern, source) {
  return [...source.matchAll(pattern)].map((match) => match[1]);
}

/** Whether the module changes what its constant `name` holds, rather than only reading it. */
function isWritten(name, code) {
  const own = String.raw`(?<![.#\w])${name}`;
  const member = String.raw`${own}(?:\.\w+|\[[^\]]*\])`;
  return [
    String.raw`${member}+\s*(?:[-+*/%&|^?]{0,3}=(?![=>])|\+\+|--)`,
    String.raw`(?:\+\+|--|\bdelete )${member}`,
    String.raw`\bObject\.assign\(${own}\b`,
    String.raw`${own}\.(?:push|pop|shift|unshift|splice|sort|reverse|fill|set|add|delete|clear)\(`,
  ].some((pattern) => new RegExp(pattern).test(code));
}

function exportProblems(path, source) {
  const code = codeOf(source);
  const names = [...matched(DECLARED, code), ...matched(HELD, code)];
  const stem = basename(path, ".ts");
  if (dirname(path) !== "src" && LISTED.test(code)) {
    return ["exports in a list: put `export` where each thing is declared"];
  }
  if (stem === "utils" || stem === "constants" || STUBS.includes(path)) {
    return [];
  }
  const allowed = SEVERAL_EXPORTS[path] ?? 1;
  if (names.length > allowed) {
    return [
      `${names.length} exported classes or functions (${names.join(", ")}), and ${allowed} may be: give each its own file, or a helper several files share a place in utils.ts`,
    ];
  }
  if (names.length < (SEVERAL_EXPORTS[path] ?? 0)) {
    return [`now exports ${names.length}: lower its count in SEVERAL_EXPORTS, or remove it at 1`];
  }
  const concept = words(stem).join("");
  const shares = names.some(
    (name) =>
      words(name).some((word) => words(stem).includes(word)) ||
      words(name).join("").includes(concept),
  );
  return names.length !== 1 || shares || stem === "cli"
    ? []
    : [`exports ${names[0]}, which shares no word with the file name: name the file for it`];
}

function stateProblems(path, source) {
  const code = codeOf(source);
  const names = new Set([
    ...matched(VARIABLE, code),
    ...matched(COLLECTION, code),
    ...matched(CONSTANT, code).filter((name) => isWritten(name, code)),
    ...matched(STATIC, code),
    ...matched(STATIC_COLLECTION, code),
  ]);
  return [...names]
    .filter((name) => !MODULE_STATE[path]?.includes(name))
    .map(
      (name) =>
        `${name} is mutable module state, shared by every element on the page: keep it on the instance, or type a constant ReadonlySet or ReadonlyMap (.claude/rules/module-state.md)`,
    );
}

function importProblems(path, source) {
  // A capital after the call is a type taken from the module, which loads nothing.
  return /(?<!typeof )\bimport\((?!""\)\.[A-Z])/.test(codeOf(source)) && !DEFERRED_IMPORTS.includes(path)
    ? ["import() is for a part the main bundle leaves out: import at the top, or add the file here"]
    : [];
}

function stylesheetProblems(path, source) {
  if (!path.endsWith("_styles.ts")) {
    return [];
  }
  const opened = source.search(/^(?:export )?const \w+(?:: string)? =\s*`/m);
  const comments = opened < 0 ? [] : (source.slice(opened).match(/\/\*[\s\S]*?\*\//g) ?? []);
  return comments.some((comment) => /`|\$\{/.test(comment))
    ? ["a CSS comment holds a backtick or a template hole, which ends the string it is in"]
    : [];
}

function placeProblems(path) {
  const directories = dirname(path).split("/");
  const [root, ...groups] = directories;
  if (root === "tests") {
    return TEST_DIRECTORIES.includes(directories.join("/"))
      ? []
      : ["tests/ is flat: name the test for its symbol and put it at the top"];
  }
  const kind = groups.find((group) => KINDS.includes(group));
  return [
    ...(groups.length > 2 ? ["src/ is two directories deep at most"] : []),
    ...(kind ? [`${kind}/ names a kind of thing: name the directory for what the code does`] : []),
  ];
}

/** What is wrong with one file, `path` from the repository root with forward slashes. */
export function problems(path, source) {
  const inSource = path.startsWith("src/");
  return [
    ...placeProblems(path),
    ...(inSource ? exportProblems(path, source) : []),
    ...(inSource ? stateProblems(path, source) : []),
    ...(inSource ? importProblems(path, source) : []),
    ...(inSource ? stylesheetProblems(path, source) : []),
  ].map((problem) => `${path}: ${problem}`);
}

/** Concern directories of src/ with too few modules, given every path; a group of its own is not one. */
export function thinDirectories(paths) {
  const counts = new Map();
  for (const path of paths.filter((path) => /^src\/[^/]+\/[^/]+\//.test(path))) {
    counts.set(dirname(path), (counts.get(dirname(path)) ?? 0) + 1);
  }
  return [...counts]
    .filter(([, count]) => count < 3)
    .map(([directory]) => `${directory}: fewer than three modules: keep them at the group root`);
}

/** Exported classes and functions of `files`, path to source, that no other module of src/ names. */
export function unreadExports(files) {
  const modules = Object.entries(files)
    .filter(([path]) => path.startsWith("src/"))
    .map(([path, source]) => ({ path, code: codeOf(source) }));
  return modules
    .filter(({ path }) => dirname(path) !== "src" && !STUBS.includes(path))
    .flatMap(({ path, code }) =>
      [...matched(DECLARED, code), ...matched(HELD, code)]
        .filter((name) => !READ_ELSEWHERE.includes(name))
        .filter((name) => {
          const named = new RegExp(`\\b${name}\\b`);
          return !modules.some((other) => other.path !== path && named.test(other.code));
        })
        .map((name) => `${path}: no other module uses ${name}: do not export it`),
    );
}

function check() {
  const paths = ["src", "tests"].flatMap((root) =>
    readdirSync(root, { recursive: true })
      .map((name) => join(root, name).split(sep).join("/"))
      .filter((path) => path.endsWith(".ts")),
  );
  const files = Object.fromEntries(paths.map((path) => [path, readFileSync(path, "utf8")]));
  const found = [
    ...Object.entries(files).flatMap(([path, source]) => problems(path, source)),
    ...thinDirectories(paths),
    ...unreadExports(files),
  ];
  if (found.length > 0) {
    console.error(found.join("\n"));
    process.exit(1);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  check();
}
