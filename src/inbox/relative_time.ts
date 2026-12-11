import type { InboxStrings } from "./types.js";

type RelativeStrings = Pick<
  InboxStrings,
  "justNow" | "minutesAgo" | "hoursAgo" | "daysAgo" | "weeksAgo"
>;

/** A row's time from the inbox's own strings, cut as the thread list cuts it, so this entry needs no other. */
export function inboxRelativeTime(timestamp: number, strings: RelativeStrings): string {
  const seconds = Math.round((Date.now() - timestamp) / 1000);
  const minutes = Math.round(seconds / 60);
  const hours = Math.round(minutes / 60);
  const days = Math.round(hours / 24);
  const [template, n] = !(seconds >= 60)
    ? [strings.justNow, 0]
    : minutes < 60
      ? [strings.minutesAgo, minutes]
      : hours < 24
        ? [strings.hoursAgo, hours]
        : days < 7
          ? [strings.daysAgo, days]
          : [strings.weeksAgo, Math.round(days / 7)];
  return template.replace(/\{n\}/g, () => String(n));
}
