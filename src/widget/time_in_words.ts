/** A time in `locale`, else the browser's, and the viewer's zone, or as it was sent when it is no date. */
export function timeInWords(time: string, locale?: string): string {
  const date = new Date(time);
  return Number.isNaN(date.getTime())
    ? time
    : new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(date);
}
