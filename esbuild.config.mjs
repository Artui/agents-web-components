// esbuild bundle config. Run via `node esbuild.config.mjs` (invoked by
// `make build` / `pnpm build`). Produces two ESM builds:
//   - dist/index.js, dist/chat.js and their shared chunks — externals (@ag-ui/*) NOT bundled
//     (npm-consumer build)
//   - dist/agents-web-components.bundle.js  — the chat, ESM, @ag-ui/* INLINED (vendored build),
//     with dist/agents-web-components.root.bundle.js (the package root) beside it and the
//     chunks both import under dist/agents-web-components.chunks/
//   - dist/agents-web-components.a2ui.bundle.js — the A2UI renderer alone, vendored beside it
//   - dist/agents-web-components.mcp-apps.bundle.js — the MCP Apps host alone, likewise
//   - dist/agents-web-components.threads.bundle.js — the thread list alone, likewise
//   - dist/agents-web-components.inbox.bundle.js — the inbox alone, likewise
//   - dist/agents-web-components.routines.bundle.js — the routines editor alone, likewise
//   - dist/agents-web-components.skills.bundle.js — the skill editor alone, likewise
//   - dist/agents-web-components.answer.bundle.js — the answer alone, likewise
//   - dist/agents-web-components.connectors.bundle.js — the connectors panel alone, likewise
//   - dist/agents-web-components.named-agents.bundle.js — the named agents panel alone, likewise
//   - dist/agents-web-components.widget.bundle.js — one saved widget and the list of them, likewise
//   - dist/sandbox-proxy.html — the MCP Apps sandbox proxy page, its script inlined
//   - dist/conformance.js and dist/agui-conformance.js — the conformance kit for Node, its
//     library entry and its command, sharing one chunk under dist/conformance/
//
// The vendored file set is what django-admin-agent ships under its
// static/ directory. Its options are exported so the browser test that loads
// the built bundle (tests/browser/vendored_bundle.browser.test.ts) builds it
// exactly as this file does, rather than from a copy that could drift. Its two
// size plugins are the ones the package exports for a host's own bundler
// (build-plugins/), so a host bundling ./chat builds with the same code.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";
import { build } from "esbuild";
import { protoStub, zodNamespaceImport } from "./build-plugins/esbuild.mjs";
import { stripCssLiterals } from "./scripts/strip_css_literal.mjs";

/**
 * Ship each stylesheet module without its comments or runs of whitespace
 * (scripts/strip_css_literal.mjs). The source keeps its comments, which are
 * the stylesheet's documentation; Vitest runs the source, so
 * tests/browser/css_strip_equivalence.browser.test.ts is what holds the
 * shipped sheet equal to it.
 *
 * @type {import("esbuild").Plugin}
 */
export const stripStylesheetLiterals = {
  name: "strip-stylesheet-literals",
  setup(pluginBuild) {
    pluginBuild.onLoad({ filter: /_styles\.ts$/ }, async (args) => ({
      contents: stripCssLiterals(await readFile(args.path, "utf8")),
      loader: "ts",
    }));
  },
};

/** The module that stands in for zod's JSON Schema code in a vendored file. */
const ZOD_JSON_SCHEMA_STUB = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "src/core/zod_json_schema_stub.ts",
);

/**
 * Resolve zod's JSON Schema code to a stub that throws a named error. From zod
 * 4.2 every schema constructor names it, so no build drops it, and nothing in
 * a vendored file asks a schema for its JSON Schema: zod is there for the
 * protocol packages' validation alone. Only the import in zod's own schema
 * classes is redirected, the one that keeps the code.
 *
 * Not one of the plugins the package exports: a host's own bundle may hold
 * schemas of the host's, whose `toJSONSchema()` this would break.
 *
 * @type {import("esbuild").Plugin}
 */
export const zodJsonSchemaStub = {
  name: "zod-json-schema-stub",
  setup(pluginBuild) {
    pluginBuild.onResolve(
      { filter: /[\\/]core[\\/](?:json-schema-processors|to-json-schema)\.js$/ },
      ({ importer }) =>
        /[\\/]zod[\\/]v4[\\/]classic[\\/]schemas\.js$/.test(importer)
          ? { path: ZOD_JSON_SCHEMA_STUB }
          : undefined,
    );
  },
};

