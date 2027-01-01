import { busyLine } from "./busy_line.js";

/** How long a load takes before it is worth a line: a faster one would only flash it. */
const LATE_MS = 300;

/**
 * Say `text` at the end of `place`, as {@link busyLine} does, once a load has taken a moment.
 * Call what it returns when the load ends: it takes the line away, or keeps it from being drawn.
 * `shown` runs as the line is drawn, for a `place` that is itself shown only then.
 */
export function showLate(place: HTMLElement, text: string, shown?: () => void): () => void {
  const line = busyLine(text);
  const timer = setTimeout(() => {
    place.append(line);
    shown?.();
  }, LATE_MS);
  return () => {
    clearTimeout(timer);
    line.remove();
  };
}
