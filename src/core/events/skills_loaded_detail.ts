import type { Managed } from "../managed.js";

/** A skill of the editor's list, as a page is told of it: never its text. */
export interface ListedSkill {
  readonly id: string;
  readonly name: string;
  /** Whether the person may change it; false opens it read only. */
  readonly editable: boolean;
  /** Who manages it; absent for an ordinary skill. */
  readonly managed?: Managed;
}

/** `detail` shape of the {@link SKILLS_LOADED_EVENT} CustomEvent: the list, in its order. */
export interface SkillsLoadedDetail {
  readonly count: number;
  readonly skills: readonly ListedSkill[];
}
