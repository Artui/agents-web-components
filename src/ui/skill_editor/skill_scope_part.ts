/**
 * What the form's "Who can use it" says of a skill's scope: whose it is alone,
 * a choice for a new skill, or a move of a stored one.
 */
export interface SkillScopePart {
  readonly element: HTMLElement;
  /** The chosen scope, which goes with the draft. */
  chosen?(): string;
  /** Say whether the form holds changes that are not saved. */
  edited?(unsaved: boolean): void;
  /** Take focus, when a refusal is shown beside it. */
  focus?(): void;
}
