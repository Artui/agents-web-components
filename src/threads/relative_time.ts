import type { ThreadsStrings } from "./types.js";

type RelativeStrings = Pick<
  ThreadsStrings,
  "justNow" | "minutesAgo" | "hoursAgo" | "daysAgo" | "weeksAgo"
>;

/** The chat's locale-neutral relative time, from the list's own strings so this entry needs no chat table. */
export function threadsRelativeTime(
  timestamp: number,
  strings: RelativeStrings,
  now: number = Date.now(),
): string {
  const seconds = Math.round((now - timestamp) / 1000);
  if (!Number.isFinite(seconds) || seconds < 60) {
    return strings.justNow;
  }
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) {
    return fill(strings.minutesAgo, minutes);
  }
  const hours = Math.round(minutes / 60);
  if (hours < 24) {
    return fill(strings.hoursAgo, hours);
  }
  const days = Math.round(hours / 24);
  return days < 7 ? fill(strings.daysAgo, days) : fill(strings.weeksAgo, Math.round(days / 7));
}

function fill(template: string, n: number): string {
  return template.replace(/\{n\}/g, () => String(n));
}
