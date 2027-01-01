/** A form of the welcome, as `data-welcome` names it. */
export type WelcomeForm = "card" | "message";

/** The form `value` names, or `null` for an absent attribute and for a name there is no form of. */
export function welcomeForm(value: string | null): WelcomeForm | null {
  return value === "card" || value === "message" ? value : null;
}