/** @type {import("esbuild").BuildOptions} */
const SHARED = {
  bundle: true,
  format: "esm",
  target: ["es2022", "chrome123", "firefox120", "safari17.5"],
  platform: "browser",
  sourcemap: true,
  loader: { ".css": "css" },
  plugins: [stripStylesheetLiterals],
};

/**
 * The library build: one file per package entry, with the modules they share
 * split into chunks. Splitting is what keeps one module instance per page when
 * a host imports two entries: without it each entry carries its own copy of
 * the shared modules, and their module-level registries with them. Peer deps
 * stay external so npm consumers dedupe `@ag-ui/*` themselves.
 *
 * @type {import("esbuild").BuildOptions}
 */
export const LIBRARY = {
  ...SHARED,
  entryPoints: [
    "src/index.ts",
    "src/chat.ts",
    "src/a2ui.ts",
    "src/mcp_apps.ts",
    "src/threads.ts",
    "src/inbox.ts",
    "src/routines.ts",
    "src/skills.ts",
    "src/answer.ts",
    "src/connectors.ts",
    "src/named_agents.ts",
    "src/widget.ts",
  ],
  outdir: "dist",
  splitting: true,
  external: ["@ag-ui/client", "@ag-ui/core"],
};

/** The folder beside the vendored entries that holds the chunks they import. */
export const VENDORED_CHUNKS = "agents-web-components.chunks";

/**
 * The vendored build: every dependency inlined, suitable for direct
 * `<script type="module">` embedding, as two entries split in one build.
 * `agents-web-components.bundle.js` is the chat alone (`src/bundle.ts`), and
 * `agents-web-components.root.bundle.js` the package root (`src/bundle_root.ts`):
 * `<ag-ui-agents>`, the DOM driver, the tool keys and every other root export.
 * One build, so what both reach sits in one shared chunk and the module-level
 * registries stay single per page, as in `LIBRARY`. The chunks go to their own
 * folder, so they never mix with the library's `dist/chunk-*.js`, and a host
 * vendors the entries with that folder beside them.
 *
 * @type {import("esbuild").BuildOptions}
 */
export const VENDORED_BUNDLE = {
  ...SHARED,
  entryPoints: {
    "agents-web-components.bundle": "src/bundle.ts",
    "agents-web-components.root.bundle": "src/bundle_root.ts",
  },
  outdir: "dist",
  entryNames: "[name]",
  chunkNames: `${VENDORED_CHUNKS}/[name]-[hash]`,
  splitting: true,
  minify: true,
  plugins: [stripStylesheetLiterals, zodNamespaceImport, protoStub, zodJsonSchemaStub],
};

/**
 * The A2UI renderer as a second vendored file, loaded beside the main bundle
 * by a host that draws A2UI surfaces. It reaches the element only through the
 * `chat` it is handed, so it inlines none of it (tests/entries.test.ts).
 *
 * @type {import("esbuild").BuildOptions}
 */
export const A2UI_BUNDLE = {
  ...SHARED,
  entryPoints: ["src/a2ui.ts"],
  outfile: "dist/agents-web-components.a2ui.bundle.js",
  minify: true,
};

/**
 * The MCP Apps host as a third vendored file, loaded beside the main bundle by
 * a host that draws MCP Apps views. Like A2UI it reaches the element only
 * through the `chat` it is handed, so it inlines none of it
 * (tests/entries.test.ts).
 *
 * @type {import("esbuild").BuildOptions}
 */
export const MCP_APPS_BUNDLE = {
  ...SHARED,
  entryPoints: ["src/mcp_apps.ts"],
  outfile: "dist/agents-web-components.mcp-apps.bundle.js",
  minify: true,
};

/**
 * The thread list as a fourth vendored file, loaded beside the main bundle by
 * a host that draws its own bar or rail. It drives the element only through
 * the `chat` it is bound to, so it inlines none of it (tests/entries.test.ts).
 *
 * @type {import("esbuild").BuildOptions}
 */
export const THREADS_BUNDLE = {
  ...SHARED,
  entryPoints: ["src/threads.ts"],
  outfile: "dist/agents-web-components.threads.bundle.js",
  minify: true,
};

