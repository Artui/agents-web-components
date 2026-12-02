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
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

/** @type {import("esbuild").BuildOptions} */
const SHARED = {
  bundle: true,
  format: "esm",
  target: ["es2022", "chrome123", "firefox120", "safari17.5"],
  platform: "browser",
  sourcemap: true,
  loader: { ".css": "css" },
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
  plugins: [zodNamespaceImport],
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
  plugins: [zodNamespaceImport],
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
 * zod's JSON Schema modules that contribute code to a vendored bundle.
 *
 * zod is a peer of the protocol packages this package does not declare, and
 * from zod 4.2.0 every schema constructor calls into its JSON Schema code, so
 * a bundle built against zod 4.2 or later carries about 42 KB more. The
 * published bundle is built from the lock's zod 3, where none of it is
 * reachable; the build below refuses one that carries any, so a lock refresh
 * cannot grow it unnoticed. The scheduled unpinned resolve runs the tests,
 * not this build, and still takes the newest zod 4.
 *
 * @param {import("esbuild").Metafile} metafile
 * @returns {string[]}
 */
export function zodJsonSchemaInputs(metafile) {
  return Object.entries(metafile.outputs)
    .filter(([path]) => path.endsWith(".bundle.js"))
    .flatMap(([, output]) => Object.entries(output.inputs))
    .filter(([path, input]) => input.bytesInOutput > 0 && /[\\/]zod[\\/].*json-schema/.test(path))
    .map(([path]) => path);
}

// The bundles that inline zod, each built with a metafile and refused when it carries zod's JSON Schema code.
export const ZOD_GUARDED_BUNDLES = [VENDORED_BUNDLE, ANSWER_BUNDLE];

// Build only when run as a script, so the test above can import the options.
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [, guarded] = await Promise.all([
    Promise.all([
      build(LIBRARY),
      build(A2UI_BUNDLE),
      build(MCP_APPS_BUNDLE),
      build(THREADS_BUNDLE),
      build(INBOX_BUNDLE),
      build(ROUTINES_BUNDLE),
      build(SKILLS_BUNDLE),
      build(CONNECTORS_BUNDLE),
      buildSandboxProxyPage(SANDBOX_PROXY_PAGE),
    ]),
    Promise.all(ZOD_GUARDED_BUNDLES.map((options) => build({ ...options, metafile: true }))),
  ]);
  guarded.forEach((built, index) => {
    const jsonSchema = zodJsonSchemaInputs(built.metafile);
    if (jsonSchema.length > 0) {
      throw new Error(
        `the bundle ${ZOD_GUARDED_BUNDLES[index]?.outfile} carries zod's JSON Schema code (${jsonSchema.join(", ")}): ` +
          "it was built against zod 4.2 or later, and the published bundle is built from zod 3",
      );
    }
  });
}
