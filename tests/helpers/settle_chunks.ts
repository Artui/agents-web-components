import { vi } from "vitest";

/** Wait for every chunk the chat started loading to land and its callbacks to run. */
export async function settleChunks(): Promise<void> {
  await vi.dynamicImportSettled();
  for (let i = 0; i < 20; i += 1) {
    await Promise.resolve();
  }
}
