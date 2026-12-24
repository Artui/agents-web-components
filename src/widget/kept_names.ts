/**
 * Which of `known` an attribute's `value` keeps on paper: none for `"false"`, and
 * `null`, which is all of it, for no value and for one that names none of them.
 */
export function keptNames<Name extends string>(
  value: string | null,
  known: readonly Name[],
): ReadonlySet<Name> | null {
  const names = value?.split(/\s+/) ?? [];
  const kept = known.filter((name) => names.includes(name));
  return kept.length > 0 || value === "false" ? new Set(kept) : null;
}
