import type { ClientConversationStore } from "../../core/conversation_store.js";

/** What the welcome reads of a store: its list, and whether that could be read. */
export type ThreadListing = Pick<ClientConversationStore, "listThreads" | "listFailed">;

/** `store`'s list, asked for now and once, however often it is then read. */
export function listOnce(store: ClientConversationStore): ThreadListing {
  const listed = (async () => store.listThreads())();
  // Whoever reads it hears of the failure. Nobody may.
  listed.catch(() => undefined);
  return { listThreads: () => listed, listFailed: () => store.listFailed?.() === true };
}
