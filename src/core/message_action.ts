/** One host button in a finished answer's action row, from {@link MessageActionsProvider}. */
export interface MessageAction {
  /**
   * Names the action in {@link MESSAGE_ACTION_EVENT}'s detail and in its parts,
   * `message-action-<id>`. Letters, digits, `-` and `_` only, and not one of the
   * built-in actions (`copy`, `retry`, `up`, `down`), nor `icon` or `label` or
   * either followed by `-` (the holders' parts): an id that is not is
   * dropped with a console warning, as is a second action with the same id.
   */
  readonly id: string;
  /** The button's accessible name; drawn as its text when it has no icon. */
  readonly label: string;
  /**
   * The button's icon as an SVG string. Sanitised (DOMPurify's SVG profile)
   * before it is drawn; markup that leaves no `<svg>` behind draws the label instead.
   */
  readonly icon?: string;
}
