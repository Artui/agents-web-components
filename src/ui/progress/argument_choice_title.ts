import type { ArgumentDisplay } from "../../tools/parse_argument_displays.js";

/** The label of the choice whose constant is strictly `value`, or undefined when none matches. */
export function argumentChoiceTitle(
  display: ArgumentDisplay | undefined,
  value: unknown,
): string | undefined {
  return display?.choices?.find((choice) => choice.const === value)?.title;
}
