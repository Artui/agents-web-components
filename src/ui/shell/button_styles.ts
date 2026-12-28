import { THEME_HOST } from "../themes/theme_hosts.js";
import { BUTTON_BOX, HOVER_LOOK, PRIMARY_LOOK } from "./button_parts.js";
import { FORCED_CHOSEN, FORCED_HOVER } from "./forced_styles.js";

// The one rule for a text button, in the chat's own sheet and in that of each
// editor element: the size every theme takes, then the looks of the default
// theme. textButton() draws one. What only an editor draws is in
// control_styles.ts, which loads with the editors. The inbox, the thread list,
// the answer and the widget have no themes, so each puts the parts from
// button_parts.ts on buttons of its own.
export const BUTTON_STYLES: string = `
.skill-editor-btn {${BUTTON_BOX}
  border-radius: 6px;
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
${THEME_HOST.quiet} :is(.skill-editor-btn--primary, .skill-editor-btn--agree) {${PRIMARY_LOOK}
}

${THEME_HOST.quiet} .skill-editor-btn:hover:not(:disabled, [aria-disabled="true"]) {${HOVER_LOOK}
}
/* The id, which nothing has, is there for weight: a theme's own rule for a button comes later. */
@media (forced-colors: active) {
  :is(.skill-editor-btn--primary, .skill-editor-btn--agree, #_):not(:disabled) {${FORCED_CHOSEN}
  }

  :is(.skill-editor-btn, #_):hover:not(:disabled, [aria-disabled="true"]) {${FORCED_HOVER}
  }
}
`;
