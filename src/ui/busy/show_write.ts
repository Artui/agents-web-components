import type { WriteButton } from "./write_button.js";

/** Draw `buttons` while `now` is written: the one that sent it is busy, and the others wait. */
export function showWrite<K extends string>(
  buttons: readonly WriteButton<K>[],
  now: K | undefined,
): void {
  for (const { button, sends, waitsFor } of buttons) {
    button.busy = sends === now;
    button.waiting = now !== undefined && (waitsFor?.includes(now) ?? true);
  }
}
