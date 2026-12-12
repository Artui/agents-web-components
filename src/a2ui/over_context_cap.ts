/**
 * What is wrong with posting `catalog` to a server whose capabilities document
 * says `cap`, or `null` when it fits or the server states no usable cap. Counted
 * in code points, as the contract states the cap.
 */
export function overContextCap(catalog: string, cap: unknown): string | null {
  if (!Number.isInteger(cap) || (cap as number) < 1) {
    return null;
  }
  const size = [...catalog].length;
  return size <= (cap as number)
    ? null
    : `registerA2ui: the A2UI catalog is ${size} characters and the server shows the agent at most ` +
        `${cap} of client context (maxContextChars), so the agent reads it cut short. Post fewer or ` +
        "shorter component schemas, or raise the server's cap.";
}
