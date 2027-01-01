/** One value kept out of the tab's storage, as it would be written there, and when it was given. */
interface HeldValue {
  readonly value: string;
  readonly at: number;
}

/**
 * What a chat may not write to the tab until it knows whether the server keeps its conversations,
 * held in the page's memory by the storage key it would be under.
 */
export interface HeldText {
  /** Whether what is written now is to be held. */
  readonly withholds: () => boolean;
  readonly values: Map<string, HeldValue>;
}
