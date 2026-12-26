import type { EditorSkill } from "../../skills/editor_skill.js";
import type { SkillEditorStrings } from "./skill_editor_strings.js";
import { skillScopeLabel } from "./skill_scope_label.js";

/** The badge that says whose a skill is, or none for no scope or one without a word. */
export function skillScopeBadge(skill: EditorSkill, strings: SkillEditorStrings): HTMLElement[] {
  const { scope } = skill;
  const label = scope === undefined ? null : skillScopeLabel(scope, strings);
  if (scope === undefined || label === null) {
    return [];
  }
  const badge = document.createElement("span");
  badge.className = "skill-row-scope";
  // The value is the host's own word, and a space in it would end the part's name.
  badge.setAttribute("part", `skill-scope skill-scope-${scope.replace(/\s+/g, "-")}`);
  badge.dataset["scope"] = scope;
  badge.textContent = label;
  return [badge];
}
