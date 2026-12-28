import { THEME_HOST } from "../themes/theme_hosts.js";

/** A wash in the ink of what draws it. At 10% a muted label on a row under the pointer is below 4.5:1. */
const WASH = "color-mix(in srgb, currentColor 9%, transparent)";

// What only the skill, routine and connector editors draw, in every theme: their
// labels, and the looks of a button beside those in button_styles.ts, which comes
// ahead of this.
export const CONTROL_STYLES: string = `
/* With the shared button's hairline, but for the actions every row repeats. */
.skill-editor-btn--ghost {
  background: transparent;
}

:is(.skill-row, .routine-buttons) > .skill-editor-btn--ghost {
  border-color: transparent;
}

.skill-editor-btn--danger {
  border-color: currentColor;
  background: transparent;
  color: var(--_danger-text);
}

/* Danger is filled only where a question asks for it. */
.routine-confirm .skill-editor-btn--danger {
  border-color: var(--_danger);
  background: var(--_danger);
  color: var(--_on-danger-fill);
}

/* A label says something and does nothing when pressed: a wash, with no line for a
   button's to be mistaken for. */
.skill-row-scope,
.connector-tag,
.routine-destructive {
  box-sizing: border-box;
  min-height: 20px;
  padding: 0 8px;
  border: 1px solid transparent;
  border-radius: 999px;
  background: ${WASH};
  font-size: var(--_text-xs);
  line-height: 1.55;
}

/* The muted ink of the named themes is below 4.5:1 on the tint of a row under the pointer. */
${THEME_HOST.named} .skill-row-scope {
  color: color-mix(in oklch, var(--_muted) 75%, var(--_fg));
}

/* Inherited by every checkbox and radio of the view. */
.panel-view {
  accent-color: var(--_accent);
}
/* Forced colours give a clear line a colour, so a label would read as a button. The id, which
   nothing has, is there for weight: a theme's own rule for a label comes later. */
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
