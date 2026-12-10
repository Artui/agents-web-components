import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

type Manifest = {
  readonly files: string[];
  readonly bin?: Record<string, string>;
  readonly exports: Record<string, unknown>;
};

const MANIFEST = JSON.parse(readFileSync("package.json", "utf8")) as Manifest;
const FILES = MANIFEST.files;

describe("the contract schemas", () => {
  it("are in the published package, so a server can validate against the release it pins", () => {
    const schemas = readdirSync("docs/contract").filter((name) => name.endsWith(".schema.json"));
    expect(schemas.length).toBeGreaterThan(0);
    expect(FILES).toContain("docs/contract/*.schema.json");
  });

  it("ship with the route map and the command that drives a server through them", () => {
    expect(MANIFEST.bin?.["agui-conformance"]).toBe("./dist/agui-conformance.js");
    expect(FILES).toContain("docs/contract/surfaces.json");
    expect(existsSync("docs/contract/surfaces.json")).toBe(true);
    expect(MANIFEST.exports["./conformance"]).toEqual({
      types: "./dist/conformance.d.ts",
      import: "./dist/conformance.js",
    });
  });

  it("are documented as Node files, run through the package that ships them", () => {
    const building = readFileSync("docs/building.md", "utf8");
    for (const file of ["conformance.js", "agui-conformance.js"]) {
      expect(building, file).toContain(`\`${file}\``);
    }
    expect(building).toContain("| Node (tooling, tests and the conformance kit) | 22 |");
    expect(MANIFEST).toMatchObject({ engines: { node: ">=22" } });
    const pages = [
      "README.md",
      ...readdirSync("docs", { recursive: true, encoding: "utf8" })
        .filter((name) => name.endsWith(".md"))
        .map((name) => `docs/${name}`),
    ];
    for (const page of pages) {
      expect(readFileSync(page, "utf8"), page).not.toMatch(/npx agui-conformance/);
    }
  });
});
