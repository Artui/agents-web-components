/**
 * The mark of a call, a step group or a task that did not finish: a dotted ring in the ink around
 * it, drawn as a mask so that no font decides its size. A host's own glyph takes its place: a quoted
 * string is no background and no mask, so both fall away and the glyph is all that is drawn.
 */
export const UNFINISHED_MARK: string = `
  content: var(--_tool-icon-interrupted, "");
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 100%;
  height: 100%;
  background: var(--_tool-icon-interrupted, currentColor);
  mask: var(--_tool-icon-interrupted, var(--_ico-interrupted) center / contain no-repeat);`;
