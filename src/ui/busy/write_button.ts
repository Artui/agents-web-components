import type { BusyButton } from "./busy_button.js";

/** A button of something that takes one write at a time. */
export interface WriteButton<K extends string> {
  readonly button: BusyButton;
  /** What it writes; `null` for one that writes nothing itself. */
  readonly sends: K | null;
  /** The writes it waits for, where that is not every one. */
  readonly waitsFor?: readonly K[];
}
