import type { SkillEditorStrings } from "./skill_editor_strings.js";
import { skillScopeLabel } from "./skill_scope_label.js";
import type { SkillScopePart } from "./skill_scope_part.js";

/**
 * Where a new skill goes: one of `scopes`, the first chosen. `null` when there
 * is nothing to choose, or a scope has no word to offer it by: the server then
 * uses its own default.
 */
export function skillScopeChoice(
  scopes: readonly string[],
  strings: SkillEditorStrings,
): SkillScopePart | null {
  const options = scopes.map((scope) => ({ scope, label: skillScopeLabel(scope, strings) }));
  if (options.length < 2 || options.some(({ label }) => label === null)) {
    return null;
  }
  const element = document.createElement("div");
  element.className = "skill-create-scopes";
  element.setAttribute("part", "skill-create-scopes");
  element.setAttribute("role", "radiogroup");
  element.setAttribute("aria-label", strings.skillReach);
  const radios = options.map(({ scope, label }, at) => {
    const row = document.createElement("label");
    row.className = "skill-create-scope";
    row.setAttribute("part", "skill-create-scope");
    const radio = document.createElement("input");
    radio.type = "radio";
    radio.name = "skill-create-scope";
    radio.value = scope;
    radio.checked = at === 0;
    radio.setAttribute("part", "skill-create-scope-input");
    row.append(radio, label as string);
    element.append(row);
    return radio;
  });
  const chosen = () => radios.find((radio) => radio.checked) as HTMLInputElement;
  return {
    element,
    chosen: () => chosen().value,
    focus: () => chosen().focus(),
  };
}