/**
 * The inbox as a fifth vendored file, loaded beside the main bundle by a host
 * that draws a needs-you badge or list. It reaches the chat only through the
 * `<ag-ui-agents>` provider, so it inlines none of it (tests/entries.test.ts).
 *
 * @type {import("esbuild").BuildOptions}
 */
export const INBOX_BUNDLE = {
  ...SHARED,
  entryPoints: ["src/inbox.ts"],
  outfile: "dist/agents-web-components.inbox.bundle.js",
  minify: true,
};

/**
 * The routines editor as a sixth vendored file, loaded beside the main bundle
 * by a host that places `<ag-ui-routines>` away from the chat. It reaches the
 * chat and the provider only through their `request()` and the methods it is
 * bound to, so it inlines neither (tests/entries.test.ts).
 *
 * @type {import("esbuild").BuildOptions}
 */
export const ROUTINES_BUNDLE = {
  ...SHARED,
  entryPoints: ["src/routines.ts"],
  outfile: "dist/agents-web-components.routines.bundle.js",
  minify: true,
};

/**
 * The skill editor as a seventh vendored file, the same way as the routines.
 *
 * @type {import("esbuild").BuildOptions}
 */
export const SKILLS_BUNDLE = {
  ...SHARED,
  entryPoints: ["src/skills.ts"],
  outfile: "dist/agents-web-components.skills.bundle.js",
  minify: true,
};

/**
 * The connectors panel as a ninth vendored file, the same way as the routines.
 *
 * @type {import("esbuild").BuildOptions}
 */
export const CONNECTORS_BUNDLE = {
  ...SHARED,
  entryPoints: ["src/connectors.ts"],
  outfile: "dist/agents-web-components.connectors.bundle.js",
  minify: true,
};

/**
 * The named agents panel as a vendored file of its own, the same way as the routines.
 *
 * @type {import("esbuild").BuildOptions}
 */
export const NAMED_AGENTS_BUNDLE = {
  ...SHARED,
  entryPoints: ["src/named_agents.ts"],
  outfile: "dist/agents-web-components.named-agents.bundle.js",
  minify: true,
};

/**
 * The answer as an eighth vendored file, loaded beside the main bundle by a
 * host that offers one-click answers. It reads its run's stream with its own
 * small SSE reader, so it carries none of the protocol packages and none of
 * the chat (tests/entries.test.ts).
 *
 * @type {import("esbuild").BuildOptions}
 */
export const ANSWER_BUNDLE = {
  ...SHARED,
  entryPoints: ["src/answer.ts"],
  outfile: "dist/agents-web-components.answer.bundle.js",
  minify: true,
};

/**
 * The saved widget and the list of them as a tenth vendored file, for a page that draws one with no
 * chat on it. It carries the A2UI renderers, which is most of its weight, and
 * none of the chat or the protocol packages (tests/entries.test.ts).
 *
 * @type {import("esbuild").BuildOptions}
 */
export const WIDGET_BUNDLE = {
  ...SHARED,
  entryPoints: ["src/widget.ts"],
  outfile: "dist/agents-web-components.widget.bundle.js",
  minify: true,
};

/** Where the build writes the sandbox proxy page, as `package.json` exports it. */
export const SANDBOX_PROXY_PAGE = "dist/sandbox-proxy.html";

/**
 * Build the MCP Apps sandbox proxy page into `outfile`: one static HTML file
 * with its script inlined, for a host to serve on another origin as its
 * `sandboxProxyUrl`. The browser tests build it with this same function, so
 * the page they load is the page that ships.
 *
 * @param {string} outfile
 * @param {string} [root] the repository root, where `src/` is
 */
