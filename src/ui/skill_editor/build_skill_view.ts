import type { EditorSkill } from "../../skills/editor_skill.js";
import { managedMark } from "./managed_mark.js";
import type { SkillEditorStrings } from "./skill_editor_strings.js";
import { skillReach } from "./skill_reach.js";

/**
 * A skill the person may only read: who manages it and why, that it cannot be changed here,
 * and what it says. All of it is plain text, and its link opens in a tab of its own.
 */
export function buildSkillView(skill: EditorSkill, strings: SkillEditorStrings): HTMLElement {
  const add = <K extends keyof HTMLElementTagNameMap>(
    to: HTMLElement,
    tag: K,
    text = "",
    part = "",
  ): HTMLElementTagNameMap[K] => {
    const element = document.createElement(tag);
    element.textContent = text;
    if (part !== "") {
      element.setAttribute("part", part);
    }
    to.append(element);
    return element;
  };
  const whole = document.createElement("div");
  const notice = add(whole, "div", "", "skill-view-notice");
  notice.className = "skill-view-notice skill-notice";
  notice.append(...managedMark(skill, strings));
  const { reason, link } = skill.managed ?? {};
  if (reason !== undefined) {
    add(notice, "p", reason, "managed-reason");
  }
  if (link !== undefined) {
    const to = add(notice, "a", link.label, "managed-link");
    to.href = link.url;
    to.target = "_blank";
    to.rel = "noopener noreferrer";
  }
  const { skillReadOnly, skillCopyHint } = strings;
  add(notice, "p", skill.copyable === false ? skillReadOnly : `${skillReadOnly} ${skillCopyHint}`);
  const view = add(whole, "dl", "", "skill-view");
  view.className = "skill-view";
  for (const [label, text] of [
    [strings.skillDescription, skill.description],
    [strings.skillReach, skillReach(skill, strings).join("\n")],
    [strings.skillBody, skill.body],
  ] as const) {
    if (text !== "") {
      add(view, "dt", label, "editor-label");
      add(view, "dd", text, "skill-view-text");
    }
  }
  return whole;
}
