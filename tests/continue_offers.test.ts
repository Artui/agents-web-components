import type { Message } from "@ag-ui/core";
import { describe, expect, it } from "vitest";
import { ContinueOffers } from "../src/core/continue_offers.js";
import type { ContinueRecord } from "../src/core/conversation_store.js";
import type { RoundStop } from "../src/core/remote_conversation_store.js";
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
    () => Promise.resolve(true),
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

describe("what the server is told of a run at the limit", () => {
  const outcome = (id: string, word: string): Message => ({
    ...result(id),
    metadata: { outcome: word, answered_by: "person" },
  });
  const round = [asks, calls("c1"), calls("c2"), calls("c3"), result("c1")];

  /** What is told of a run over `messages`, whose start the server gave as `runId`. */
  function told(messages: readonly Message[], runId?: string): RoundStop[] {
    const stops: RoundStop[] = [];
    const tell = (stop: RoundStop): Promise<boolean> => {
      stops.push(stop);
      return Promise.resolve(true);
    };
    const offers = new ContinueOffers(
      () => messages,
      () => {},
      tell,
    );
    offers.started(runId);
    offers.left({ limit: 3 }, new Set(["c2"]));
    return stops;
  }

  it("is the page's own results, each with how its call ended unless it went well", () => {
    const messages = [...round, outcome("c2", "success"), outcome("c3", "failed")];
    expect(told(messages, "r1")).toEqual([
      { runId: "r1", limit: 3, results: [result("c1"), { ...result("c3"), error: "failed" }] },
    ]);
    const odd = { ...result("c4"), metadata: { outcome: 7 } } as unknown as Message;
    expect(told([...round, outcome("c3", "success"), odd], "r1")[0]?.results).toStrictEqual([
      result("c1"),
      result("c3"),
      result("c4"),
    ]);
  });

  it("is nothing for a run whose start was not heard, which has no id to name", () => {
    expect(told(round)).toEqual([]);
  });

  it("is told again after a later run's stop, whatever comes late to the earlier one", async () => {
    const answers: ((answered: boolean) => void)[] = [];
    const runs: string[] = [];
    const offers = new ContinueOffers(
      () => round,
      () => {},
      ({ runId }) => {
        runs.push(runId);
        return new Promise((resolve) => answers.push(resolve));
      },
    );
    for (const run of ["r1", "r2"]) {
      offers.started(run);
      offers.left({ limit: 3 });
    }
    answers[0]?.(true);
    await Promise.resolve();
    offers.left({ error });
    expect(runs).toEqual(["r1", "r2", "r2"]);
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
