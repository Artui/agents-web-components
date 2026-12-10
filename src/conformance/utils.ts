import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** The nearest `docs/contract/` holding the route map, walking up from `from` (a file URL or path). */
export function contractDir(from: string = import.meta.url): string {
  let dir = dirname(from.startsWith("file:") ? fileURLToPath(from) : from);
  for (;;) {
    const candidate = join(dir, "docs", "contract");
    if (existsSync(join(candidate, "surfaces.json"))) {
      return candidate;
    }
    const parent = dirname(dir);
    if (parent === dir) {
      throw new Error(`no docs/contract/surfaces.json above ${from}`);
    }
    dir = parent;
  }
}

/** A JSON file under the contract directory, parsed. */
export function readContract(name: string, dir: string = contractDir()): unknown {
  return JSON.parse(readFileSync(join(dir, name), "utf8"));
}

/** Every `*.schema.json` under the contract directory, by file name. */
export function readSchemas(dir: string = contractDir()): ReadonlyMap<string, object> {
  const names = readdirSync(dir).filter((name) => name.endsWith(".schema.json"));
  return new Map(names.sort().map((name) => [name, readContract(name, dir) as object]));
}
