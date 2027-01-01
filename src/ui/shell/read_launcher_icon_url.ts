import { readUrl } from "../../core/read_url.js";

/**
 * The launcher's own image URL. `data-launcher-icon-url` lets the collapsed
 * button carry a different mark from the header's — a product logo reads at
 * 22px in a header bar but rarely at 26px in a circle — and falls back to the
 * header icon so a single `data-icon-url` still feeds both.
 */
export function readLauncherIconUrl(element: Element): string | null {
  return readUrl(element, "data-launcher-icon-url") ?? readUrl(element, "data-icon-url");
}
