import { V8CoverageProvider } from "@vitest/coverage-v8/dist/provider.js";

/** Give each range in a report read from JSON the end it had: a column of `null` was `Infinity`. */
function restoreLineEnds(node) {
  if (node === null || typeof node !== "object") {
    return;
  }
  if (node.column === null) {
    node.column = Number.POSITIVE_INFINITY;
  }
  for (const child of Object.values(node)) {
    restoreLineEnds(child);
  }
}

/**
 * Make `vitest --merge-reports` give the coverage of the whole run.
 *
 * A range that ends with its line ends at column `Infinity`, and a shard's blob is JSON, which writes
 * that as `null`. happy-dom and Chromium place some functions differently, and Istanbul counts one that
 * only one of them has by the function around it in the other, but skips a range whose end is no number.
 * So a function covered in one shard stayed at zero in the shape another shard gave it.
 */
export function mergeLineEnds() {
  const { prototype } = V8CoverageProvider;
  const merge = prototype.mergeReports;
  prototype.mergeReports = function (coverages) {
    restoreLineEnds(coverages);
    return merge.call(this, coverages);
  };
}
