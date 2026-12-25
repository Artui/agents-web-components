import type { Message } from "@ag-ui/core";
import { describe, expect, it } from "vitest";
import { MissedCalls } from "../src/core/missed_calls.js";
import { ToldCalls } from "../src/core/told_calls.js";

function calls(): MissedCalls {
  return new MissedCalls(
    new ToldCalls(
      () => null,
      () => undefined,
    ),
  );
}

function asks(text = "Go on"): Message {
  return { id: `u-${text}`, role: "user", content: text };
}

/** A message that made the call `id` of the tool `name`. */
function made(id: string, name = `tool_${id}`, args = "{}"): Message {
  return {
    id: `a-${id}`,
    role: "assistant",
    toolCalls: [{ id, type: "function", function: { name, arguments: args } }],
  };
}

function answered(id: string, outcome?: string): Message {
  const metadata = outcome === undefined ? {} : { metadata: { outcome } };
  return { id: `r-${id}`, role: "tool", toolCallId: id, content: "done", ...metadata } as Message;
}

function ids(missed: readonly { readonly id: string }[]): string[] {
  return missed.map(({ id }) => id);
}

describe("MissedCalls", () => {
  it("takes the calls that ran, once each, in the thread's order", () => {
    const missed = calls();
    const messages = [asks(), made("c2"), answered("c2"), made("c1"), answered("c1"), made("c3")];

    expect(missed.take("t1", messages)).toEqual([
      { id: "c2", name: "tool_c2" },
      { id: "c1", name: "tool_c1" },
    ]);
    expect(missed.take("t1", messages)).toEqual([]);
    expect(ids(missed.take("t1", [...messages, answered("c3")]))).toEqual(["c3"]);
  });

  it.each(["denied", "interrupted"])("takes no call whose answer says %s", (outcome) => {
    expect(calls().take("t1", [made("c1"), answered("c1", outcome)])).toEqual([]);
  });

  it("takes a call whose answer says it failed, which may have written something", () => {
    expect(ids(calls().take("t1", [made("c1"), answered("c1", "failed")]))).toEqual(["c1"]);
  });

  it("takes no skill load", () => {
    const load = made("c1", "load_capability", '{"id":"invoices"}');

    expect(calls().take("t1", [load, answered("c1")])).toEqual([]);
  });

  it("takes a call whose arguments cannot be read", () => {
    const messages = [made("c1", "load_capability", "{"), answered("c1")];

    expect(ids(calls().take("t1", messages))).toEqual(["c1"]);
  });

  it.each([
    ["no list of calls", { toolCalls: "c1" }],
    ["an empty entry", { toolCalls: [null] }],
    ["an entry with no function", { toolCalls: [{ id: "c1" }] }],
    ["an entry with no id", { toolCalls: [{ function: { name: "add_note" } }] }],
    ["a name that is not text", { toolCalls: [{ id: "c1", function: { name: 1 } }] }],
  ])("reads past %s in a stored message", (_, stored) => {
    const message = { id: "a1", role: "assistant", ...stored } as unknown as Message;

    expect(calls().take("t1", [message, answered("c1")])).toEqual([]);
  });

  describe("opened", () => {
    const earlier = [asks("First"), made("c1"), answered("c1")];
    const messages = [...earlier, asks("Second"), made("c2"), answered("c2")];

    it("owes nothing for a thread whose last run is over", () => {
      const missed = calls();
      missed.opened(messages, false);

      expect(missed.take("t1", messages)).toEqual([]);
    });

    it("owes the last turn's calls while its run goes on", () => {
      const missed = calls();
      missed.opened(messages, true);

      expect(ids(missed.take("t1", messages))).toEqual(["c2"]);
    });

    it("owes every call of a thread with no turn of a person's while its run goes on", () => {
      const missed = calls();
      const woken = [made("c1"), answered("c1")];
      missed.opened(woken, true);

      expect(ids(missed.take("t1", woken))).toEqual(["c1"]);
    });

    it("goes by the first answer, and not by one with no messages", () => {
      const missed = calls();
      missed.opened([], false);
      missed.opened(earlier, false);
      missed.opened(messages, false);

      expect(ids(missed.take("t1", messages))).toEqual(["c2"]);
    });
  });

  it("owes nothing for calls it is told ran before, whenever that is learned", () => {
    const missed = calls();
    missed.opened([asks(), made("c1"), answered("c1")], false);
    missed.knew([made("c2"), answered("c2")]);

    const messages = [...["c1", "c2", "c3"].flatMap((id) => [made(id), answered(id)])];
    expect(ids(missed.take("t1", messages))).toEqual(["c3"]);
  });

  it("still owes a call streamed here, on a thread that was empty when it was opened", () => {
    const missed = calls();
    const messages = [asks(), made("c1"), answered("c1"), made("c2"), answered("c2")];
    missed.streams("c2");
    missed.opened(messages, false);

    expect(ids(missed.take("t1", messages))).toEqual(["c2"]);
  });

  it("does not take a call an event listed as run, and takes one it listed while open", () => {
    const missed = calls();
    const cut = [made("c1"), answered("c1"), made("c2")];
    missed.tell("t1", cut, new Set(["c1", "c2"]));

    expect(ids(missed.take("t1", [...cut, answered("c2")]))).toEqual(["c2"]);
  });

  it("takes a call that ran and that the event left out", () => {
    const missed = calls();
    const messages = [made("c1"), answered("c1")];
    missed.tell("t1", messages, new Set(["c2"]));

    expect(ids(missed.take("t1", messages))).toEqual(["c1"]);
  });

  it("names every call made, run or not", () => {
    expect(MissedCalls.idsIn([made("c1"), answered("c1"), made("c2")])).toEqual(["c1", "c2"]);
  });

  describe("ended", () => {
    const asked = [asks("First"), made("c1"), answered("c1"), made("c2"), made("c3")];

    it("leaves open the approvals of a run cut off before they ran, until its end is asked for", () => {
      const missed = calls();
      missed.asks(["c2", "c3"]);
      missed.ended([...asked, answered("c3")], true);

      expect(missed.leftOpen).toBe(true);
      expect(missed.endReported(asked)).toBe(true);
      expect(missed.leftOpen).toBe(false);
      expect(missed.endReported(asked)).toBe(false);
    });

    it.each([
      ["of a run that was not cut off", ["c2"], asked, false],
      ["that ran", ["c1"], asked, true],
    ] as const)("leaves open no approval %s", (_, callIds, messages, cut) => {
      const missed = calls();
      missed.asks(callIds);
      missed.ended(messages, cut);

      expect(missed.leftOpen).toBe(false);
    });

    it("does not take a later turn's run for the one it reported", () => {
      const missed = calls();
      missed.asks(["c2"]);
      missed.ended(asked, true);

      expect(missed.endReported([...asked, asks("Second"), made("c4")])).toBe(false);
      expect(missed.leftOpen).toBe(false);
    });
  });
});
