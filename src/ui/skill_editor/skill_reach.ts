import type { EditorSkill } from "../../skills/editor_skill.js";
import type { SkillEditorStrings } from "./skill_editor_strings.js";

/** Who can use a skill, as a line each: nobody while it is off, its person, the agent. */
export function skillReach(
  { enabled, userInvocable, modelInvocable }: EditorSkill,
  strings: SkillEditorStrings,
): readonly string[] {
  return [
    enabled ? "" : strings.skillOff,
    userInvocable ? strings.skillInMenu : "",
    modelInvocable ? strings.skillAgentMayLoad : "",
  ].filter((line) => line !== "");
}
