/**
 * The grouping both conversation lists share: which rows stand at the top
 * level, which sit under a parent, and that every row is in the result once.
 */

import { build } from "esbuild";
import { describe, expect, it } from "vitest";
import { THREADS_BUNDLE } from "../esbuild.config.mjs";
import type { ThreadMeta } from "../src/core/conversation_store.js";
import { nestThreads, type ThreadNode } from "../src/ui/history/nest_threads.js";

function thread(id: string, parent?: string): ThreadMeta {
  const row: ThreadMeta = { threadId: id, title: id, preview: "", updatedAt: 0 };
  return parent === undefined ? row : { ...row, parent: { threadId: parent, scope: null } };
}

/** The nodes top to bottom, two spaces in per level. */
function outline(nodes: readonly ThreadNode[], depth = 0): string[] {
  return nodes.flatMap((node) => [
    `${"  ".repeat(depth)}${node.row.threadId}`,
    ...outline(node.children, depth + 1),
  ]);
}

describe("nestThreads", () => {
  it("leaves rows without a parent as they are listed", () => {
    const rows = [thread("b"), thread("a"), thread("c")];
    const nodes = nestThreads(rows);
    expect(outline(nodes)).toEqual(["b", "a", "c"]);
    expect(nodes.map((node) => node.row)).toEqual(rows);
    expect(nestThreads([])).toEqual([]);
  });

  it("nests a child listed before or after its parent, siblings in list order", () => {
    expect(
      outline(
        nestThreads([thread("late", "p"), thread("other"), thread("p"), thread("early", "p")]),
      ),
    ).toEqual(["other", "p", "  late", "  early"]);
  });

  it("nests a grandchild under the child", () => {
    expect(outline(nestThreads([thread("g", "c"), thread("c", "p"), thread("p")]))).toEqual([
      "p",
      "  c",
      "    g",
    ]);
  });

  it("stands an orphan at the top level, its own children under it", () => {
    expect(outline(nestThreads([thread("orphan", "gone"), thread("c", "orphan")]))).toEqual([
      "orphan",
      "  c",
    ]);
  });

  it("stands a child at the top level once a filter leaves its parent out", () => {
    const rows = [thread("p"), thread("needle", "p"), thread("q")];
    expect(outline(nestThreads(rows))).toEqual(["p", "  needle", "q"]);
    expect(outline(nestThreads(rows.filter((row) => row.threadId !== "p")))).toEqual([
      "needle",
      "q",
    ]);
  });

  it("draws every row of a cycle once, after the rows that have a top level", () => {
    const rows = [
      thread("a", "c"),
      thread("b", "a"),
      thread("c", "b"),
      thread("hanger", "b"),
      thread("self", "self"),
      thread("plain"),
    ];
    const drawn = outline(nestThreads(rows));
    expect(drawn).toEqual(["plain", "a", "  b", "    c", "    hanger", "self"]);
    expect(drawn.map((line) => line.trim()).sort()).toEqual(rows.map((row) => row.threadId).sort());
  });

  it("reaches the threads bundle without the chat's drawer", async () => {
    const result = await build({ ...THREADS_BUNDLE, write: false, metafile: true });
    const inputs = Object.keys(result.metafile.inputs);
    expect(inputs).toContain("src/ui/history/nest_threads.ts");
    expect(inputs).not.toContain("src/ui/history/thread_drawer.ts");
  });
});
