import type { Managed } from "../../core/managed.js";
import { fillUiString } from "../fill_ui_string.js";
import type { SkillEditorStrings } from "./skill_editor_strings.js";

/**
 * Who manages a skill: the words, in a slot for the page's own content for that skill,
 * such as a company's logo, a child of the element in the slot `managed-mark-<skill id>`.
 */
export function managedMark(
  id: string,
  managed: Managed,
  strings: SkillEditorStrings,
): HTMLElement {
  const mark = document.createElement("span");
  mark.className = "skill-managed";
  mark.setAttribute("part", "managed-mark");
  const slot = document.createElement("slot");
  slot.name = `managed-mark-${id}`;
  slot.textContent = fillUiString(strings.managedBy, { name: managed.by });
  mark.append(slot);
  return mark;
}
