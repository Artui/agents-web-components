// Builds the demo as static files for a host with no server, which is how it is
// published beside the docs: `node scripts/build-pages-demo.mjs [outdir] [base]`, after
// `pnpm build`. The pages are demo/'s own, with three changes: root paths gain the base,
// each scenario gets a file of its own, and a page's scripts wait for the service worker
// that runs demo/mock-server.mjs in the browser (demo/pages/).
import { copyFile, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { SCENARIOS } from "../demo/app/scenarios.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = process.argv[2] ?? join(ROOT, "build", "pages-demo");
const BASE = (process.argv[3] ?? "/agents-web-components/demo/").replace(/\/$/, "");
const PAGES = ["app", "page", "threads", "agents", "editors", "answer"];

// A quoted path from the root, `"/agent/"` or `"/bundle.js"`. A slash command, `"/ping"`,
// has neither a second slash nor a dot, and stays as it is.
const rebase = (text) => text.replace(/(["'`])\/(?=[a-z][\w-]*(?:\.[\w-]+)*[/.])/g, `$1${BASE}/`);

function page(html) {
  const held = rebase(html)
    .replaceAll('href="/"', `href="${BASE}/"`)
    .replace(
      /<script type="module" src="([^"]+)"><\/script>/g,
      `<script type="module">import "${BASE}/worker-ready.js"; await import("$1");</script>`,
    );
  if (!held.includes("worker-ready.js")) throw new Error("a page with no module script to hold");
  return held;
}

const put = async (path, content) => {
  await mkdir(dirname(join(OUT, path)), { recursive: true });
  await writeFile(join(OUT, path), content);
};

await rm(OUT, { recursive: true, force: true });
for (const dir of PAGES) {
  for (const name of await readdir(join(ROOT, "demo", dir))) {
    const text = await readFile(join(ROOT, "demo", dir, name), "utf8");
    await put(`${dir}/${name}`, name.endsWith(".html") ? page(text) : rebase(text));
  }
}
const index = await readFile(join(OUT, "app", "index.html"), "utf8");
await rm(join(OUT, "app", "index.html"));
await put("index.html", index);
for (const { slug } of SCENARIOS) await put(`scenarios/${slug}/index.html`, index);
await put(
  "viewport-readout.js",
  rebase(await readFile(join(ROOT, "demo", "viewport-readout.js"), "utf8")),
);
await copyFile(join(ROOT, "demo", "pages", "worker-ready.js"), join(OUT, "worker-ready.js"));

// The vendored bundles under the short names the mock server gives them, and their chunks.
const PREFIX = "agents-web-components.";
for (const name of await readdir(join(ROOT, "dist"))) {
  if (name.startsWith(PREFIX) && name.endsWith("bundle.js")) {
    await copyFile(join(ROOT, "dist", name), join(OUT, name.slice(PREFIX.length)));
  }
}
const chunks = `${PREFIX}chunks`;
await mkdir(join(OUT, chunks));
for (const name of await readdir(join(ROOT, "dist", chunks))) {
  if (name.endsWith(".js")) {
    await copyFile(join(ROOT, "dist", chunks, name), join(OUT, chunks, name));
  }
}

// Every published path, with a directory's index under the directory's own path too.
const files = (await readdir(OUT, { recursive: true, withFileTypes: true }))
  .filter((entry) => entry.isFile())
  .map((entry) => `/${relative(OUT, join(entry.parentPath, entry.name)).split(sep).join("/")}`)
  .flatMap((path) =>
    path.endsWith("/index.html") ? [path, path.slice(0, -"index.html".length)] : [path],
  );

const shims = join(ROOT, "demo", "pages", "node-shims.mjs");
await build({
  entryPoints: [join(ROOT, "demo", "mock-server.mjs")],
  outfile: join(OUT, "worker.js"),
  bundle: true,
  format: "iife",
  target: ["es2022"],
  inject: [shims],
  define: { "import.meta.url": '""' },
  plugins: [
    {
      name: "node-shims",
      setup(pluginBuild) {
        pluginBuild.onResolve({ filter: /^node:/ }, () => ({ path: shims }));
        pluginBuild.onResolve({ filter: /^demo:published$/ }, ({ path }) => ({
          path,
          namespace: "demo",
        }));
        pluginBuild.onLoad({ filter: /.*/, namespace: "demo" }, () => ({
          contents: `export const BASE = ${JSON.stringify(BASE)};\nexport const FILES = ${JSON.stringify(files)};`,
        }));
      },
    },
  ],
});
console.log(`demo for ${BASE}/ in ${relative(process.cwd(), OUT) || "."}: ${files.length} paths`);