export async function buildSandboxProxyPage(outfile, root = process.cwd()) {
  const absRoot = resolve(root);
  const result = await build({
    ...SHARED,
    format: "iife",
    sourcemap: false,
    minify: true,
    write: false,
    absWorkingDir: absRoot,
    stdin: {
      contents:
        'import { runSandboxProxy } from "./src/mcp_apps/sandbox_proxy_page.ts";\n' +
        "runSandboxProxy(window);\n",
      resolveDir: absRoot,
      loader: "ts",
    },
  });
  const script = result.outputFiles[0].text;
  if (/<\/script/i.test(script)) {
    throw new Error("the sandbox proxy page's script would close its own <script> element");
  }
  const page = [
    "<!doctype html>",
    '<html lang="en">',
    "<head>",
    '<meta charset="utf-8">',
    "<title>MCP App view</title>",
    "<style>html,body{margin:0;height:100%}iframe{display:block;width:100%;height:100%;border:0}</style>",
    "</head>",
    "<body>",
    `<script>${script}</script>`,
    "</body>",
    "</html>",
    "",
  ].join("\n");
  await mkdir(dirname(resolve(absRoot, outfile)), { recursive: true });
  await writeFile(resolve(absRoot, outfile), page);
}

/** The command's entry, a module esbuild is handed rather than a file in `src/`. */
const CONFORMANCE_COMMAND = "agui-conformance:command";

/**
 * The command's entry: `main` over the process's own arguments and streams,
 * its answer the exit code. The hashbang is the entry's first line, which
 * esbuild keeps at the top of the file it writes.
 *
 * @type {import("esbuild").Plugin}
 */
const conformanceCommand = {
  name: "conformance-command",
  setup(pluginBuild) {
    pluginBuild.onResolve({ filter: /^agui-conformance:command$/ }, (args) => ({
      path: args.path,
      namespace: "conformance-command",
    }));
    pluginBuild.onLoad({ filter: /.*/, namespace: "conformance-command" }, () => ({
      contents: [
        "#!/usr/bin/env node",
        'import { main } from "./src/conformance/cli.ts";',
        "process.exitCode = await main(process.argv.slice(2), {",
        "  stdout: (text) => process.stdout.write(text),",
        "  stderr: (text) => process.stderr.write(text),",
        "});",
        "",
      ].join("\n"),
      resolveDir: pluginBuild.initialOptions.absWorkingDir ?? process.cwd(),
      loader: "ts",
    }));
  },
};

/**
 * The conformance kit, for Node rather than a browser: the `./conformance`
 * entry and the `agui-conformance` command, split so the one chunk they share
 * carries a single copy of ajv and rxjs. Both are inlined, being development
 * dependencies a host does not install; `@ag-ui/*` stays external, as in the
 * library. The neutral platform with the es2015 condition takes rxjs's ES
 * modules rather than the CommonJS its node condition names, so it shakes.
 * The route map and schemas are read from `docs/contract/` when the kit runs,
 * never inlined. Not a vendored file, so not in the budget below.
 *
 * @type {import("esbuild").BuildOptions}
 */
export const CONFORMANCE = {
  bundle: true,
  format: "esm",
  platform: "neutral",
  conditions: ["es2015"],
  mainFields: ["module", "main"],
  target: "node22",
  external: ["@ag-ui/client", "@ag-ui/core", "node:*"],
  entryPoints: { conformance: "src/conformance.ts", "agui-conformance": CONFORMANCE_COMMAND },
  outdir: "dist",
  chunkNames: "conformance/[name]-[hash]",
  splitting: true,
  minify: true,
  sourcemap: false,
  plugins: [conformanceCommand],
};

/**
 * Every vendored file, in the order the build writes them. The budget test
 * builds each one from these options, and the build refuses any that carries a
 * forbidden input.
 *
 * @type {import("esbuild").BuildOptions[]}
 */
export const VENDORED_BUNDLES = [
  VENDORED_BUNDLE,
  A2UI_BUNDLE,
  MCP_APPS_BUNDLE,
  THREADS_BUNDLE,
  INBOX_BUNDLE,
  ROUTINES_BUNDLE,
  SKILLS_BUNDLE,
  ANSWER_BUNDLE,
  CONNECTORS_BUNDLE,
  NAMED_AGENTS_BUNDLE,
  WIDGET_BUNDLE,
];

/** The budget row every chunk loaded by `import()` alone is held to, one chunk at a time. */
export const LAZY_CHUNK = `dist/${VENDORED_CHUNKS}/ (each chunk loaded by import())`;

