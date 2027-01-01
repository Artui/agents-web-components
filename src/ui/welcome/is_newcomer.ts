import type { ClientConversationStore } from "../../core/conversation_store.js";

/**
 * Whether the person has no conversation of their own but `open`, the one on screen.
 *
 * One that a routine or another conversation started is not theirs. A list that could not be read
 * proves nothing, so the answer is no: what the store lists then may be this tab's rows, or none,
 * which would make everybody new.
 */
export async function isNewcomer(store: ClientConversationStore, open: string): Promise<boolean> {
  try {
    const threads = await store.listThreads();
    return (
      store.listFailed?.() !== true &&
      threads.every(
        ({ threadId, parent, routine }) => threadId === open || parent != null || routine != null,
      )
    );
  } catch {
    return false;
  }
}
