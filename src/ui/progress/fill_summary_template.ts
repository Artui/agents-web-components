import type { ArgumentDisplays } from "../../tools/parse_argument_displays.js";
import { argumentChoiceTitle } from "./argument_choice_title.js";

/** A placeholder as django-spec-agents reads one: anything between a brace pair, no brace inside. */
const PLACEHOLDER = /\{([^{}]*)\}/g;

/**
 * Fill a tool's `{name}` summary template from the call's top-level arguments,
 * or `null` when any placeholder cannot be filled.
 *
 * A placeholder fills only from an own argument that is a non-empty string, a
 * finite number or a boolean; a missing, empty, nested or non-scalar argument
 * makes the whole template unfillable, so a caller falls back to its static
 * label rather than showing a half-filled sentence. A stray brace outside a
 * placeholder is unfillable too, so literal braces never reach the label. The
 * result is plain text: a caller sets it as `textContent`, never as markup.
 *
 * With `displays`, a filled value that strictly equals a choice's constant
 * reads as that choice's non-blank title, as the readable arguments list draws
 * it; any other value fills as itself.
 */
export function fillSummaryTemplate(
  template: string,
  args: Readonly<Record<string, unknown>>,
  displays?: ArgumentDisplays,
): string | null {
  let unfillable = false;
  // The function form of replace: a string replacement would expand $& in a value.
  const filled = template.replace(PLACEHOLDER, (_match, name: string) => {
    const value = Object.hasOwn(args, name) ? args[name] : undefined;
    const text = scalarText(value);
    if (text === null) {
      unfillable = true;
      return "";
    }
    const title = argumentChoiceTitle(displays?.get(name), value);
    return title === undefined || title.trim() === "" ? text : title;
  });
  if (unfillable || /[{}]/.test(template.replace(PLACEHOLDER, ""))) {
    return null;
  }
  return filled;
}

function scalarText(value: unknown): string | null {
  if (typeof value === "string") {
    return value.trim() === "" ? null : value;
  }
  if (typeof value === "number") {
    return Number.isFinite(value) ? String(value) : null;
  }
  if (typeof value === "boolean") {
    return String(value);
  }
  return null;
}
