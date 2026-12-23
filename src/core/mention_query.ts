import type { MentionTrigger } from "./mention_trigger.js";

/** What stands before the caret when a person is typing a mention. */
export interface MentionQuery {
  readonly trigger: MentionTrigger;
  /** Where the trigger's character is in the text. */
  readonly start: number;
  /** What follows it, up to the caret. */
  readonly text: string;
}
