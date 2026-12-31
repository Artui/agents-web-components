import { describe, expect, it } from "vitest";

/** Every default string set the package ships, however it is nested. */
const MODULES = import.meta.glob("../src/**/*strings*.ts", { eager: true });

function sentences(value: unknown, path: string): readonly (readonly [string, string])[] {
  if (typeof value === "string") {
    return [[path, value]];
  }
  if (typeof value !== "object" || value === null) {
    return [];
  }
  return Object.entries(value).flatMap(([key, child]) => sentences(child, `${path}.${key}`));
}

const DEFAULTS = Object.entries(MODULES).flatMap(([file, exports]) =>
  Object.entries(exports as object)
    .filter(([name]) => name.startsWith("DEFAULT_"))
    .flatMap(([name, set]) => sentences(set, `${file} ${name}`)),
);

describe("the default strings", () => {
  it("are found in every strings module that declares a set", () => {
    const files = new Set(DEFAULTS.map(([path]) => path.split(" ")[0]));

    expect(files).toContain("../src/ui/ui_strings.ts");
    expect(files).toContain("../src/ui/routines/routines_strings.ts");
    expect(files).toContain("../src/connectors/connectors_strings.ts");
    expect(files.size).toBeGreaterThan(8);
  });

  it("spell an ellipsis as three dots, never as the single character", () => {
    expect(DEFAULTS.filter(([, text]) => text.includes("\u2026"))).toEqual([]);
  });
});
