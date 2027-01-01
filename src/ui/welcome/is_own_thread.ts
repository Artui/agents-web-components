import type { ThreadListing } from "./list_once.js";

/**
 * Whether the person started the conversation `open`, not a routine or another conversation. One
 * that the list does not hold, or that it cannot tell of, counts as theirs.
 */
export async function isOwnThread(store: ThreadListing, open: string): Promise<boolean> {
  try {
    const row = (await store.listThreads()).find(({ threadId }) => threadId === open);
    return row?.parent == null && row?.routine == null;
  } catch {
    return true;
  }
}
