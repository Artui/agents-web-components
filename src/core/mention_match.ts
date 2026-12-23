/** One thing a search answered, which a person may mention. */
export interface MentionMatch {
  /** The thing's id, unique within its {@link kind}. */
  readonly id: string;
  /** The server's own word for what the id names. */
  readonly kind: string;
  readonly label: string;
  readonly description?: string;
}
