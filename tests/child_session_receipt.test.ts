import { describe, expect, it } from "vitest";
import { childSessionReceipt } from "../src/ui/progress/child_session_receipt.js";
import fixture from "./fixtures/delegate_to.json";
import {
  DELEGATE_RECEIPT_CONTENT,
  DELEGATE_REFUSAL_CONTENT,
  DELEGATE_THREAD_ID,
  DELEGATE_TO,
  RECEIPT_CONTENT,
  REFUSAL_CONTENT,
  START_SESSION,
} from "./helpers/child_session_fixture.js";

describe("childSessionReceipt", () => {
  it("reads the agent and thread off the producer's receipt", () => {
    expect(childSessionReceipt(START_SESSION, RECEIPT_CONTENT)).toEqual({
      agentId: "researcher",
      threadId: "child-thread-1",
      handle: null,
      shownName: null,
    });
  });

  it("reads the handle the work was given to", () => {
    const content = fixture.approvedForAnother.find((m) => m.role === "tool")?.content as string;
    expect(childSessionReceipt(DELEGATE_TO, content)).toEqual({
      agentId: "assistant",
      threadId: "child-1",
      handle: "writer",
      shownName: null,
    });
  });

  it.each([null, "", "  ", 7])("reads no handle off %j, and keeps the receipt", (handle) => {
    const content = JSON.stringify({ agent_id: "assistant", thread_id: "child-1", handle });
    expect(childSessionReceipt(DELEGATE_TO, content)).toEqual({
      agentId: "assistant",
      threadId: "child-1",
      handle: null,
      shownName: null,
    });
  });

  it("reads a delegate_to receipt of before it held a handle, whose run has no id yet", () => {
    expect(JSON.parse(DELEGATE_RECEIPT_CONTENT)).toHaveProperty("run_id", null);
    expect(childSessionReceipt(DELEGATE_TO, DELEGATE_RECEIPT_CONTENT)).toEqual({
      agentId: "assistant",
      threadId: DELEGATE_THREAD_ID,
      handle: null,
      shownName: null,
    });
  });

  it("reads the name of a named agent off the producer's receipt", () => {
    const content = fixture.named.stored.find((m) => m.role === "tool")?.content as string;
    expect(childSessionReceipt(DELEGATE_TO, content)).toEqual({
      agentId: "assistant",
      threadId: "child-1",
      handle: "weekly-report-7f3a",
      shownName: "Weekly report",
    });
  });

  it("reads nothing off another tool's result, or a card with no name", () => {
    expect(childSessionReceipt("list_tasks", RECEIPT_CONTENT)).toBeNull();
    expect(childSessionReceipt("child_start_session", RECEIPT_CONTENT)).toBeNull();
    expect(childSessionReceipt("child_delegate_to", DELEGATE_RECEIPT_CONTENT)).toBeNull();
    expect(childSessionReceipt(null, RECEIPT_CONTENT)).toBeNull();
  });

  it("reads nothing off a refusal", () => {
    expect(childSessionReceipt(START_SESSION, REFUSAL_CONTENT)).toBeNull();
    expect(childSessionReceipt(DELEGATE_TO, DELEGATE_REFUSAL_CONTENT)).toBeNull();
  });

  it("never throws on a result that is not a receipt", () => {
    for (const content of [
      "",
      "not json",
      "{",
      "123",
      '"child-thread-1"',
      "null",
      "[]",
      '{"agent_id":"researcher"}',
      '{"thread_id":"child-thread-1"}',
      '{"agent_id":7,"thread_id":"child-thread-1"}',
      '{"agent_id":"researcher","thread_id":7}',
      '{"agent_id":"researcher","thread_id":""}',
    ]) {
      expect(childSessionReceipt(START_SESSION, content)).toBeNull();
    }
  });
});
