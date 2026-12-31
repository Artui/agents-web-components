import type { Message } from "@ag-ui/core";
import { describe, expect, it } from "vitest";
import { ContinueOffers } from "../src/core/continue_offers.js";
import type { ContinueRecord } from "../src/core/conversation_store.js";
import { keptContinue } from "../src/ui/history/kept_continue.js";
import { calls } from "./helpers/reloaded_chat.js";

const result = (id: string): Message => ({
  id: `r-${id}`,
  role: "tool",
  toolCallId: id,
  content: "filled",
});
const says = (id: string): Message => ({ id, role: "assistant", content: "Half" });
const asks: Message = { id: "u1", role: "user", content: "Fill it." };
const error = { message: "Broke." };

/** What is kept once a run over `messages` has ended so, the last request having carried `sent` of them. */
function left(
  messages: readonly Message[],
  ending: ContinueRecord["ending"],
  sent?: number,
): ContinueRecord {
  let held = messages.slice(0, sent);
  let record: ContinueRecord | null = null;
  const offers = new ContinueOffers(
    () => held,
    (kept) => {
      record = kept;
    },
  );
  if (sent !== undefined) {
    offers.requested();
  }
  held = [...messages];
  offers.left(ending);
  return record as unknown as ContinueRecord;
}

const kept = ({ results }: ContinueRecord): string[] => results.map(({ toolCallId }) => toolCallId);

describe("what a run leaves to go on from", () => {
  const twice = [asks, calls("c1"), result("c1"), calls("c2"), result("c2")];

  it("is the last round's results at the limit, and no earlier round's", () => {
    const messages = [...twice, calls("c3"), calls("c4"), result("c3"), result("c4")];
    const record = left(messages, { limit: 3 }, twice.length);
    expect(kept(record)).toEqual(["c3", "c4"]);
    expect(record.turn).toEqual(["asks-c3", "asks-c4"]);
  });

  it("is what a failed run was sent last, and what it added", () => {
    const messages = [...twice, calls("s1"), result("s1"), says("a1")];
    const record = left(messages, { error }, twice.length);
    expect(kept(record)).toEqual(["c2", "s1"]);
    expect(record.turn).toEqual(["asks-c2", "asks-s1", "a1"]);
  });

  it("is the last results there are for a run that failed before any request", () => {
    expect(kept(left([...twice, says("a1")], { error }))).toEqual(["c2"]);
  });

  it("has nothing of a sub-agent's in it", () => {
    const own = [calls("n1"), result("n1")].map((message) => ({
      ...message,
      subagentRunId: "sub",
    }));
    const record = left([...twice, ...own], { limit: 2 });
    expect(kept(record)).toEqual(["c2"]);
    expect(record.turn).toEqual(["asks-c2"]);
    expect(keptContinue(record, [...twice, ...own])).toEqual(record);
  });
});

describe("whether a history still ends at that turn", () => {
  const turn = [asks, calls("s1"), result("s1"), calls("c1"), result("c1"), says("a1")];
  const record = left(turn, { error }, 3);

  it.each([
    ["whole", turn],
    ["without the results", turn.filter(({ role }) => role !== "tool")],
    ["short of the last calls", turn.slice(0, 2)],
  ])("does, %s", (_, messages) => {
    expect(keptContinue(record, messages)).toEqual(record);
  });

  it.each([
    ["with a later question", [...turn, { ...asks, id: "u2" }]],
    ["with a later answer", [...turn, says("a2")]],
    ["with a later round", [...turn, calls("c9"), result("c9")]],
    ["without the calls", [asks]],
    ["compacted to the half answer, its calls gone", [asks, says("a1")]],
    ["with none of it", []],
  ])("does not, %s", (_, messages) => {
    expect(keptContinue(record, messages)).toBeNull();
  });
});
