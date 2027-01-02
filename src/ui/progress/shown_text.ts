/** `value` off the wire as one line of text, `null` where it is not a string or is blank. */
export function shownText(value: unknown): string | null {
  const line = typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
  return line === "" ? null : line;
}
