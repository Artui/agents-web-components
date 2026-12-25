/** What a followed thread is listed, stored and drawn as, and the looks a test takes at it. */

import { vi } from "vitest";
import { ELEMENT_TAG, RUN_FINISHED_EVENT } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import type { RunFinishedDetail } from "../../src/core/events/run_finished_detail.js";
import recorded from "../fixtures/detached_runs.json";
import listedRows from "../fixtures/thread_status.json";
import { settle, shadow, transcriptText } from "./detached_chat.js";
import { type Server, THREADS } from "./detached_server.js";

/** The second run's probe page: the recorded shape, naming the run `secondTurnReplay` replays. */
export const SERVER_RUN_PAGE = { ...recorded.probeRunning.body, thread_id: "t4", run_id: "r7" };

/** The recorded row of a thread parked on an approval, as `threadId`. */
export function parkedRow(threadId: string): Record<string, unknown> {
  const row = listedRows.listed.body.threads.find((listed) => listed.thread_id === "t-approve");
  return { ...row, thread_id: threadId };
}

/** Park `t4` on an approval: its row, its run log page and the turn its store now holds. */
export function parkOnApproval(server: Server): Record<string, unknown> {
  const row = parkedRow("t4");
  server.listing = [row];
  server.running.add("t4");
  server.pages.set("t4", { ...recorded.probeParked.body, thread_id: "t4", run_id: "r3" });
  server.stored.set("t4", [...(server.stored.get("t4") ?? []), ...listedRows.approvalHistory]);
  return row;
}

export function listRow(server: Server, row: unknown, etag: string): void {
  server.threadList?.push(`id: "${etag}"\ndata: ${JSON.stringify({ threads: [row] })}\n\n`);
}

/** A run the server started on `t4` and ended before anyone looked: its page, and what it stored. */
export function endServerRun(server: Server, runId = "r7", text = "The report is in"): void {
  server.running.add("t4");
  server.pages.set("t4", { ...recorded.probeIdle.body, thread_id: "t4", run_id: runId });
  server.stored.set("t4", [
    ...(server.stored.get("t4") ?? []),
    { id: `m-${runId}`, role: "assistant", content: text },
  ]);
}

/** The recorded row of a thread at rest, as `t4`, last written at second `at`. */
export function idleRow(at: number): Record<string, unknown> {
  const row = listedRows.listed.body.threads.find((listed) => listed.thread_id === "t-read");
  return { ...row, thread_id: "t4", updated_at: `2026-01-01T00:00:0${at}.000000+00:00` };
}

/** How many times `t4` was loaded from the store. */
export function loads(server: Server): number {
  return server.calls.filter((call) => call.url === `${THREADS}t4/`).length;
}

export function approveButton(el: AgUiChat): HTMLButtonElement | null {
  return shadow(el).querySelector<HTMLButtonElement>(
    '[data-tool-name="delete_invoice"] .approval-btn--approve',
  );
}

export function answers(el: AgUiChat): number {
  return transcriptText(el).split("partial answer and the rest").length - 1;
}

export async function poll(): Promise<void> {
  await vi.advanceTimersByTimeAsync(5000);
  await settle();
}

export function count(el: AgUiChat, text: string): number {
  return transcriptText(el).split(text).length - 1;
}

export function screen(el: AgUiChat): string {
  return shadow(el).querySelector(".messages")?.innerHTML ?? "";
}

export async function check(): Promise<void> {
  void document.querySelector<AgUiChat>(ELEMENT_TAG)?.checkRuns();
  await settle();
}

/** Every end of a run the chat reports from now on. */
export function finishes(el: AgUiChat): RunFinishedDetail[] {
  const heard: RunFinishedDetail[] = [];
  el.addEventListener(RUN_FINISHED_EVENT, (event) =>
    heard.push((event as CustomEvent<RunFinishedDetail>).detail),
  );
  return heard;
}
