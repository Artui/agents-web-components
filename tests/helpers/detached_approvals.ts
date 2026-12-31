/** A run parked on approvals, where it stands, and what the page hears of its calls. */

import { MISSED_CALLS_EVENT } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import type { MissedCallsDetail } from "../../src/core/events/missed_calls_detail.js";
import type { ToolRun } from "../../src/core/events/tool_run.js";
import resumed from "../fixtures/resumed_run.json";
import { shadow } from "./detached_chat.js";
import type { Server } from "./detached_server.js";

/** How the server said `t4` stood at one point of the recorded run that waits. */
export type Standing =
  typeof resumed.before | typeof resumed.parked | typeof resumed.running | typeof resumed.after;

/** From now on the server answers about `t4` as it did at `at`. */
export function stand(server: Server, at: Standing): void {
  server.running.add("t4");
  server.listing = [at.row];
  server.pages.set("t4", at.page.body);
  server.stored.set("t4", at.detail.body.messages);
}

/** `t4` once the resumed run waits in turn, on a call of its own: the recorded rows, renamed. */
export function parkedAgain(): Standing {
  const { row, page, detail } = JSON.parse(
    JSON.stringify(resumed.parked)
      .replaceAll("call-2", "call-9")
      .replaceAll("delete_invoice", "send_email")
      .replaceAll('"r7"', '"r8"'),
  ) as typeof resumed.parked;
  const { messages } = resumed.after.detail.body;
  const answered = messages.findIndex((message) => message.toolCallId === "call-2") + 1;
  const [asked] = detail.body.messages.slice(-1);
  return {
    row: { ...row, updated_at: "2026-01-01T00:00:02.000000+00:00" },
    page,
    detail: {
      ...detail,
      body: {
        ...detail.body,
        messages: [...messages.slice(0, answered), { ...asked, id: "id-8" }],
      },
    },
  } as Standing;
}

/** Every call the page is told of outside a run's end, by name and side, one list an event. */
export function missed(el: AgUiChat): MissedCallsDetail[] {
  const heard: MissedCallsDetail[] = [];
  el.addEventListener(MISSED_CALLS_EVENT, (event) =>
    heard.push((event as CustomEvent<MissedCallsDetail>).detail),
  );
  return heard;
}

export function names(heard: readonly { readonly tools: readonly ToolRun[] }[]): string[] {
  return heard.flatMap(({ tools }) => tools.map(({ name }) => name));
}

export function emailButton(el: AgUiChat): HTMLButtonElement | null {
  return shadow(el).querySelector<HTMLButtonElement>(
    '[data-tool-name="send_email"] .approval-btn--approve',
  );
}
