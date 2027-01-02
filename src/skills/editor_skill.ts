import type { Managed } from "../core/managed.js";

/**
 * A stored skill as django-ag-ui's skill editor endpoint serves it: the one
 * place a skill's body reaches the browser.
 */
export interface EditorSkill {
  /** The server's id for the row, used in the item URL. */
  readonly id: string;
  /** The `/token` in the palette (kebab-case, checked by the server). */
  readonly name: string;
  /** What the agent reads until it loads the skill. */
  readonly description: string;
  /** The instructions themselves. */
  readonly body: string;
  /** Offered in the `/` palette. */
  readonly userInvocable: boolean;
  /** The agent may load it on its own. */
  readonly modelInvocable: boolean;
  /** Off skills stay listed in the editor and nowhere else. */
  readonly enabled: boolean;
  /**
   * Whose skill it is: `"personal"`, `"shared"` or a consumer's own value;
   * absent when the server does not say.
   */
  readonly scope?: string;
  /**
   * The scopes the caller may move it to, none when empty; absent when the
   * server offers no move.
   */
  readonly scopes?: readonly string[];
  /** `false` where the caller may only read it, which this key alone says. */
  readonly editable?: false;
  /** `false` where a read-only skill is not to be copied. */
  readonly copyable?: false;
  /** Who manages it; absent for an ordinary skill. */
  readonly managed?: Managed;
}

/**
 * What a create or a replace sends: an {@link EditorSkill} less what the server
 * alone says. Only a create sends `scope`, where the person chose one.
 */
export type EditorSkillDraft = Omit<
  EditorSkill,
  "id" | "enabled" | "scopes" | "editable" | "copyable" | "managed"
>;
