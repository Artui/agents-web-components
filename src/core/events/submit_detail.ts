import type { AttachmentRef } from "../attachment.js";
import type { MentionRef } from "../mention.js";

/** `detail` shape of the {@link SUBMIT_EVENT} CustomEvent. */
export interface SubmitDetail {
  readonly content: string;
  /** Durable refs for the files attached to this message (empty when none). */
  readonly attachments: readonly AttachmentRef[];
  /** What this message mentions, as it is sent (empty when nothing). */
  readonly mentions: readonly MentionRef[];
}
