import { relative } from "node:path";
import { gzipSync } from "node:zlib";
import { build, type ImportKind, type Metafile } from "esbuild";
import { describe, expect, it } from "vitest";
import {
  BUNDLE_BUDGET,
  forbiddenInputs,
  isVendoredOutput,
  LAZY_CHUNK,
  overBudget,
  VENDORED_BUNDLES,
  VENDORED_CHUNKS,
  vendoredWeights,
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

/** Build one vendored build as `pnpm build` does, without writing it, and weigh each row. */
async function buildVendored(options: (typeof VENDORED_BUNDLES)[number]) {
  const result = await build({ ...options, write: false, metafile: true });
  const contents = new Map(
    result.outputFiles.map((file) => [relative(process.cwd(), file.path), file.contents]),
  );
  const weights = vendoredWeights(
    result.metafile,
    (path) => contents.get(path) ?? new Uint8Array(),
  );
  return { metafile: result.metafile, weights };
}

const builds = await Promise.all(VENDORED_BUNDLES.map(buildVendored));
const built = builds.flatMap(({ weights }) => weights);

describe("the vendored bundles", () => {
  it("has one budget row per vendored entry and the lazy chunks, and none for a file the build no longer writes", () => {
    expect(Object.keys(BUNDLE_BUDGET).sort()).toEqual(
      [...new Set([...built.map(({ row }) => row), LAZY_CHUNK])].sort(),
    );
  });

  it.each(built)("keeps $row at or under its ceilings", ({ row, size }) => {
    expect(overBudget(row, size)).toEqual([]);
  });

  it.each(builds)("keeps every forbidden input out of each vendored build", ({ metafile }) => {
    expect(forbiddenInputs(metafile)).toEqual([]);
  });

  it.each(built)("fails $row against ceilings one byte under its size", ({ row, size }) => {
    const tight = { [row]: { minified: size.minified - 1, gzip: size.gzip - 1 } };
    expect(overBudget(row, size, tight)).toEqual([
      `${row} is ${size.minified} bytes minified, over its ceiling of ${size.minified - 1}`,
      `${row} is ${size.gzip} bytes gzip, over its ceiling of ${size.gzip - 1}`,
    ]);
    expect(overBudget(row, size, { [row]: size })).toEqual([]);
  });

  it("weighs the chat by its entry and the shared chunk it imports, not by its entry alone", () => {
    const chat = built.find(({ row }) => row === "dist/agents-web-components.bundle.js");
    expect(chat?.files.length).toBeGreaterThan(1);
    expect(chat?.files.filter((path) => path.includes(`/${VENDORED_CHUNKS}/`))).not.toEqual([]);
  });
});

/** A vendored build's metafile: each output with its static and dynamic imports. */
function split(
  outputs: Record<string, { entry?: string; imports?: [string, string][] }>,
): Metafile {
  return {
    inputs: {},
    outputs: Object.fromEntries(
      Object.entries(outputs).map(([path, { entry, imports = [] }]) => [
        path,
        {
          bytes: 0,
          inputs: {},
          exports: [],
          imports: imports.map(([kind, to]) => ({ path: to, kind: kind as ImportKind })),
          ...(entry === undefined ? {} : { entryPoint: entry }),
        },
      ]),
    ),
  };
}

describe("vendoredWeights", () => {
  const CHUNKS = `dist/${VENDORED_CHUNKS}`;
  const metafile = split({
    "dist/main.bundle.js": {
      entry: "src/main.ts",
      imports: [
        ["import-statement", `${CHUNKS}/shared.js`],
        ["dynamic-import", `${CHUNKS}/feature.js`],
      ],
    },
    "dist/main.bundle.js.map": {},
    "dist/root.bundle.js": {
      entry: "src/root.ts",
      imports: [["import-statement", `${CHUNKS}/shared.js`]],
    },
    [`${CHUNKS}/shared.js`]: { imports: [["import-statement", `${CHUNKS}/deep.js`]] },
    [`${CHUNKS}/deep.js`]: {},
    // esbuild names an import() target as an entry point, as it does a declared entry.
    [`${CHUNKS}/feature.js`]: {
      entry: "src/feature.ts",
      imports: [["import-statement", `${CHUNKS}/shared.js`]],
    },
    [`${CHUNKS}/feature.js.map`]: {},
  });
  const bytes: Record<string, number> = {
    "dist/main.bundle.js": 10,
    "dist/root.bundle.js": 20,
    [`${CHUNKS}/shared.js`]: 300,
    [`${CHUNKS}/deep.js`]: 4_000,
    [`${CHUNKS}/feature.js`]: 50_000,
  };
  const weights = vendoredWeights(metafile, (path) => new Uint8Array(bytes[path] ?? 0));

  it("weighs an entry with every chunk it reaches by a static import, and none it reaches by import()", () => {
    expect(weights.filter(({ row }) => row !== LAZY_CHUNK)).toEqual([
      {
        row: "dist/main.bundle.js",
        files: ["dist/main.bundle.js", `${CHUNKS}/shared.js`, `${CHUNKS}/deep.js`],
        size: expect.objectContaining({ minified: 4_310 }),
      },
      {
        row: "dist/root.bundle.js",
        files: ["dist/root.bundle.js", `${CHUNKS}/shared.js`, `${CHUNKS}/deep.js`],
        size: expect.objectContaining({ minified: 4_320 }),
      },
    ]);
  });

  it("holds a chunk only import() reaches to the lazy row, alone", () => {
    expect(weights.filter(({ row }) => row === LAZY_CHUNK)).toEqual([
      {
        row: LAZY_CHUNK,
        files: [`${CHUNKS}/feature.js`],
        size: expect.objectContaining({ minified: 50_000 }),
      },
    ]);
    expect(overBudget(LAZY_CHUNK, weights.at(-1)?.size ?? { minified: 0, gzip: 0 })).toEqual([
      `${LAZY_CHUNK} is 50000 bytes minified, over its ceiling of ${BUNDLE_BUDGET[LAZY_CHUNK]?.minified}`,
    ]);
  });

  it("gzips each file on its own, as a server sends it", () => {
    const [main] = weights;
    const each = [10, 300, 4_000].reduce(
      (sum, length) => sum + gzipSync(new Uint8Array(length), { level: 9 }).length,
      0,
    );
    expect(main?.size.gzip).toBe(each);
  });
});

describe("isVendoredOutput", () => {
  it("reads the entries and the chunk folder, never a map or the library", () => {
    expect(
      [
        "dist/agents-web-components.bundle.js",
        "dist/agents-web-components.root.bundle.js",
        `dist/${VENDORED_CHUNKS}/chunk-ABC.js`,
        `.vitest/vendored/${VENDORED_CHUNKS}/chunk-ABC.js`,
        "dist/agents-web-components.bundle.js.map",
        `dist/${VENDORED_CHUNKS}/chunk-ABC.js.map`,
        "dist/chunk-ABC.js",
        "dist/index.js",
      ].filter(isVendoredOutput),
    ).toEqual([
      "dist/agents-web-components.bundle.js",
      "dist/agents-web-components.root.bundle.js",
      `dist/${VENDORED_CHUNKS}/chunk-ABC.js`,
      `.vitest/vendored/${VENDORED_CHUNKS}/chunk-ABC.js`,
    ]);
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
      `${PNPM_ZOD}/core/to-json-schema.js (zod's JSON Schema code, which zod_json_schema_stub.ts replaces)`,
      `${PNPM_ZOD}/core/json-schema-processors.js (zod's JSON Schema code, which zod_json_schema_stub.ts replaces)`,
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
    const libraryChunk = metafile("dist/chunk-ABC.js", { [`${PNPM_ZOD}/locales/de.js`]: 9_000 });
    const map = metafile("dist/agents-web-components.bundle.js.map", {
      [`${PNPM_ZOD}/core/to-json-schema.js`]: 9_000,
    });
    const chunkMap = metafile(`dist/${VENDORED_CHUNKS}/chunk-ABC.js.map`, {
      [`${PNPM_ZOD}/core/to-json-schema.js`]: 9_000,
    });
    expect(forbiddenInputs(library)).toEqual([]);
    expect(forbiddenInputs(libraryChunk)).toEqual([]);
    expect(forbiddenInputs(map)).toEqual([]);
    expect(forbiddenInputs(chunkMap)).toEqual([]);
  });

  it("reads a chunk of the vendored build too, not only its entries", () => {
    const chunk = metafile(`dist/${VENDORED_CHUNKS}/chunk-ABC.js`, {
      [`${PNPM_PROTO}/index.mjs`]: 20_000,
    });
    expect(forbiddenInputs(chunk)).toEqual([
      `${PNPM_PROTO}/index.mjs (the protobuf codec, which proto_stub.ts replaces)`,
    ]);
  });

  it("names nothing outside zod, whatever its file is called", () => {
    const vendored = metafile("dist/agents-web-components.bundle.js", {
      "src/tools/json-schema-predicates.js": 500,
      "src/locales/de.js": 500,
    });
    expect(forbiddenInputs(vendored)).toEqual([]);
  });
});
