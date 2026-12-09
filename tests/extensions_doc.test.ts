import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? sources(join(dir, entry.name))
      : entry.name.endsWith(".ts")
        ? [join(dir, entry.name)]
        : [],
  );
}

describe("docs/extensions.md", () => {
  const page = readFileSync("docs/extensions.md", "utf8");
  const text = sources("src").map((file) => readFileSync(file, "utf8"));

  it("lists every ag_ui.* name src/ reads or emits", () => {
    const names = new Set(text.flatMap((body) => body.match(/["`]ag_ui\.[a-z_]+["`]/g) ?? []));
    const missing = [...names].map((n) => n.slice(1, -1)).filter((n) => !page.includes(`\`${n}\``));
    expect(names.size).toBeGreaterThan(0);
    expect(missing).toEqual([]);
  });

  it("lists every x-* schema key src/ declares", () => {
    const keys = text.flatMap((body) => [...body.matchAll(/= "(x-[a-z-]+)";/g)].map((m) => m[1]));
    const missing = keys.filter((k) => !page.includes(`\`${k}\``));
    expect(new Set(keys).size).toBe(6);
    expect(missing).toEqual([]);
  });
});
