import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/**
 * Measured 10,370,240 bytes unpacked, plus 3% rounded up to the next 1,000. Measured in CI, where
 * it is about 1 KB more than in a checkout nearer the scratch tree: the source maps name
 * `node_modules` by its path from there.
 */
const UNPACKED_CEILING = 10_682_000;

interface Packed {
  unpackedSize: number;
  files: { path: string }[];
}

/** Every string leaf of an `exports` map, the files a consumer can resolve. */
function targets(node: unknown): string[] {
  if (typeof node === "string") return [node];
  return Object.values(node as Record<string, unknown>).flatMap(targets);
}

/** What a build and a pack read; the rest of the tree (and any `dist/`) stays behind. */
const LEFT_BEHIND = new Set([
  ".git",
  ".vitest",
  "coverage",
  "demo",
  "dist",
  "node_modules",
  "site",
  "tests",
]);

/** Of `docs/`, only the contract ships. */
function copied(relative: string): boolean {
  const [top, below] = relative.split("/");
  return (
    !LEFT_BEHIND.has(top as string) && (top !== "docs" || [undefined, "contract"].includes(below))
  );
}

/** Run a command in the scratch tree, failing with everything it printed. */
function run(command: string, args: string[]): string {
  const result = spawnSync(command, args, {
    cwd: scratch,
    encoding: "utf8",
    env: { ...process.env, pnpm_config_verify_deps_before_run: "false" },
  });
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(" ")} failed:\n${result.stdout}\n${result.stderr}`);
  }
  return result.stdout;
}

let scratch: string | undefined;
let packed: Packed;
let manifest: { exports: Record<string, unknown> };

describe("the published tarball", () => {
  beforeAll(() => {
    scratch = mkdtempSync(join(tmpdir(), "awc-pack-"));
    cpSync(ROOT, scratch, {
      recursive: true,
      filter: (source) => copied(source.slice(ROOT.length + 1)),
    });
    symlinkSync(resolve(ROOT, "node_modules"), join(scratch, "node_modules"));
    run("pnpm", ["run", "build"]);
    const out = run("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"]);
    packed = (JSON.parse(out) as Packed[])[0] as Packed;
    manifest = JSON.parse(readFileSync(resolve(scratch, "package.json"), "utf8"));
  }, 300_000);

  afterAll(() => {
    if (scratch !== undefined) rmSync(scratch, { recursive: true, force: true });
  });

  it("carries no vendored-bundle source map, the chunks' included", () => {
    const maps = packed.files
      .map((f) => f.path)
      .filter(
        (p) =>
          p.endsWith(".bundle.js.map") ||
          (p.startsWith("dist/agents-web-components.chunks/") && p.endsWith(".map")),
      );
    expect(maps).toEqual([]);
  });

  it("carries every chunk the vendored entries import", () => {
    const paths = new Set(packed.files.map((f) => f.path));
    const imported = ["agents-web-components.bundle.js", "agents-web-components.root.bundle.js"]
      .map((entry) => readFileSync(resolve(scratch as string, "dist", entry), "utf8"))
      .flatMap((code) => [...code.matchAll(/from\s*"\.\/([^"]+)"/g)].map((m) => `dist/${m[1]}`));
    expect(imported.length).toBeGreaterThan(0);
    expect(imported.filter((p) => !paths.has(p))).toEqual([]);
  });

  it("carries every exports target", () => {
    const paths = new Set(packed.files.map((f) => f.path));
    const missing = targets(manifest.exports)
      .map((t) => t.replace(/^\.\//, ""))
      .filter((t) => !paths.has(t));
    expect(missing).toEqual([]);
  });

  it("carries the route map and the conformance command", () => {
    const paths = packed.files.map((f) => f.path);
    expect(paths).toContain("docs/contract/surfaces.json");
    expect(paths).toContain("dist/agui-conformance.js");
    expect(paths.filter((p) => p.startsWith("docs/") && !p.startsWith("docs/contract/"))).toEqual(
      [],
    );
  });

  it("stays under the unpacked size ceiling", () => {
    expect(packed.unpackedSize).toBeLessThan(UNPACKED_CEILING);
  });
});
