import type { Message } from "@ag-ui/core";
import { describe, expect, it } from "vitest";
import { type MentionRef, messageMentions } from "../src/core/mention.js";

const ANA: MentionRef = { id: "42", kind: "person", label: "Ana Silva", text: "@Ana Silva" };

const carrying = (metadata?: unknown): Message =>
  ({ id: "u1", role: "user", content: "Ask @Ana Silva", metadata }) as Message;

describe("messageMentions", () => {
  it("reads the references, with any further key a server keeps on one", () => {
    const more = { ...ANA, extra: true };
    expect(messageMentions(carrying({ mentions: [ANA, more] }))).toEqual([ANA, more]);
  });

  it.each([
    ["no metadata", undefined],
    ["null metadata", null],
    ["text for metadata", "mentions"],
    ["no mentions", {}],
    ["null mentions", { mentions: null }],
    ["one reference outside a list", { mentions: ANA }],
  ])("reads none from %s", (_, metadata) => {
    expect(messageMentions(carrying(metadata))).toEqual([]);
  });

  it.each(["id", "kind", "label", "text"])("drops an entry whose %s is not a string", (key) => {
    const { [key]: _, ...without } = { ...ANA } as Record<string, unknown>;
    const refs = [null, "x", without, { ...ANA, [key]: 42 }, ANA];
    expect(messageMentions(carrying({ mentions: refs }))).toEqual([ANA]);
  });
});
