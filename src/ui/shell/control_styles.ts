import { THEME_HOST } from "../themes/theme_hosts.js";

/** A wash in the ink of what draws it. At 10% a muted label on a row under the pointer is below 4.5:1. */
const WASH = "color-mix(in srgb, currentColor 9%, transparent)";

// What only the skill, routine and connector editors draw: their labels, and the
// looks of a button beside those in button_styles.ts, which comes ahead of this.
// The other built-in themes keep the looks set at rest.
export const CONTROL_STYLES: string = `
/* Scoped at no weight, so the default theme's hairline outranks it. */
:where(.panel-view) .skill-editor-btn:hover {
  border-color: var(--_accent);
}

.skill-editor-btn--ghost,
.skill-editor-btn--danger {
  border-color: transparent;
  background: transparent;
}

.skill-editor-btn--danger {
  color: var(--_danger-text);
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

/* Quiet: the actions every row repeats. */
${THEME_HOST.quiet} :is(.skill-row, .routine-buttons) > .skill-editor-btn--ghost {
  border-color: transparent;
}

${THEME_HOST.quiet} .skill-editor-btn--danger {
  border-color: currentColor;
}

/* Danger is filled only where a question asks for it. */
${THEME_HOST.quiet} .routine-confirm .skill-editor-btn--danger {
  border-color: var(--_danger);
  background: var(--_danger);
  color: var(--_on-danger-fill);
}

/* A label: a wash, with no line for a button's to be mistaken for. .panel-view is there
   for weight: a changed tool's tag sets its line later in the sheet. */
${THEME_HOST.quiet} .panel-view :is(.skill-row-scope, .connector-tag, .routine-destructive) {
  border-color: transparent;
  background: ${WASH};
}

/* Inherited by every checkbox and radio of the view. */
${THEME_HOST.quiet} .panel-view {
  accent-color: var(--_accent);
}
/* Forced colours give a clear line a colour, so a label would read as a button. The id, which
   nothing has, is there for weight: a tag sets its line later in the sheet. */
@media (forced-colors: active) {
  :is(.skill-row-scope, .connector-tag, .routine-destructive, #_) {
    border-color: Canvas;
  }

  /* A question's box keeps an edge once the focus is on one of its buttons. */
  .routine-confirm {
    outline: 1px solid CanvasText;
    outline-offset: -1px;
  }
}
`;
