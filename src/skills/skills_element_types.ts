import type { AgUiChat } from "../core/ag_ui_chat.js";
import type { Managed } from "../core/managed.js";
import type { SkillEditorStrings } from "../ui/skill_editor/skill_editor_strings.js";
import type { EditorChat, EditorStrings } from "../ui/standalone/editor_element.js";

/** Every piece of text `<ag-ui-skills>` draws; set `strings` to translate it. */
export type AgUiSkillsStrings = SkillEditorStrings & EditorStrings;

/** A skill of `<ag-ui-skills>`' list, as a page is told of it: never its text. */
export interface ListedSkill {
  readonly id: string;
  readonly name: string;
  /** Who manages it; absent for an ordinary skill. */
  readonly managed?: Managed;
}

/** What the `strings` setter takes: any of {@link AgUiSkillsStrings}. */
export type AgUiSkillsStringsInput = Partial<AgUiSkillsStrings>;

/** The part of `<ag-ui-chat>` the skills element drives: its requests, its catalog, its composer. */
export type SkillsChat = EditorChat & Pick<AgUiChat, "newChat" | "refreshSkills" | "sendMessage">;
