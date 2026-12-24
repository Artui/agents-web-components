/** The `origin` django-spec-agents marks a woken thread's own line with. */
export const WAKE_ORIGIN = "wake";

/** The `metadata.origin` of a message no user wrote, or `null` when it names none. */
export function messageOrigin(metadata: unknown): string | null {
  const origin = (Object(metadata) as { origin?: unknown }).origin;
  return typeof origin === "string" ? origin : null;
}
