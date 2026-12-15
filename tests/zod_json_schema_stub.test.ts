import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { build } from "esbuild";
import { describe, expect, it } from "vitest";
import {
  forbiddenInputs,
  stripStylesheetLiterals,
  VENDORED_BUNDLE,
  zodJsonSchemaStub,
} from "../esbuild.config.mjs";
import * as stub from "../src/core/zod_json_schema_stub.js";

const REFUSAL = "this bundle leaves out zod's JSON Schema code";

/** The little of zod the last test calls; zod is no dependency of this package to import types from. */
interface Schema {
  min(length: number): Schema;
  optional(): Schema;
  parse(value: unknown): unknown;
  safeParse(value: unknown): { error?: { issues: { message: string }[] } };
  toJSONSchema(): unknown;
}
interface Zod {
  string(): Schema;
  number(): Schema;
  looseObject(shape: Record<string, Schema>): Schema;
}

/** zod's schema classes, from the zod the protocol packages resolve. */
const CLASSES = join(
  dirname(createRequire(createRequire(import.meta.url).resolve("@ag-ui/core")).resolve("zod/v4")),
  "classic/schemas.js",
);

describe("the stand-in for zod's JSON Schema code", () => {
  it("makes a schema's JSON Schema methods freely, and refuses when one is called", () => {
    const toJSONSchema = stub.createToJSONSchemaMethod({}, {});
    const standard = stub.createStandardJSONSchemaMethod({}, "input");
    expect(toJSONSchema).toThrow(REFUSAL);
    expect(standard).toThrow(REFUSAL);
  });

  it("carries every name zod's schema classes read from the two modules it replaces", () => {
    const source = readFileSync(CLASSES, "utf8");
    const named = /import \{([^}]+)\} from "\.\.\/core\/to-json-schema\.js"/.exec(source)?.[1];
    const processors = [...source.matchAll(/\bprocessors\.(\w+)\(/g)].map((match) => match[1]);
    expect(processors.length).toBeGreaterThan(0);
    const read = new Set([...(named ?? "").split(",").map((name) => name.trim()), ...processors]);
    expect(Object.keys(stub).sort()).toEqual([...read].sort());
  });
});

describe("the plugin that puts it in the vendored build", () => {
  /** The chat's vendored build, with or without the stub. */
  const vendored = async (stubbed: boolean) =>
    build({
      ...VENDORED_BUNDLE,
      plugins: (VENDORED_BUNDLE.plugins ?? []).filter(
        (plugin) => stubbed || plugin !== zodJsonSchemaStub,
      ),
      write: false,
      metafile: true,
      logLevel: "silent",
    });

  it("is what keeps zod's JSON Schema code out", async () => {
    expect(VENDORED_BUNDLE.plugins).toContain(stripStylesheetLiterals);
    expect(forbiddenInputs((await vendored(true)).metafile)).toEqual([]);
    expect(forbiddenInputs((await vendored(false)).metafile)).not.toEqual([]);
  });

  it("leaves no name for esbuild to warn is missing", async () => {
    expect((await vendored(true)).warnings).toEqual([]);
  });

  it("redirects only the import in zod's own schema classes", async () => {
    const result = await build({
      stdin: {
        contents: `export { toJSONSchema } from ${JSON.stringify(
          CLASSES.replace(/classic([\\/])schemas\.js$/, "core$1json-schema-processors.js"),
        )};`,
        resolveDir: ".",
      },
      bundle: true,
      format: "esm",
      write: false,
      metafile: true,
      plugins: [zodJsonSchemaStub],
    });
    expect(Object.keys(result.metafile.inputs)).not.toContain("src/core/zod_json_schema_stub.ts");
  });
});

describe("a schema built over the stand-in", () => {
  it("parses and reports as zod does, and refuses a JSON Schema by name", async () => {
    const result = await build({
      stdin: {
        contents: 'import * as z from "zod/v4"; export { z };',
        resolveDir: CLASSES.replace(/[\\/]zod[\\/]v4[\\/]classic[\\/]schemas\.js$/, ""),
      },
      bundle: true,
      format: "esm",
      write: false,
      plugins: [zodJsonSchemaStub],
    });
    const code = result.outputFiles[0]?.text ?? "";
    const { z } = (await import(
      /* @vite-ignore */ `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`
    )) as { z: Zod };
    const schema = z.looseObject({ id: z.string().min(2), at: z.number().optional() });
    expect(schema.parse({ id: "ab", more: 1 })).toEqual({ id: "ab", more: 1 });
    expect(schema.safeParse({ id: 1 }).error?.issues[0]?.message).toContain("expected string");
    expect(() => schema.toJSONSchema()).toThrow(REFUSAL);
  });
});
