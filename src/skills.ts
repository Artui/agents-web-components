// The ./skills entry: the stored-skill editor, placed away from the chat.

export {
  OPEN_EDITOR_EVENT,
  SKILL_COPY_EVENT,
  SKILL_DRAFT_EVENT,
  SKILLS_CHANGE_EVENT,
  SKILLS_LOADED_EVENT,
  SKILLS_TAG,
} from "./constants.js";
export type { OpenEditorDetail } from "./core/events/open_editor_detail.js";
export type { SkillCopyDetail, SkillCopyDraft } from "./core/events/skill_copy_detail.js";
export type { SkillsChange, SkillsChangeDetail } from "./core/events/skills_change_detail.js";
export type { ListedSkill, SkillsLoadedDetail } from "./core/events/skills_loaded_detail.js";
export type { Managed, ManagedLink } from "./core/managed.js";
export { AgUiSkills } from "./skills/ag_ui_skills.js";
export { defineSkills } from "./skills/define_skills.js";
export type {
  AgUiSkillsStrings,
  AgUiSkillsStringsInput,
  SkillsChat,
} from "./skills/skills_element_types.js";
export type { EditorChat, EditorProvider } from "./ui/standalone/editor_element.js";