/**
 * The size budget: for each vendored entry, the most bytes its static closure
 * may weigh (the entry and every chunk it reaches by a static import, which a
 * page fetches before the entry runs), minified as esbuild writes it and with
 * each file gzipped at level 9 on its own, as a server sends it. A chunk no
 * entry reaches statically loads on first use and is held to the `LAZY_CHUNK`
 * row instead, so it cannot grow unseen. Each ceiling is the size the file
 * landed at in a release plus 3%, rounded up to the next 1,000 bytes, so a
 * feature fits and a regression the size of a dependency does not. The main
 * row was lowered by what moving the root to its own file took out of it, and
 * again by the features the chat loads on first use (the skill editor,
 * routines, connectors and named agents panels, the upload tray, the mic, the sub-agent
 * progress, the chart renderer, the skills menu, the mentions menu); the lazy row is the
 * largest of those chunks, the connectors panel, plus 3%.
 * Raising one is a one-line diff a reviewer sees (tests/bundle_budget.test.ts).
 *
 * @type {Record<string, { minified: number, gzip: number }>}
 */
export const BUNDLE_BUDGET = {
  "dist/agents-web-components.bundle.js": { minified: 885_000, gzip: 252_000 },
  "dist/agents-web-components.root.bundle.js": { minified: 505_000, gzip: 159_000 },
  [LAZY_CHUNK]: { minified: 39_000, gzip: 12_000 },
  "dist/agents-web-components.a2ui.bundle.js": { minified: 204_000, gzip: 70_000 },
  "dist/agents-web-components.mcp-apps.bundle.js": { minified: 29_000, gzip: 11_000 },
  "dist/agents-web-components.threads.bundle.js": { minified: 100_000, gzip: 33_000 },
  "dist/agents-web-components.inbox.bundle.js": { minified: 25_000, gzip: 9_000 },
  "dist/agents-web-components.routines.bundle.js": { minified: 58_000, gzip: 19_000 },
  "dist/agents-web-components.skills.bundle.js": { minified: 51_000, gzip: 16_000 },
  "dist/agents-web-components.answer.bundle.js": { minified: 136_000, gzip: 47_000 },
  "dist/agents-web-components.connectors.bundle.js": { minified: 72_000, gzip: 21_000 },
  "dist/agents-web-components.named-agents.bundle.js": { minified: 64_000, gzip: 20_000 },
  "dist/agents-web-components.widget.bundle.js": { minified: 277_000, gzip: 92_000 },
};

/**
 * Whether an output of a vendored build is code a host serves: an entry
 * (`*.bundle.js`) or one of the chunks beside it, never a source map or a
 * library file such as `dist/chunk-*.js`.
 *
 * @param {string} path
 * @returns {boolean}
 */
export function isVendoredOutput(path) {
  return (
    path.endsWith(".bundle.js") ||
    (path.split("/").includes(VENDORED_CHUNKS) && path.endsWith(".js"))
  );
}

/**
 * The outputs a page fetches before `entry` runs: the entry and every chunk it
 * reaches by a static import, transitively. A chunk reached only by `import()`
 * is not in it.
 *
 * @param {import("esbuild").Metafile} metafile
 * @param {string} entry
 * @returns {string[]}
 */
export function staticClosure(metafile, entry) {
  const reached = new Set();
  const walk = (path) => {
    if (reached.has(path)) return;
    reached.add(path);
    for (const edge of metafile.outputs[path]?.imports ?? []) {
      if (edge.kind === "import-statement") walk(edge.path);
    }
  };
  walk(entry);
  return [...reached];
}

/**
 * Each budget row a vendored build answers, with what it weighs: one per
 * entry, its static closure, and one per chunk no entry reaches statically,
 * under `LAZY_CHUNK`. `contentsOf` returns an output's bytes by its metafile
 * path.
 *
 * @param {import("esbuild").Metafile} metafile
 * @param {(path: string) => Uint8Array} contentsOf
 * @returns {{ row: string, files: string[], size: { minified: number, gzip: number } }[]}
 */
