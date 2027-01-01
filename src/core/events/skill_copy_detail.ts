import type { EditorSkillDraft } from "../../skills/editor_skill.js";

/** What a new-skill form opens with. A listener may change any of it: the form takes it as it is left. */
export type SkillCopyDraft = {
  -readonly [Key in Exclude<keyof EditorSkillDraft, "scope">]: EditorSkillDraft[Key];
};

/** `detail` shape of the {@link SKILL_COPY_EVENT} CustomEvent. */
export interface SkillCopyDetail {
  /** The skill that is copied. */
  readonly id: string;
  readonly draft: SkillCopyDraft;
}
