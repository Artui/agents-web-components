/**
 * A `data-poll-interval` in milliseconds; `undefined` unless it is a number of
 * seconds from 1 to 3600. Past the top, a timer's own limit would wrap to no
 * wait at all, and a value meant as milliseconds is most often there.
 */
export function readPollMs(value: string | null): number | undefined {
  const seconds = Number(value);
  return seconds >= 1 && seconds <= 3600 ? seconds * 1000 : undefined;
}
