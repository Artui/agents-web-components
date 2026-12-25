import type { ArgumentDisplays } from "../../tools/parse_argument_displays.js";
import { prettifyToolName } from "./prettify_tool_name.js";

/**
 * Each key's label: its title, else its prettified name. A label made from a key that is blank or
 * that another row also has gives way to the key as JSON writes it. A title stays as it is.
 *
 * `written` rewrites a key before it is prettified, and a key written as JSON.
 */
export function labelKeys(
  keys: readonly string[],
  displays: ArgumentDisplays | undefined,
  written: (text: string) => string,
): ReadonlyMap<string, string> {
  const labels = new Map<string, string>();
  const untitled = new Set<string>();
  for (const key of keys) {
    const title = displays?.get(key)?.title;
    if (title === undefined) {
      untitled.add(key);
    }
    labels.set(key, title ?? prettifyToolName(written(key)));
  }
  // Again after a change: another key can be spelled like the JSON one now reads.
  let changed = true;
  while (changed) {
    changed = false;
    const seen = new Set<string>();
    const shared = new Set<string>();
    for (const label of labels.values()) {
      (seen.has(label) ? shared : seen).add(label);
    }
    for (const key of untitled) {
      const label = labels.get(key) as string;
      if (label.trim() === "" || shared.has(label)) {
        labels.set(key, written(JSON.stringify(key)));
        untitled.delete(key);
        changed = true;
      }
    }
  }
  return labels;
}
