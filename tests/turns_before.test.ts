import type { Message } from "@ag-ui/core";
import { describe, expect, it } from "vitest";
import { turnsBefore } from "../src/core/turns_before.js";

const said = (id: string): Message => ({ id, role: "user", content: id });
const ids = (messages: readonly Message[]) => messages.map((message) => message.id);

describe("turnsBefore", () => {
  const stored = [said("a"), said("b"), said("c")];

  it("gives what the conversation holds ahead of the turns sent from here", () => {
    expect(ids(turnsBefore(stored, [said("c"), said("d")]))).toEqual(["a", "b"]);
  });

  it("gives all of it when it holds none of them yet", () => {
    expect(ids(turnsBefore(stored, [said("d")]))).toEqual(["a", "b", "c"]);
    expect(ids(turnsBefore(stored, []))).toEqual(["a", "b", "c"]);
  });

  it("gives nothing when it begins with them", () => {
    expect(turnsBefore(stored, stored)).toEqual([]);
  });
});
