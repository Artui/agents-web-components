// What button_styles.ts builds the chat's text button from, for an element that
// draws buttons of its own. In a module without the theme selectors, since the
// bundler keeps a rule that reads THEME_HOST even where nothing uses it.

/** A wash in the ink of the control that draws it. */
const WASH = "color-mix(in srgb, currentColor 10%, transparent)";

/**
 * What every text button is, whatever draws it. The line height is a number of
 * its own, so a button is as tall in the chat as in an element on the page. The
 * height is a floor: larger text grows it.
 */
export const BUTTON_BOX: string = `
  min-height: var(--_control-size-md);
  padding: 4px 12px;
  border: 1px solid var(--_border);
  background: var(--_bg);
  color: var(--_fg);
  font: inherit;
  font-size: var(--_text-sm);
  line-height: 1.4;
  cursor: pointer;`;

/** A button that answers a card's question, over the box above. A long answer wraps inside the card. */
export const DECISION_BOX: string = `
  min-height: var(--_control-size-lg);
  padding: 4px 14px;
  font-size: inherit;
  white-space: normal;`;

/** The main action. */
export const PRIMARY_LOOK: string = `
  border-color: var(--_accent);
  background: var(--_accent);
  color: var(--_on-accent);`;

/**
 * Under the pointer: a wash in the button's own ink, over any look. An inset shadow lies over the
 * fill, where a background image would take the place of a gradient accent's.
 */
export const HOVER_LOOK: string = `
  box-shadow: inset 0 0 0 100vmax ${WASH};`;
