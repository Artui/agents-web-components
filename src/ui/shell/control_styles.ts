import { THEME_HOST } from "../themes/theme_hosts.js";

/** A wash in the ink of the control that draws it. */
const WASH = "color-mix(in srgb, currentColor 10%, transparent)";

// The one rule for a text button, a label and a selected choice: the heights
// every theme takes, then the looks of the default theme. The skill, routine
// and connector editors use it; another surface joins by adding its class to
// these selectors. The other built-in themes keep the looks set at rest.
export const CONTROL_STYLES: string = `
/* The line height is a number of its own, so a button is as tall in the chat
   as in an element on the page. The height is a floor: larger text grows it. */
.skill-editor-btn {
  box-sizing: border-box;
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

.skill-editor-btn:hover {
  border-color: var(--_accent);
}

.skill-editor-btn--ghost,
.skill-editor-btn--danger {
  border-color: transparent;
  background: transparent;
}

.skill-editor-btn--danger {
  color: var(--_danger);
}

/* A label says something and does nothing when pressed. */
.skill-row-scope,
.connector-tag,
.routine-destructive {
  box-sizing: border-box;
  min-height: 20px;
  padding: 0 8px;
  border: 1px solid var(--_border);
  border-radius: 999px;
  font-size: var(--_text-xs);
  line-height: 1.55;
}

/* ── The default theme's looks ──────────────────────────────────────────── */

/* Secondary: a hairline, which the pointer does not turn into an outline. */
${THEME_HOST.quiet} .skill-editor-btn {
  border-color: var(--_border);
  border-radius: var(--_control-radius);
}

/* Quiet: the actions every row repeats. */
${THEME_HOST.quiet} :is(.skill-row, .routine-buttons) > .skill-editor-btn--ghost {
  border-color: transparent;
}

${THEME_HOST.quiet} .skill-editor-btn--danger {
  border-color: currentColor;
}

/* Primary, in every theme; the button that agrees to a move joins it here. */
.skill-editor-btn--primary,
${THEME_HOST.quiet} :is(.skill-editor-btn--primary, .skill-editor-btn--agree) {
  border-color: var(--_accent);
  background: var(--_accent);
  color: var(--_on-accent);
}

/* Danger is filled only where a question asks for it. */
${THEME_HOST.quiet} .routine-confirm .skill-editor-btn--danger {
  border-color: var(--_danger);
  background: var(--_danger);
  color: var(--_on-danger);
}

/* A wash in the button's own ink, over any of the looks above. */
${THEME_HOST.quiet} .skill-editor-btn:hover:not(:disabled, [aria-disabled="true"]) {
  background-image: linear-gradient(${WASH}, ${WASH});
}

/* A label, and a selected choice: a wash, so that an outline means focus alone. */
${THEME_HOST.quiet} :is(.skill-row-scope, .connector-tag, .routine-destructive, .connector-seg-btn[aria-pressed="true"], .routine-day:has(:checked)) {
  border-color: transparent;
  background: ${WASH};
}

${THEME_HOST.quiet} :is(.connector-seg-btn[aria-pressed="true"], .routine-day:has(:checked)) {
  color: var(--_fg);
}

/* Inherited by every checkbox and radio of the view. */
${THEME_HOST.quiet} .panel-view {
  accent-color: var(--_accent);
}
`;
