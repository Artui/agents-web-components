import type { ThreadMeta } from "../../core/conversation_store.js";

/** A listed thread and the child threads to draw under it, in list order. */
export interface ThreadNode {
  readonly row: ThreadMeta;
  readonly children: readonly ThreadNode[];
}

/**
 * The shown rows as a list draws them: top-level rows, each with its children.
 *
 * A child nests only under a parent that is itself shown, so an orphan, or a
 * child a filter matched without its parent, stands at the top level. A row
 * only reachable through a cycle of parents is promoted too, after the others,
 * or the malformed list would draw none of the cycle.
 */
export function nestThreads(shown: readonly ThreadMeta[]): ThreadNode[] {
  const under = new Map<string, ThreadMeta[]>(shown.map((row) => [row.threadId, []]));
  const roots: ThreadMeta[] = [];
  for (const row of shown) {
    const parentId = row.parent?.threadId;
    const siblings = parentId === undefined ? undefined : under.get(parentId);
    (siblings ?? roots).push(row);
  }
  const reached = new Set<string>();
  const node = (row: ThreadMeta): ThreadNode => {
    reached.add(row.threadId);
    // Every shown row has an entry above.
    const listed = under.get(row.threadId) as ThreadMeta[];
    const below = listed.filter((child) => !reached.has(child.threadId));
    return { row, children: below.map(node) };
  };
  const nodes = roots.map(node);
  for (const row of shown) {
    if (!reached.has(row.threadId)) {
      nodes.push(node(row));
    }
  }
  return nodes;
}
