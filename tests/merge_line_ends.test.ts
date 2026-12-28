// @vitest-environment node
import { V8CoverageProvider } from "@vitest/coverage-v8/dist/provider.js";
import { expect, it } from "vitest";
import { mergeLineEnds } from "../scripts/merge-line-ends.mjs";

/** One file's coverage: a function from each column given to the end of its line, and its hits. */
function report(functions: readonly (readonly [column: number, hits: number])[]) {
  const loc = (column: number) => ({
    start: { line: 1, column },
    end: { line: 1, column: Number.POSITIVE_INFINITY },
  });
  return {
    "/a.ts": {
      path: "/a.ts",
      statementMap: {},
      s: {},
      branchMap: {},
      b: {},
      fnMap: Object.fromEntries(
        functions.map(([column], at) => [
          at,
          { name: `f${column}`, line: 1, decl: loc(column), loc: loc(column) },
        ]),
      ),
      f: Object.fromEntries(functions.map(([, hits], at) => [at, hits])),
    },
  };
}

/** The hits of each function by its column, once Vitest has merged these shards' blobs. */
async function merged(...shards: ReturnType<typeof report>[]) {
  const provider = new V8CoverageProvider();
  let hits = {};
  provider.generateReports = async (map) => {
    const { fnMap, f } = map.fileCoverageFor("/a.ts").data;
    hits = Object.fromEntries(
      Object.entries(fnMap).map(([at, { loc }]) => [loc.start.column, f[at]]),
    );
  };
  await provider.mergeReports(JSON.parse(JSON.stringify(shards)));
  return hits;
}

it("counts a function placed differently in the shard that covered it", async () => {
  mergeLineEnds();
  const both = report([
    [10, 0],
    [14, 0],
  ]);
  expect(await merged(both, report([[10, 5]]))).toEqual({ 10: 5, 14: 5 });
});

it("leaves at zero a function that no shard covered", async () => {
  mergeLineEnds();
  const both = report([
    [10, 0],
    [14, 0],
  ]);
  expect(await merged(both, report([[10, 0]]))).toEqual({ 10: 0, 14: 0 });
});
