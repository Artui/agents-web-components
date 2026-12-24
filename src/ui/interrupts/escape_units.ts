/** `found` as the JSON escape of each of its UTF-16 units. */
export function escapeUnits(found: string): string {
  return found
    .split("")
    .map((unit) => String.raw`\u`.concat(unit.charCodeAt(0).toString(16).padStart(4, "0")))
    .join("");
}
