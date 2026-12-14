/** A JSON Pointer's tokens (RFC 6901), `/` being the root as `""` is, as the data model reads them. */
export function pointerTokens(pointer: string): readonly string[] {
  const path = pointer.replace(/^\//, "");
  return path === ""
    ? []
    : path.split("/").map((token) => token.replaceAll("~1", "/").replaceAll("~0", "~"));
}
