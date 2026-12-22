import type { AttachmentRef } from "./attachment.js";
import type { MentionRef } from "./mention.js";

/** What a message carries beside its text, for `AgUiChat.sendMessage` and `AgUiClient.send`. */
export interface SendMessageOptions {
  /** Durable refs of the files attached to the message. */
  readonly attachments?: readonly AttachmentRef[];
  /** What the message mentions. One whose `text` is not in the content is not sent. */
  readonly mentions?: readonly MentionRef[];
}
