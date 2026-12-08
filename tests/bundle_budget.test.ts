import { gzipSync } from "node:zlib";
import { build, type Metafile } from "esbuild";
import { describe, expect, it } from "vitest";
import {
  BUNDLE_BUDGET,
  forbiddenInputs,
  overBudget,
  VENDORED_BUNDLES,
} from "../esbuild.config.mjs";

const PNPM_ZOD = "node_modules/.pnpm/zod@4.6.7/node_modules/zod/v4";
const PNPM_PROTO = "node_modules/.pnpm/@ag-ui+proto@1.0.0/node_modules/@ag-ui/proto/dist";
const PNPM_BUFBUILD =
  "node_modules/.pnpm/@bufbuild+protobuf@2.0.0/node_modules/@bufbuild/protobuf/dist";

/** A metafile with one output and the given inputs, each with its bytes in that output. */
function metafile(outfile: string, inputs: Record<string, number>): Metafile {
  return {
    inputs: {},
    outputs: {
      [outfile]: {
        bytes: 0,
        imports: [],
        exports: [],
        inputs: Object.fromEntries(
          Object.entries(inputs).map(([path, bytesInOutput]) => [path, { bytesInOutput }]),
        ),
      },
    },
  };
}

/** Build one vendored file as `pnpm build` does, without writing it, and weigh it. */
async function buildVendored(options: (typeof VENDORED_BUNDLES)[number]) {
  const result = await build({ ...options, write: false, metafile: true });
  const code = result.outputFiles.find((file) => file.path.endsWith(".bundle.js"));
  if (code === undefined) {
    throw new Error(`${options.outfile} built no .bundle.js`);
  }
  return {
    metafile: result.metafile,
    size: { minified: code.contents.length, gzip: gzipSync(code.contents, { level: 9 }).length },
  };
}

const built = await Promise.all(
  VENDORED_BUNDLES.map(async (options) => ({
    outfile: String(options.outfile),
    ...(await buildVendored(options)),
  })),
);

describe("the vendored bundles", () => {
  it("has one budget row per vendored file, and none for a file the build no longer writes", () => {
    expect(Object.keys(BUNDLE_BUDGET).sort()).toEqual(built.map(({ outfile }) => outfile).sort());
  });

  it.each(built)("keeps $outfile at or under its ceilings", ({ outfile, size }) => {
    expect(overBudget(outfile, size)).toEqual([]);
  });

  it.each(built)("keeps every forbidden input out of $outfile", ({ metafile }) => {
    expect(forbiddenInputs(metafile)).toEqual([]);
  });

  it.each(built)("fails $outfile against ceilings one byte under its size", ({ outfile, size }) => {
    const tight = { [outfile]: { minified: size.minified - 1, gzip: size.gzip - 1 } };
    expect(overBudget(outfile, size, tight)).toEqual([
      `${outfile} is ${size.minified} bytes minified, over its ceiling of ${size.minified - 1}`,
      `${outfile} is ${size.gzip} bytes gzip, over its ceiling of ${size.gzip - 1}`,
    ]);
    expect(overBudget(outfile, size, { [outfile]: size })).toEqual([]);
  });
});

describe("overBudget", () => {
  it("names a file with no row", () => {
    expect(overBudget("dist/new.bundle.js", { minified: 1, gzip: 1 }, {})).toEqual([
      "dist/new.bundle.js has no row in BUNDLE_BUDGET",
    ]);
  });

  it("names only the size that is over", () => {
    const budget = { "dist/x.bundle.js": { minified: 100, gzip: 10 } };
    expect(overBudget("dist/x.bundle.js", { minified: 100, gzip: 11 }, budget)).toEqual([
      "dist/x.bundle.js is 11 bytes gzip, over its ceiling of 10",
    ]);
  });
});

describe("forbiddenInputs", () => {
  it("names a zod locale other than en, and zod's JSON Schema modules", () => {
    const vendored = metafile("dist/agents-web-components.bundle.js", {
      [`${PNPM_ZOD}/classic/schemas.js`]: 40_000,
      [`${PNPM_ZOD}/core/to-json-schema.js`]: 9_000,
      [`${PNPM_ZOD}/core/json-schema-processors.js`]: 12_000,
      [`${PNPM_ZOD}/locales/en.js`]: 3_000,
      [`${PNPM_ZOD}/locales/de.js`]: 3_000,
      [`${PNPM_ZOD}/locales/index.js`]: 300,
    });
    expect(forbiddenInputs(vendored)).toEqual([
      `${PNPM_ZOD}/core/to-json-schema.js (zod's JSON Schema code, from a build against zod 4.2 or later)`,
      `${PNPM_ZOD}/core/json-schema-processors.js (zod's JSON Schema code, from a build against zod 4.2 or later)`,
      `${PNPM_ZOD}/locales/de.js (a zod locale other than en)`,
      `${PNPM_ZOD}/locales/index.js (a zod locale other than en)`,
    ]);
  });

  it("names the protobuf codec and its runtime", () => {
    const vendored = metafile("dist/agents-web-components.bundle.js", {
      [`${PNPM_PROTO}/index.mjs`]: 20_000,
      [`${PNPM_BUFBUILD}/esm/index.js`]: 60_000,
      "src/core/proto_stub.ts": 400,
    });
    expect(forbiddenInputs(vendored)).toEqual([
      `${PNPM_PROTO}/index.mjs (the protobuf codec, which proto_stub.ts replaces)`,
      `${PNPM_BUFBUILD}/esm/index.js (the protobuf runtime, behind @ag-ui/proto)`,
    ]);
  });

  it("ignores a module the build dropped", () => {
    const vendored = metafile("dist/agents-web-components.bundle.js", {
      [`${PNPM_ZOD}/core/to-json-schema.js`]: 0,
      [`${PNPM_ZOD}/locales/de.js`]: 0,
    });
    expect(forbiddenInputs(vendored)).toEqual([]);
  });

  it("reads only a vendored file, not the library build or a source map", () => {
    const library = metafile("dist/index.js", { [`${PNPM_ZOD}/locales/de.js`]: 9_000 });
    const map = metafile("dist/agents-web-components.bundle.js.map", {
      [`${PNPM_ZOD}/core/to-json-schema.js`]: 9_000,
    });
    expect(forbiddenInputs(library)).toEqual([]);
    expect(forbiddenInputs(map)).toEqual([]);
  });

  it("names nothing outside zod, whatever its file is called", () => {
    const vendored = metafile("dist/agents-web-components.bundle.js", {
      "src/tools/json-schema-predicates.js": 500,
      "src/locales/de.js": 500,
    });
    expect(forbiddenInputs(vendored)).toEqual([]);
  });
});
