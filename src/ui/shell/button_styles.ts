import { THEME_HOST } from "../themes/theme_hosts.js";
import { BUTTON_BOX, HOVER_LOOK, PRIMARY_LOOK } from "./button_parts.js";
import { FORCED_CHOSEN, FORCED_HOVER } from "./forced_styles.js";

// The one rule for a text button, in the chat's own sheet and in that of each
// editor element, for every theme. textButton() draws one. What only an editor
// draws is in control_styles.ts, which loads with the editors. The inbox, the thread list,
// the answer and the widget have no themes, so each puts the parts from
// button_parts.ts on buttons of its own.
export const BUTTON_STYLES: string = `
/* The corner of the four named themes is the host's. A theme with one of its own sets this same
   alias among its tokens, which outweigh this; while neither does, each button's fallback holds.
   Every checkbox and radio of the chat inherits the accent. */
${THEME_HOST.named} {
  --_control-radius: var(--ag-ui-control-radius);
  accent-color: var(--_accent);
}

/* Secondary: a hairline, which the pointer does not turn into an outline. */
.skill-editor-btn {${BUTTON_BOX}
  border-radius: var(--_control-radius, 6px);
  white-space: nowrap;
}

/* Primary, and the button that agrees to a move. */
.skill-editor-btn--primary,
.skill-editor-btn--agree {${PRIMARY_LOOK}
}

.skill-editor-btn:hover:not(:disabled, [aria-disabled="true"]) {${HOVER_LOOK}
}
/* The id, which nothing has, is there for weight: a theme's own rule for a button comes later.
   A delegated task's Answer is left plain while a reply is open, when Send is the main button;
   :where() keeps that exception from outweighing the look under the pointer. */
@media (forced-colors: active) {
  :is(.skill-editor-btn--primary, .skill-editor-btn--agree, #_):not(
      :disabled,
      :where(.subagent-actions:has([aria-expanded="true"]) .subagent-answer)
    ) {${FORCED_CHOSEN}
  }

  :is(.skill-editor-btn, #_):hover:not(:disabled, [aria-disabled="true"]) {${FORCED_HOVER}
  }
}
`;
