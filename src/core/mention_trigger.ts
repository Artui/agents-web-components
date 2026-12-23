/** One trigger a server offers: the character that opens a search in the composer. */
export interface MentionTrigger {
  /** The word a search names the trigger by. */
  readonly name: string;
  /** The character itself, `@` or `#`, say. */
  readonly trigger: string;
  /** What the menu calls it. */
  readonly label: string;
}
