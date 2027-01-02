import type { NamedAgent } from "./types.js";

/** What to call an agent on screen: the server's wording, else its name, else its handle. */
export function shownName({ shownName: worded, name, handle }: NamedAgent): string {
  return [worded, name].find((text) => text !== undefined && text.trim() !== "") ?? handle;
}
