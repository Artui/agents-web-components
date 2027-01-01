import type { EditorSkill } from "../../skills/editor_skill.js";
import { managedMark } from "./managed_mark.js";
import type { SkillEditorStrings } from "./skill_editor_strings.js";

/**
 * A skill the person may only read: who manages it and why, that it cannot be changed here,
 * and what it says. All of it is plain text, and its link opens in a tab of its own.
 */
export function buildSkillView(skill: EditorSkill, strings: SkillEditorStrings): HTMLElement {
  const box = (tag: "div" | "p" | "dl", name: string, text = ""): HTMLElement => {
    const element = document.createElement(tag);
    element.className = name;
    element.setAttribute("part", name);
    element.textContent = text;
    return element;
  };
  const { managed } = skill;
  const notice = box("div", "skill-view-notice");
  notice.classList.add("skill-notice");
  if (managed !== undefined) {
    notice.append(managedMark(skill.id, managed, strings));
    if (managed.reason !== undefined) {
      notice.append(box("p", "managed-reason", managed.reason));
    }
    if (managed.link !== undefined) {
      const link = document.createElement("a");
      link.setAttribute("part", "managed-link");
      link.href = managed.link.url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = managed.link.label;
      notice.append(link);
    }
  }
  const { skillReadOnly, skillCopyHint } = strings;
  notice.append(
    box(
      "p",
      "skill-read-only",
      skill.copyable === false ? skillReadOnly : `${skillReadOnly} ${skillCopyHint}`,
    ),
  );
  const view = box("dl", "skill-view");
  const reach = [
    skill.enabled ? "" : strings.skillOff,
    skill.userInvocable ? strings.skillInMenu : "",
    skill.modelInvocable ? strings.skillAgentMayLoad : "",
  ];
  for (const [name, label, text] of [
    ["description", strings.skillDescription, skill.description],
    ["reach", strings.skillReach, reach.filter((each) => each !== "").join("\n")],
    ["body", strings.skillBody, skill.body],
  ] as const) {
    if (text !== "") {
      const term = document.createElement("dt");
      term.setAttribute("part", "editor-label skill-view-label");
      term.textContent = label;
      const value = document.createElement("dd");
      value.className = `skill-view-${name}`;
      value.setAttribute("part", `skill-view-text skill-view-${name}`);
      value.textContent = text;
      view.append(term, value);
    }
  }
  const whole = document.createElement("div");
  whole.append(notice, view);
  return whole;
}
