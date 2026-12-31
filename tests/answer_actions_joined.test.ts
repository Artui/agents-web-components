/** The rows of a run that is joined where it stands (`data-detach-runs`), which draws the turn again. */

import { describe, expect, it, vi } from "vitest";
import { answerRows } from "./helpers/answer_rows.js";
import { mount, settle, useDetachedChat } from "./helpers/detached_chat.js";
import { json, type Live, live, type Server } from "./helpers/detached_server.js";
import { says } from "./helpers/scripted_rounds.js";

useDetachedChat();

const RUN = { threadId: "t1", runId: "r1" };
/** What the run's turn had said before the round being joined, under an earlier exchange. */
const SO_FAR = [
  { id: "u0", role: "user", content: "Hello." },
  { id: "a0", role: "assistant", content: "Hi." },
  { id: "u1", role: "user", content: "Look it up." },
  { id: "a1", role: "assistant", content: "Looking." },
];

const wire = (events: readonly unknown[]): string =>
  events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("");

const OPENING = wire([
  { type: "RUN_STARTED", ...RUN },
  { type: "MESSAGES_SNAPSHOT", messages: SO_FAR },
]);
const REST = wire([...says("Found it."), { type: "RUN_FINISHED", ...RUN }]);

/** The run of `t1` goes on at the server, and the next look at its log joins it. */
function goesOn(server: Server): { readonly joined: () => Live } {
  let stream: Live | undefined;
  server.stored.set("t1", SO_FAR);
  server.running.add("t1");
  server.replays.push((init) => {
    stream = live(init, OPENING);
    return stream.response;
  });
  return { joined: () => stream as Live };
}

describe("the rows of a joined run", () => {
  it("wait for its end in its own turn, and are there at once in an earlier one", async () => {
    const { el, server } = mount();
    const { joined } = goesOn(server);
    await el.switchThread("t1");
    await settle();
    expect(el.running).toBe(true);
    expect(answerRows(el)).toEqual(["Hi. [retry] [copy]", "Looking."]);
    joined().push(REST);
    joined().end();
    await settle();

    expect(answerRows(el)).toEqual(["Hi. [copy]", "Looking. [copy]", "Found it. [retry] [copy]"]);
  });

  it("are held back from the turn a restore drew, before the replay says anything", async () => {
    const { el, server } = mount();
    let stream: Live | undefined;
    goesOn(server);
    server.stored.set("t1", [...SO_FAR, { id: "a2", role: "assistant", content: "Still." }]);
    server.replays.splice(0, 1, (init) => {
      stream = live(init, "");
      return stream.response;
    });
    await el.switchThread("t1");
    await settle();

    expect(el.running).toBe(true);
    expect(answerRows(el)).toEqual(["Hi. [copy]", "Looking.", "Still."]);
    // The run is over, and the replay ends it with no snapshot to draw the turn from.
    stream?.push(
      wire([
        { type: "RUN_STARTED", ...RUN },
        { type: "RUN_FINISHED", ...RUN },
      ]),
    );
    stream?.end();
    await settle();
    expect(answerRows(el)).toEqual(["Hi. [copy]", "Looking. [copy]", "Still. [retry] [copy]"]);
  });

  it("are all there when the join of that run fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { el, server } = mount();
    goesOn(server);
    server.replays.splice(0, 1, () => json(500, {}));
    await el.switchThread("t1");
    await settle();

    expect(el.running).toBe(false);
    expect(answerRows(el).slice(0, 2)).toEqual(["Hi. [copy]", "Looking. [copy]"]);
  });

  it("are each there once when its thread was left and opened again", async () => {
    const { el, server } = mount();
    goesOn(server);
    await el.switchThread("t1");
    await settle();
    await el.switchThread("t2");
    await settle();
    expect(answerRows(el)).toEqual([]);
    const { joined } = goesOn(server);
    await el.switchThread("t1");
    await settle();
    joined().push(REST);
    joined().end();
    await settle();

    expect(answerRows(el)).toEqual(["Hi. [copy]", "Looking. [copy]", "Found it. [retry] [copy]"]);
  });
});
