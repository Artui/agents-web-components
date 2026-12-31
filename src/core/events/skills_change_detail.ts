/** What a person did to a stored skill that the server kept. */
export type SkillsChange = "created" | "edited" | "enabled" | "disabled" | "shared" | "unshared";

/** `detail` shape of the {@link SKILLS_CHANGE_EVENT} CustomEvent. */
export interface SkillsChangeDetail {
  /** The skill that was written. */
  readonly id: string;
  /** What was done to it. Later versions may add one, so ignore a word you do not know. */
  readonly change: SkillsChange;
}
