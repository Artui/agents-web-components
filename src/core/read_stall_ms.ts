/**
 * An element's `data-stall-seconds` in milliseconds, capped at the longest
 * timer; `undefined` unless the attribute is a positive number.
 */
export function readStallMs(element: Element): number | undefined {
  const seconds = Number(element.getAttribute("data-stall-seconds"));
  return seconds > 0 ? Math.min(seconds * 1000, 2 ** 31 - 1) : undefined;
}
