import { type ArgumentDisplays, parseArgumentDisplays } from "./parse_argument_displays.js";
import { parseResultDisplay, type ResultDisplay } from "./parse_result_display.js";

/**
 * One entry in the server-tool catalog served by django-ag-ui's `tools/`
 * endpoint and fetched via the `data-tools-url` attribute.
 */
export interface ToolCatalogEntry {
  /** The tool's wire name (matches the name in `TOOL_CALL_START`). */
  readonly name: string;
  /** A friendly card label for the tool. */
  readonly summary: string;
  /**
   * A label with `{name}` placeholders, filled from the call's top-level
   * arguments (the wire's `summary_template`). The card shows `summary` when
   * any placeholder cannot be filled.
   */
  readonly summaryTemplate?: string;
  /** Optional longer blurb (e.g. for a tooltip). */
  readonly description?: string;
  /**
   * How each argument reads to a person (the wire's `arguments` projection):
   * its title, format, enum labels and hidden flag.
   */
  readonly arguments?: ArgumentDisplays;
  /**
   * How the tool's result reads (the wire's `result`): the payload key its rows
   * sit under and each field's role, so the card draws a list as titled rows.
   */
  readonly result?: ResultDisplay;
}

/**
 * Parse a fetched tool catalog into a `name → entry` map, skipping any entry
 * that isn't a `{ name: string, summary: string }` object. Tolerant by design:
 * a malformed payload yields an empty map rather than throwing, and an
 * optional field of the wrong type costs that field rather than the entry.
 * Whole entries are kept, so a consumer can reach `description`,
 * `summaryTemplate` (read off the wire's `summary_template`), `arguments` and
 * `result`, whose malformed properties cost only themselves.
 */
export function parseToolCatalog(data: unknown): Record<string, ToolCatalogEntry> {
  const out: Record<string, ToolCatalogEntry> = {};
  if (!Array.isArray(data)) {
    return out;
  }
  for (const entry of data) {
    if (entry === null || typeof entry !== "object") {
      continue;
    }
    const record = entry as Record<string, unknown>;
    const name = record["name"];
    const summary = record["summary"];
    const description = record["description"];
    const template = record["summary_template"];
    const argumentDisplays = parseArgumentDisplays(record["arguments"]);
    const result = parseResultDisplay(record["result"]);
    if (typeof name === "string" && typeof summary === "string") {
      // `exactOptionalPropertyTypes`: absent is not the same type as present-as-undefined.
      out[name] = {
        name,
        summary,
        ...(typeof template === "string" ? { summaryTemplate: template } : {}),
        ...(typeof description === "string" ? { description } : {}),
        ...(argumentDisplays === undefined ? {} : { arguments: argumentDisplays }),
        ...(result === undefined ? {} : { result }),
      };
    }
  }
  return out;
}
