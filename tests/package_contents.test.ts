import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Measured 9,446,041 bytes unpacked, plus 3% rounded up; the acceptance cap is 10 MB. */
const UNPACKED_CEILING = 9_750_000;

interface Packed {
  unpackedSize: number;
  files: { path: string }[];
}

/** Every string leaf of an `exports` map, the files a consumer can resolve. */
function targets(node: unknown): string[] {
  if (typeof node === "string") return [node];
  return Object.values(node as Record<string, unknown>).flatMap(targets);
}

let packed: Packed;
let manifest: { exports: Record<string, unknown> };

describe("the published tarball", () => {
  beforeAll(() => {
    execFileSync("pnpm", ["run", "build"], { cwd: ROOT, stdio: "ignore" });
    const out = execFileSync("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], {
      cwd: ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    packed = (JSON.parse(out) as Packed[])[0] as Packed;
    manifest = JSON.parse(readFileSync(resolve(ROOT, "package.json"), "utf8"));
  }, 300_000);

  it("carries no vendored-bundle source map", () => {
    const maps = packed.files.map((f) => f.path).filter((p) => p.endsWith(".bundle.js.map"));
    expect(maps).toEqual([]);
  });

  it("carries every exports target", () => {
    const paths = new Set(packed.files.map((f) => f.path));
    const missing = targets(manifest.exports)
      .map((t) => t.replace(/^\.\//, ""))
      .filter((t) => !paths.has(t));
    expect(missing).toEqual([]);
  });

  it("stays under the unpacked size ceiling", () => {
    expect(packed.unpackedSize).toBeLessThan(UNPACKED_CEILING);
  });
});
