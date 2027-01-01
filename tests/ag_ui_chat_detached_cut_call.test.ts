/** A call cut off while it was written, whose run is joined again (`data-detach-runs`). */

import { describe, expect, it } from "vitest";
import recorded from "./fixtures/detached_runs.json";
import {
  mount,
  quietAgentErrors,
  settle,
  shadow,
  useDetachedChat,
} from "./helpers/detached_chat.js";
import { json, sse } from "./helpers/detached_server.js";

useDetachedChat();

const RUN = { threadId: "t1", runId: "r1" };
const STARTED = { type: "RUN_STARTED", ...RUN };
const START = { type: "TOOL_CALL_START", toolCallId: "c1", toolCallName: "book_room" };
const writes = (delta: string): unknown => ({ type: "TOOL_CALL_ARGS", toolCallId: "c1", delta });

const body = (events: readonly unknown[]): string =>
  events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("");

/** The whole run as the server replays it, with no snapshot ahead of it. */
const REPLAY = body([
  STARTED,
  START,
  writes('{"room":'),
  writes('"Blue"}'),
  { type: "TOOL_CALL_END", toolCallId: "c1" },
  { type: "TOOL_CALL_RESULT", toolCallId: "c1", messageId: "m1", content: "Booked" },
  { type: "RUN_FINISHED", ...RUN },
]);

describe("a call cut off while it was written, once its run is joined again", () => {
  it.each(["full", "grouped"])("has its arguments and result, where it was (%s)", async (mode) => {
    quietAgentErrors();
    const { el, server } = mount({ "data-detach-runs": "", "data-tool-display": mode });
    await el.switchThread("t1");
    server.starts.push(
      () => sse(body([STARTED, START, writes('{"room":')])),
      () => json(409, recorded.busyStart.body),
    );
    server.replays.push(() => sse(REPLAY));
    await el.sendMessage("Book the blue room.");
    await settle();
    const all = (selector: string): HTMLElement[] => [
      ...shadow(el).querySelectorAll<HTMLElement>(selector),
    ];
    expect(all(".tool-call")[0]?.getAttribute("data-status")).toBe("interrupted");

    await el.sendMessage("Did it work?");
    await settle();

    const cards = all(".tool-call");
    expect(cards).toHaveLength(1);
    const card = cards[0] as HTMLElement;
    expect(card.getAttribute("data-status")).toBe("done");
    expect(card.querySelector(".tool-call-section--args")?.textContent).toContain("Blue");
    expect(card.querySelector(".tool-call-section--result")?.textContent).toContain("Booked");
    const later = all(".message--user")[1] as HTMLElement;
    expect(card.compareDocumentPosition(later)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    const groups = all(".tool-group");
    expect(groups.map((group) => group.getAttribute("data-state"))).toEqual(
      mode === "grouped" ? ["done"] : [],
    );
    expect(all(".tool-group-note")).toHaveLength(0);
  });
});
