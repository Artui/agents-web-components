/** The detents a sheet rests at when the host sets none, or sets something that is not a list of them. */
const DEFAULT_DETENTS: readonly number[] = Object.freeze([0.6, 1]);

/**
 * The heights a bottom sheet rests at, as fractions of its full height: each in
 * (0, 1], split on spaces or commas, sorted ascending and deduplicated.
 *
 * One bad token makes the whole value invalid rather than being dropped, so a
 * typo shows as the default shape instead of as a sheet with a detent missing.
 * Only 1 is modal, and it is not added when absent: a host may want a sheet
 * that never covers the page.
 */
export function parseSheetDetents(raw: string | null): number[] {
  const tokens = raw?.trim().split(/[\s,]+/) ?? [];
  const values = tokens.map((token) => (token === "" ? Number.NaN : Number(token)));
  if (values.length === 0 || values.some((value) => !(value > 0 && value <= 1))) {
    return [...DEFAULT_DETENTS];
  }
  return [...new Set(values)].sort((a, b) => a - b);
}
