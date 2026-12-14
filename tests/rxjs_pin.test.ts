import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function manifest(...path: string[]) {
  return JSON.parse(readFileSync(join(ROOT, ...path, "package.json"), "utf8"));
}

it("pins rxjs to the version the AG-UI client pins, so the tree holds one copy", () => {
  const client = manifest("node_modules", "@ag-ui", "client");
  expect(manifest().devDependencies.rxjs).toBe(client.dependencies.rxjs);
});
