import type { Message } from "@ag-ui/core";

/**
 * A reference to one thing a user message names: a person under `@`, say.
 *
 * The mentions contract's reference (`docs/contract/mentions.md`). It is a
 * claim from the browser: the server resolves the id again on every run.
 */
export interface MentionRef {
  /** The thing's id, unique within its {@link kind}. */
  readonly id: string;
  /** The server's own word for what the id names. */
  readonly kind: string;
  /** The thing's name, as the person saw it when they chose it. */
  readonly label: string;
  /** Exactly what stands in the message's content for this mention. */
  readonly text: string;
}

/**
 * The mentions a user message carries, from `metadata.mentions`.
 *
 * Storage is untrusted, so malformed entries are dropped here and anything but
 * a list reads as none: the message then draws as the plain text it is.
 */
export function messageMentions(message: Message): readonly MentionRef[] {
  const metadata = Object((message as { metadata?: unknown }).metadata) as Record<string, unknown>;
  const refs = metadata["mentions"];
  return Array.isArray(refs) ? refs.filter(isMentionRef) : [];
}

/** Whether an unknown value is a structurally valid {@link MentionRef}. */
function isMentionRef(value: unknown): value is MentionRef {
  const ref = Object(value) as Record<string, unknown>;
  return ["id", "kind", "label", "text"].every((key) => typeof ref[key] === "string");
}
