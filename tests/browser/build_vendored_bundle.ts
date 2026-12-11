import { readFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import type { TestProject } from "vitest/node";
import { staticClosure, VENDORED_BUNDLE } from "../../esbuild.config.mjs";

declare module "vitest" {
  interface ProvidedContext {
    /** Where the vendored build was written, as a path from the repository root. */
    vendoredDir: string;
    /** The code the main file loads before it runs (it and its static chunks), joined. */
    vendoredBundle: string;
    /** Every module that contributes at least one byte to that code. */
    vendoredBundleInputs: string[];
    /** The version of every zod package the bundle draws on, one entry per copy. */
    vendoredZodVersions: string[];
  }
}

/** The repository root, which `VENDORED_BUNDLE`'s relative paths are written against. */
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

/** Gitignored, and apart from `dist/`, so a test run never leaves a build a release could pick up. */
const OUT = ".vitest/vendored";

/**
 * Build the vendored file set for `vendored_bundle.browser.test.ts` and
 * `css_strip_equivalence.browser.test.ts`.
 *
 * A global setup because the build runs in Node and the tests run in the
 * browser. The entries import their chunks by relative path, which a `blob:`
 * URL cannot resolve, so the set is written apart from `dist/` and the tests
 * import it through Vite from there, as a page loads it from a host's static
 * folder. That no output leaves an import for the page to resolve by name is
 * asserted in Node (tests/entries.test.ts). The options are the ones
 * `esbuild.config.mjs` builds with, not a copy, plus where the output goes
 * and no source maps, so the built files add nothing to the coverage of
 * `src/`. What the main file loads also crosses by `provide`, for the tests
 * that read its text or its inputs.
 */
export default async function setup(project: TestProject): Promise<void> {
  await rm(resolve(ROOT, OUT), { recursive: true, force: true });
  const result = await build({
    ...VENDORED_BUNDLE,
    outdir: OUT,
    sourcemap: false,
    absWorkingDir: ROOT,
    metafile: true,
  });
  const main = staticClosure(result.metafile, `${OUT}/agents-web-components.bundle.js`);
  if (main.length < 2) {
    throw new Error(`the vendored build wrote no chat entry with its chunks under ${OUT}`);
  }
  project.provide("vendoredDir", OUT);
  project.provide(
    "vendoredBundle",
    main.map((path) => readFileSync(resolve(ROOT, path), "utf8")).join("\n"),
  );
  const inputs = main.flatMap((path) =>
    Object.entries(result.metafile.outputs[path]?.inputs ?? {})
      .filter(([, input]) => input.bytesInOutput > 0)
      .map(([input]) => input),
  );
  project.provide("vendoredBundleInputs", inputs);
  project.provide("vendoredZodVersions", zodVersions(inputs));
}

/**
 * Read each bundled zod's version from the `package.json` beside its modules.
 *
 * The version is the one the bundle was built from, which is not necessarily
 * one the repository root can resolve: zod reaches the build only as a peer of
 * the protocol packages.
 */
function zodVersions(inputs: readonly string[]): string[] {
  const roots = new Set<string>();
  for (const path of inputs) {
    const match = /^(.*[\\/]zod)[\\/]/.exec(path);
    if (match?.[1] !== undefined) {
      roots.add(match[1]);
    }
  }
  return [...roots].map(
    (root) =>
      (JSON.parse(readFileSync(resolve(ROOT, root, "package.json"), "utf8")) as { version: string })
        .version,
  );
}
