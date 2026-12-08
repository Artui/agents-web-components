// esbuild bundle config. Run via `node esbuild.config.mjs` (invoked by
// `make build` / `pnpm build`). Produces two ESM builds:
//   - dist/index.js, dist/chat.js and their shared chunks — externals (@ag-ui/*) NOT bundled
//     (npm-consumer build)
//   - dist/agents-web-components.bundle.js  — ESM, @ag-ui/* INLINED (vendored-bundle build)
//   - dist/agents-web-components.a2ui.bundle.js — the A2UI renderer alone, vendored beside it
//   - dist/agents-web-components.mcp-apps.bundle.js — the MCP Apps host alone, likewise
//   - dist/agents-web-components.threads.bundle.js — the thread list alone, likewise
//   - dist/agents-web-components.inbox.bundle.js — the inbox alone, likewise
//   - dist/agents-web-components.routines.bundle.js — the routines editor alone, likewise
//   - dist/agents-web-components.skills.bundle.js — the skill editor alone, likewise
//   - dist/agents-web-components.answer.bundle.js — the answer alone, likewise
//   - dist/agents-web-components.connectors.bundle.js — the connectors panel alone, likewise
//   - dist/sandbox-proxy.html — the MCP Apps sandbox proxy page, its script inlined
//
// The vendored bundle is what django-admin-agent ships under its
// static/ directory. Its options are exported so the browser test that loads
// the built bundle (tests/browser/vendored_bundle.browser.test.ts) builds it
// exactly as this file does, rather than from a copy that could drift.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";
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
 * The one spelling both `@ag-ui/core` and `@ag-ui/client` 1.0 use to reach
 * zod: `import { z } from "zod/v4"`, minified or not, aliased or not.
 */
const ZOD_NAMED_IMPORT = /import\s*\{\s*z(?:\s+as\s+([\w$]+))?\s*\}\s*from\s*"zod\/v4";?/;

/**
 * Resolve zod's namespace at build time, so the vendored bundle carries only
 * the parts of zod the protocol packages call.
 *
 * `import { z } from "zod/v4"` binds a namespace object that zod re-exports as
 * a *value*, and esbuild cannot see which members of a value are read, so it
 * keeps all of them: every locale zod ships (144 KB minified, for a chat whose
 * only use of them is English) and the JSON Schema generator, which neither
 * package calls. Spelled `import * as z`, the same property reads resolve
 * statically and the rest drops -- 191 KB of the 254 KB that adopting 1.0
 * added. Neither package reads `z` other than through a property, so the two
 * spellings bind the same functions.
 *
 * They differ in one respect, which is why the English locale is installed
 * explicitly. zod sets its messages with a top-level `config(en())` in a
 * module none of whose exports is read once the namespace resolves, and zod's
 * `sideEffects: false` lets esbuild drop that module whole. Without the call
 * every issue reads "Invalid input", and a rejected event's issues are the
 * error text the chat shows when a run fails on one.
 *
 * The named import is blanked to spaces of the same length and the
 * replacement appended, rather than spliced in place: `@ag-ui/client` is one
 * minified line, and a longer import at its head would shift every column its
 * source map points at. An ES import is hoisted wherever it is written.
 *
 * A file this does not recognise is loaded untouched, which costs size and
 * never correctness; the browser test fails if the locales come back.
 *
 * @type {import("esbuild").Plugin}
 */
export const zodNamespaceImport = {
  name: "zod-namespace-import",
  setup(pluginBuild) {
    pluginBuild.onLoad(
      { filter: /[\\/]@ag-ui[\\/][^\\/]+[\\/]dist[\\/][^\\/]+\.mjs$/ },
      async (args) => {
        const source = await readFile(args.path, "utf8");
        const match = ZOD_NAMED_IMPORT.exec(source);
        if (match === null) {
          return undefined;
        }
        const binding = match[1] ?? "z";
        const blanked =
          source.slice(0, match.index) +
          " ".repeat(match[0].length) +
          source.slice(match.index + match[0].length);
        const appended = [
          `import * as ${binding} from "zod/v4";`,
          `import __agUiZodEnglish from "zod/v4/locales/en.js";`,
          `${binding}.config(__agUiZodEnglish());`,
        ].join("\n");
        return {
          contents: `${blanked}\n${appended}\n`,
          loader: "js",
          resolveDir: dirname(args.path),
        };
      },
    );
  },
};

/**
 * Resolve `@ag-ui/proto` to a stub that throws a named error, so the vendored
 * bundles leave out protobuf and its runtime. `@ag-ui/client` reaches it only
 * for a response typed `application/vnd.ag-ui.event+proto`, which the chat
 * never asks for: it reads AG-UI over SSE. Not applied to the library build,
 * where a host's own bundler resolves the package.
 *
 * @type {import("esbuild").Plugin}
 */
