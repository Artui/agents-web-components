import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const FILES = (JSON.parse(readFileSync("package.json", "utf8")) as { readonly files: string[] })
  .files;

describe("the contract schemas", () => {
  it("are in the published package, so a server can validate against the release it pins", () => {
    const schemas = readdirSync("docs/contract").filter((name) => name.endsWith(".schema.json"));
    expect(schemas.length).toBeGreaterThan(0);
    expect(FILES).toContain("docs/contract/*.schema.json");
  });
});
