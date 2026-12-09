import { existsSync, readFileSync } from "node:fs";
import { build } from "esbuild";
import { describe, expect, it } from "vitest";
import * as esbuildForm from "../build-plugins/esbuild.mjs";
import { PROTO_STUB, rewriteZodImport } from "../build-plugins/shared.mjs";
import * as viteForm from "../build-plugins/vite.mjs";
import { VENDORED_BUNDLE } from "../esbuild.config.mjs";

const MANIFEST = JSON.parse(readFileSync("package.json", "utf8")) as {
  readonly exports: Record<string, { readonly types: string; readonly import: string }>;
  readonly files: readonly string[];
};

const CLIENT_ID = "/app/node_modules/@ag-ui/client/dist/index.mjs";

describe("the zod rewrite both forms share", () => {
  it("turns the named import into a namespace import with English installed", () => {
    const out = rewriteZodImport('import{z}from"zod/v4";const a=z.string();') ?? "";
    expect(out).toContain('import * as z from "zod/v4";');
    expect(out).toContain('import __agUiZodEnglish from "zod/v4/locales/en.js";');
    expect(out).toContain("z.config(__agUiZodEnglish());");
    expect(out).not.toMatch(/import\s*\{\s*z\s*\}/);
  });

  it("keeps an aliased binding's name", () => {
    const out = rewriteZodImport('import { z as e } from "zod/v4";\ne.object({});') ?? "";
    expect(out).toContain('import * as e from "zod/v4";');
    expect(out).toContain("e.config(__agUiZodEnglish());");
  });

  it("moves no column of the code it keeps, so the source map still points true", () => {
    const source = 'import{z}from"zod/v4";const a=z.string();\nconst b=1;';
    const out = rewriteZodImport(source) ?? "";
    expect(out.indexOf("const a=")).toBe(source.indexOf("const a="));
    expect(out.split("\n")[1]).toBe("const b=1;");
  });

  it("leaves a module it does not recognise alone", () => {
    expect(rewriteZodImport('import { z } from "zod";')).toBeUndefined();
  });

  it("points at the stand-in the package ships", () => {
    expect(PROTO_STUB).toMatch(/[\\/]src[\\/]core[\\/]proto_stub\.ts$/);
    expect(existsSync(PROTO_STUB)).toBe(true);
    expect(MANIFEST.files).toEqual(expect.arrayContaining(["src/", "build-plugins/"]));
  });
});

describe("the esbuild form", () => {
  it("is what the vendored bundle builds with, so its tests cover the exported plugins", () => {
    expect(VENDORED_BUNDLE.plugins).toContain(esbuildForm.zodNamespaceImport);
    expect(VENDORED_BUNDLE.plugins).toContain(esbuildForm.protoStub);
  });

  it("resolves @ag-ui/proto to the stand-in", async () => {
    const result = await build({
      stdin: { contents: 'export { decode } from "@ag-ui/proto";', resolveDir: "." },
      bundle: true,
      format: "esm",
      write: false,
      metafile: true,
      plugins: [esbuildForm.protoStub],
    });
    expect(Object.keys(result.metafile.inputs)).toContain("src/core/proto_stub.ts");
  });

  it("is published under its own export", () => {
    expect(MANIFEST.exports["./build-plugins/esbuild"]).toEqual({
      types: "./build-plugins/esbuild.d.mts",
      import: "./build-plugins/esbuild.mjs",
    });
  });
});

describe("the Vite form", () => {
  it("rewrites a protocol module, query string or not, and keeps the map", () => {
    const plugin = viteForm.zodNamespaceImport();
    expect(plugin.enforce).toBe("pre");
    const code = 'import{z}from"zod/v4";z.string();';
    const out = plugin.transform?.(code, `${CLIENT_ID}?v=1`);
    expect(out).toEqual({ code: rewriteZodImport(code), map: null });
  });

  it("passes over any other module, and a protocol module without the import", () => {
    const plugin = viteForm.zodNamespaceImport();
    expect(plugin.transform?.('import{z}from"zod/v4";', "/app/src/main.ts")).toBeNull();
    expect(plugin.transform?.("export const a = 1;", CLIENT_ID)).toBeNull();
  });

  it("resolves @ag-ui/proto to the stand-in and nothing else", () => {
    const plugin = viteForm.protoStub();
    expect(plugin.enforce).toBe("pre");
    expect(plugin.resolveId?.("@ag-ui/proto")).toBe(PROTO_STUB);
    expect(plugin.resolveId?.("@ag-ui/protocol")).toBeNull();
    expect(plugin.resolveId?.("@ag-ui/client")).toBeNull();
  });

  it("is published under its own export", () => {
    expect(MANIFEST.exports["./build-plugins/vite"]).toEqual({
      types: "./build-plugins/vite.d.mts",
      import: "./build-plugins/vite.mjs",
    });
  });
});