export function vendoredWeights(metafile, contentsOf) {
  const outputs = Object.keys(metafile.outputs).filter(isVendoredOutput);
  // Not the metafile's entryPoint, which esbuild sets on an import() target's chunk too.
  const entries = outputs.filter((path) => path.endsWith(".bundle.js"));
  const closures = entries.map((entry) => ({ row: entry, files: staticClosure(metafile, entry) }));
  const eager = new Set(closures.flatMap(({ files }) => files));
  const lazy = outputs.filter((path) => !eager.has(path));
  return [...closures, ...lazy.map((path) => ({ row: LAZY_CHUNK, files: [path] }))].map(
    ({ row, files }) => ({
      row,
      files,
      size: {
        minified: files.reduce((sum, path) => sum + contentsOf(path).length, 0),
        gzip: files.reduce((sum, path) => sum + gzipSync(contentsOf(path), { level: 9 }).length, 0),
      },
    }),
  );
}

/**
 * Modules no vendored file may carry a byte of, each with the reason a
 * reader of the build error sees.
 *
 * - zod's locales other than English: `zodNamespaceImport` installs `en`
 *   alone, and the rest come back only if that rewrite stops matching.
 * - zod's JSON Schema code: from zod 4.2 every schema constructor names it.
 *   `zodJsonSchemaStub` stands in for it, and about 18 KB of it comes back if
 *   a zod release moves the import that plugin redirects.
 *
 * @type {{ pattern: RegExp, reason: string }[]}
 */
export const FORBIDDEN_INPUTS = [
  {
    pattern: /[\\/]zod[\\/](?:.*[\\/])?locales[\\/](?!en\.[cm]?js$)[^\\/]+$/,
    reason: "a zod locale other than en",
  },
  {
    pattern: /[\\/]zod[\\/].*json-schema/,
    reason: "zod's JSON Schema code, which zod_json_schema_stub.ts replaces",
  },
  {
    pattern: /[\\/]@ag-ui[\\/]proto[\\/]/,
    reason: "the protobuf codec, which proto_stub.ts replaces",
  },
  {
    pattern: /[\\/]@bufbuild[\\/]protobuf[\\/]/,
    reason: "the protobuf runtime, behind @ag-ui/proto",
  },
];

/**
 * The forbidden modules that contribute bytes to a vendored file in this
 * metafile, each as `path (reason)`, read from every vendored output, chunks
 * included. Library outputs and source maps are not read: the library leaves
 * its dependencies to the host's bundler.
 *
 * @param {import("esbuild").Metafile} metafile
 * @returns {string[]}
 */
export function forbiddenInputs(metafile) {
  return Object.entries(metafile.outputs)
    .filter(([path]) => isVendoredOutput(path))
    .flatMap(([, output]) => Object.entries(output.inputs))
    .filter(([, input]) => input.bytesInOutput > 0)
    .flatMap(([path]) =>
      FORBIDDEN_INPUTS.filter(({ pattern }) => pattern.test(path)).map(
        ({ reason }) => `${path} (${reason})`,
      ),
    );
}

/**
 * The ways one vendored file breaks its budget: a missing row, or a size over
 * its ceiling. Empty when it fits.
 *
 * @param {string} outfile
 * @param {{ minified: number, gzip: number }} size
 * @param {Record<string, { minified: number, gzip: number }>} [budget]
 * @returns {string[]}
 */
export function overBudget(outfile, size, budget = BUNDLE_BUDGET) {
  const ceiling = budget[outfile];
  if (ceiling === undefined) {
    return [`${outfile} has no row in BUNDLE_BUDGET`];
  }
  return ["minified", "gzip"]
    .filter((kind) => size[kind] > ceiling[kind])
    .map(
      (kind) => `${outfile} is ${size[kind]} bytes ${kind}, over its ceiling of ${ceiling[kind]}`,
    );
}

// Build only when run as a script, so the tests can import the options.
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [, vendored] = await Promise.all([
    Promise.all([build(LIBRARY), buildSandboxProxyPage(SANDBOX_PROXY_PAGE), build(CONFORMANCE)]),
    Promise.all(VENDORED_BUNDLES.map((options) => build({ ...options, metafile: true }))),
  ]);
  const forbidden = vendored.flatMap((built) => forbiddenInputs(built.metafile));
  if (forbidden.length > 0) {
    throw new Error(`a vendored bundle carries a forbidden input: ${forbidden.join(", ")}`);
  }
}
