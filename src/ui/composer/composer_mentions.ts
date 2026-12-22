import type { MentionRef } from "../../core/mention.js";
import { standingMentions } from "../../core/standing_mentions.js";

/**
 * The references chosen for the text in the composer.
 *
 * The field is a plain textarea, so they are held beside it, and what still
 * counts is read from the text when it is sent: see {@link standing}.
 */
export class ComposerMentions {
  #held: readonly MentionRef[] = [];

  /**
   * Hold `mention`, chosen while the composer held `text`, which does not have
   * the mention's own text yet. One deleted from `text` before this choice is
   * let go of: a second choice with the same text would otherwise bring it back.
   */
  add(mention: MentionRef, text: string): void {
    this.#held = [...standingMentions(text, this.#held), mention];
  }

  /** The held references whose text is still in `text`, in the order they were chosen. */
  standing(text: string): readonly MentionRef[] {
    return standingMentions(text, this.#held);
  }

  /** Hold exactly `mentions`, for text put in the composer with them, or none for text taken out. */
  replace(mentions: readonly MentionRef[]): void {
    this.#held = mentions;
  }
}