export const protoStub = {
  name: "proto-stub",
  setup(pluginBuild) {
    pluginBuild.onResolve({ filter: /^@ag-ui\/proto$/ }, () => ({
      path: resolve(dirname(fileURLToPath(import.meta.url)), "src/core/proto_stub.ts"),
    }));
  },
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
  ],
  outdir: "dist",
  splitting: true,
  external: ["@ag-ui/client", "@ag-ui/core"],
};

/**
 * The vendored bundle: every entry's exports and every dependency inlined into
 * one file, suitable for direct `<script type="module">` embedding.
 *
 * @type {import("esbuild").BuildOptions}
 */
export const VENDORED_BUNDLE = {
  ...SHARED,
  entryPoints: ["src/bundle.ts"],
  outfile: "dist/agents-web-components.bundle.js",
  minify: true,
  plugins: [stripStylesheetLiterals, zodNamespaceImport, protoStub],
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
 * The answer as an eighth vendored file, loaded beside the main bundle by a
 * host that offers one-click answers. It talks to an answers mount itself, so
 * it inlines the protocol packages to read the run's stream, and none of the
 * chat (tests/entries.test.ts).
 *
 * @type {import("esbuild").BuildOptions}
 */
export const ANSWER_BUNDLE = {
  ...SHARED,
  entryPoints: ["src/answer.ts"],
  outfile: "dist/agents-web-components.answer.bundle.js",
  minify: true,
  plugins: [stripStylesheetLiterals, zodNamespaceImport, protoStub],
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
];

/**
 * The size budget: for each vendored file, the most bytes it may weigh
 * minified as esbuild writes it, and gzipped at level 9. Each ceiling is the
 * size the file landed at in a release plus 3%, rounded up to the next
 * 1,000 bytes, so a feature fits and a regression the size of a dependency
 * does not. Raising one is a one-line diff a reviewer sees
 * (tests/bundle_budget.test.ts).
 *
 * @type {Record<string, { minified: number, gzip: number }>}
 */
export const BUNDLE_BUDGET = {
  "dist/agents-web-components.bundle.js": { minified: 981_000, gzip: 265_000 },
  "dist/agents-web-components.a2ui.bundle.js": { minified: 157_000, gzip: 52_000 },
  "dist/agents-web-components.mcp-apps.bundle.js": { minified: 20_000, gzip: 8_000 },
  "dist/agents-web-components.threads.bundle.js": { minified: 11_000, gzip: 4_000 },
  "dist/agents-web-components.inbox.bundle.js": { minified: 17_000, gzip: 6_000 },
  "dist/agents-web-components.routines.bundle.js": { minified: 41_000, gzip: 13_000 },
  "dist/agents-web-components.skills.bundle.js": { minified: 32_000, gzip: 10_000 },
  "dist/agents-web-components.answer.bundle.js": { minified: 327_000, gzip: 84_000 },
  "dist/agents-web-components.connectors.bundle.js": { minified: 54_000, gzip: 16_000 },
};

/**
 * Modules no vendored file may carry a byte of, each with the reason a
 * reader of the build error sees.
 *
 * - zod's locales other than English: `zodNamespaceImport` installs `en`
 *   alone, and the rest come back only if that rewrite stops matching.
 * - zod's JSON Schema code: zod is a peer of the protocol packages this
 *   package does not declare, and from zod 4.2.0 every schema constructor
 *   calls into it, about 42 KB more. The published bundles are built from the
 *   lock's zod 3, where none of it is reachable, so a lock refresh cannot grow
 *   them unnoticed. The scheduled unpinned resolve runs the tests, not this
 *   build, and still takes the newest zod 4.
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
    reason: "zod's JSON Schema code, from a build against zod 4.2 or later",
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
 * metafile, each as `path (reason)`. Library outputs and source maps are not
 * read: the library leaves its dependencies to the host's bundler.
 *
 * @param {import("esbuild").Metafile} metafile
 * @returns {string[]}
 */
export function forbiddenInputs(metafile) {
  return Object.entries(metafile.outputs)
    .filter(([path]) => path.endsWith(".bundle.js"))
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
    Promise.all([build(LIBRARY), buildSandboxProxyPage(SANDBOX_PROXY_PAGE)]),
    Promise.all(VENDORED_BUNDLES.map((options) => build({ ...options, metafile: true }))),
  ]);
  const forbidden = vendored.flatMap((built) => forbiddenInputs(built.metafile));
  if (forbidden.length > 0) {
    throw new Error(`a vendored bundle carries a forbidden input: ${forbidden.join(", ")}`);
  }
}
