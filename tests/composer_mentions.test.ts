import { describe, expect, it } from "vitest";
import type { MentionRef } from "../src/core/mention.js";
import { ComposerMentions } from "../src/ui/composer/composer_mentions.js";

const ANA: MentionRef = { id: "42", kind: "person", label: "Ana Silva", text: "@Ana Silva" };
const OTHER: MentionRef = { ...ANA, id: "43" };

describe("ComposerMentions", () => {
  it("lets go of a choice deleted before another with the same text is made", () => {
    const mentions = new ComposerMentions();
    mentions.add(ANA, "Ask ");
    mentions.add(OTHER, "Ask ");
    expect(mentions.standing("Ask @Ana Silva")).toEqual([OTHER]);
  });

  it("holds two with the same text while the first still stands", () => {
    const mentions = new ComposerMentions();
    mentions.add(ANA, "");
    mentions.add(OTHER, "@Ana Silva and ");
    expect(mentions.standing("@Ana Silva and @Ana Silva")).toEqual([ANA, OTHER]);
  });
});
