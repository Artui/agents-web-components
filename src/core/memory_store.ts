import { randomUUID } from "@ag-ui/client";
import type { Message } from "@ag-ui/core";
import type {
  ClientConversationStore,
  ContinueRecord,
  NavigationCheckpoint,
  ThreadMeta,
} from "./conversation_store.js";
import { derivePreview } from "./derive_preview.js";
import { deriveTitle } from "./derive_title.js";

interface Entry {
  title: string;
  titleCustom: boolean;
  preview: string;
  updatedAt: number;
}

/** A conversation store held in page memory: nothing reaches Web Storage; a reload empties it. */
export class MemoryStore implements ClientConversationStore {
  #active: string | null = null;
  readonly #messages = new Map<string, readonly Message[]>();
  readonly #checkpoints = new Map<string, NavigationCheckpoint>();
  readonly #continues = new Map<string, ContinueRecord>();
  readonly #threads = new Map<string, Entry>();
  readonly #minted = new Set<string>();

  threadId(): string {
    return this.#active ?? this.newThread();
  }

  newThread(): string {
    const id = randomUUID();
    this.#active = id;
    this.#minted.add(id);
    return id;
  }

  isUnsent(threadId: string): boolean {
    return this.#minted.has(threadId) && !this.#messages.has(threadId);
  }

  loadMessages(threadId: string): Promise<readonly Message[] | null> {
    return Promise.resolve(this.#messages.get(threadId) ?? null);
  }

  saveMessages(threadId: string, messages: readonly Message[]): void {
    this.#messages.set(threadId, [...messages]);
    this.#minted.delete(threadId);
    const entry = this.#threads.get(threadId);
    const preview = derivePreview(messages);
    const updatedAt = Date.now();
    if (entry === undefined) {
      this.#threads.set(threadId, {
        title: deriveTitle(messages),
        titleCustom: false,
        preview,
        updatedAt,
      });
      return;
    }
    entry.preview = preview;
    entry.updatedAt = updatedAt;
    if (!entry.titleCustom) {
      entry.title = deriveTitle(messages);
    }
  }

  loadCheckpoint(threadId: string): NavigationCheckpoint | null {
    return this.#checkpoints.get(threadId) ?? null;
  }

  saveCheckpoint(threadId: string, checkpoint: NavigationCheckpoint | null): void {
    if (checkpoint === null) {
      this.#checkpoints.delete(threadId);
      return;
    }
    this.#checkpoints.set(threadId, checkpoint);
  }

  loadContinue(threadId: string): ContinueRecord | null {
    return this.#continues.get(threadId) ?? null;
  }

  saveContinue(threadId: string, record: ContinueRecord | null): void {
    if (record === null) {
      this.#continues.delete(threadId);
      return;
    }
    this.#continues.set(threadId, record);
  }

  /** Forget one thread, or everything when called with no id. */
  clear(threadId?: string): void {
    if (threadId === undefined) {
      this.#active = null;
      this.#messages.clear();
      this.#checkpoints.clear();
      this.#continues.clear();
      this.#threads.clear();
      this.#minted.clear();
      return;
    }
    this.#messages.delete(threadId);
    this.#checkpoints.delete(threadId);
    this.#continues.delete(threadId);
    this.#threads.delete(threadId);
    this.#minted.delete(threadId);
    if (this.#active === threadId) {
      this.#active = null;
    }
  }

  listThreads(): Promise<readonly ThreadMeta[]> {
    const metas = [...this.#threads.entries()]
      .map(([threadId, { title, updatedAt, preview }]) => ({ threadId, title, updatedAt, preview }))
      .sort((a, b) => b.updatedAt - a.updatedAt);
    return Promise.resolve(metas);
  }

  setActiveThread(threadId: string): void {
    this.#active = threadId;
  }

  renameThread(threadId: string, title: string): void {
    const entry = this.#threads.get(threadId);
    if (entry !== undefined) {
      entry.title = title;
      entry.titleCustom = true;
    }
  }
}
