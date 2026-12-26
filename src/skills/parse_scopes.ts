/** A list of scopes from the wire, or `null` when there is none or it holds anything but text. */
export function parseScopes(value: unknown): readonly string[] | null {
  return Array.isArray(value) && value.every((scope) => typeof scope === "string") ? value : null;
}
