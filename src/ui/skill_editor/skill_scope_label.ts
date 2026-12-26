import type { SkillEditorStrings } from "./skill_editor_strings.js";

/** The word for a scope, or `null` for one the strings give none: its value is no word for a user. */
export function skillScopeLabel(scope: string, strings: SkillEditorStrings): string | null {
  const label = strings[`skillScope:${scope}`];
  return typeof label === "string" ? label : null;
}
