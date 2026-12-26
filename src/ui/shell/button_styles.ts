import { THEME_HOST } from "../themes/theme_hosts.js";

/** A wash in the ink of the control that draws it. */
const WASH = "color-mix(in srgb, currentColor 10%, transparent)";

// The one rule for a text button, in the chat's own sheet and in that of each
// editor element: the size every theme takes, then the looks of the default
// theme. textButton() draws one. What only an editor draws is in
// control_styles.ts, which loads with the editors.
export const BUTTON_STYLES: string = `
/* The line height is a number of its own, so a button is as tall in the chat
   as in an element on the page. The height is a floor: larger text grows it. */
.skill-editor-btn {
  min-height: var(--_control-size-md);
  padding: 4px 12px;
  border: 1px solid var(--_border);
  border-radius: 6px;
  background: var(--_bg);
  color: var(--_fg);
  font: inherit;
  font-size: var(--_text-sm);
  line-height: 1.4;
  cursor: pointer;
  white-space: nowrap;
}

/* ── The default theme's looks ──────────────────────────────────────────── */

/* Secondary: a hairline, which the pointer does not turn into an outline. */
${THEME_HOST.quiet} .skill-editor-btn {
  border-color: var(--_border);
  border-radius: var(--_control-radius);
}

/* Primary, in every theme; the button that agrees to a move joins it here. */
.skill-editor-btn--primary,
${THEME_HOST.quiet} :is(.skill-editor-btn--primary, .skill-editor-btn--agree) {
  border-color: var(--_accent);
  background: var(--_accent);
  color: var(--_on-accent);
}

/* A wash in the button's own ink, over any of the looks above. */
${THEME_HOST.quiet} .skill-editor-btn:hover:not(:disabled, [aria-disabled="true"]) {
  background-image: linear-gradient(${WASH}, ${WASH});
}
`;
