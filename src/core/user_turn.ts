import type { AttachmentRef } from "./attachment.js";
import type { MentionRef } from "./mention.js";
import type { SendMessageOptions } from "./send_message_options.js";
import { standingMentions } from "./standing_mentions.js";

/** One turn of the user's: its text, and what rides in the message's `metadata`. */
export interface UserTurn {
  readonly content: string;
  readonly attachments: readonly AttachmentRef[];
  readonly mentions: readonly MentionRef[];
  /** The message's id, when who asked for the run chose it. */
  readonly id?: string;
  /** How many files were still uploading when it was sent, and so did not go with it. */
  readonly leftUploading?: number;
}

/**
 * The turn a send was asked for, its second argument being the attachments
 * alone or the options that also hold the mentions. Only the mentions whose
 * text stands in `content` are kept.
 */
export function userTurn(
  content: string,
  carried: readonly AttachmentRef[] | SendMessageOptions,
): UserTurn {
  const { attachments = [], mentions = [] } = Array.isArray(carried)
    ? { attachments: carried as readonly AttachmentRef[] }
    : (carried as SendMessageOptions);
  return { content, attachments, mentions: standingMentions(content, mentions) };
}
