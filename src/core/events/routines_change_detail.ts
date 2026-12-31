/** What a person did to a routine that the server kept. */
export type RoutinesChange = "created" | "edited" | "paused" | "resumed" | "deleted";

/** `detail` shape of the {@link ROUTINES_CHANGE_EVENT} CustomEvent. */
export interface RoutinesChangeDetail {
  /** The routine that was written. */
  readonly id: string;
  /** What was done to it. Later versions may add one, so ignore a word you do not know. */
  readonly change: RoutinesChange;
}
