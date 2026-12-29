import { readableOn } from "../shell/readable_on.js";

const ON_ACCENT = readableOn("var(--_accent)");

// The classic theme's own look over the base stylesheet, which is its structure:
// its corners, its question cards, its labels, and what brings its text to AA.
export const CLASSIC_STYLES: string = `
/* ── Classic ──────────────────────────────────────────────────────────────
   The status pill draws its state's colour on a grey wash, which measured
   3.75:1 for done in the light scheme and under 2.5:1 in the dark one. Each
   state's ink is pulled halfway to the text colour: darker on the light
   panel, lighter on the dark one, still recognisably its state. Scoped to
   classic, so code keeps the pill it always had. */
:host([theme~="classic"]) .tool-call-status {
  color: color-mix(in oklch, var(--_muted) 50%, var(--_fg));
}

:host([theme~="classic"]) .tool-call[data-status="deferred"] .tool-call-status {
  color: color-mix(in oklch, var(--_accent-text) 50%, var(--_fg));
}

:host([theme~="classic"]) .tool-call[data-status="done"] .tool-call-status {
  color: color-mix(in oklch, var(--_success) 50%, var(--_fg));
}

:host([theme~="classic"]) .tool-call[data-status="error"] .tool-call-status {
  color: color-mix(in oklch, var(--_danger-text) 50%, var(--_fg));
}

/* The light header and launcher are the accent itself, so their text is picked
   from it as a filled button's is: white on a host's pale accent was 2.4:1. Only
   while the host paints neither, which a var() cannot ask and a style query can;
   an engine without one keeps the white. */
@supports (color: ${readableOn("red")}) {
  @container not style(--ag-ui-header-bg) {
    :host([theme~="classic"]) :is(.header, .launcher) {
      --_header-fg: var(--_header-fg-set, light-dark(${ON_ACCENT}, #e8e8f2));
    }
  }

  @container (not style(--ag-ui-header-bg)) and (not style(--ag-ui-launcher-bg)) {
    :host([theme~="classic"]) .launcher {
      --_launcher-fg: var(--_launcher-fg-set, var(--_header-fg));
    }
  }
}

/* The browser's default placeholder measured 3.93:1 on the dark composer.
   The muted ink clears 4.5:1 in both schemes. */
:host([theme~="classic"]) .input::placeholder {
  color: var(--_muted);
  opacity: 1;
}

/* One corner for what is pressed or picked, a file and the title being renamed:
   the buttons read the same alias. */
:host([theme~="classic"]) :is(.routine-day, .connector-seg, .attachment-chip, .drawer-rename-input, .mcp-app-view-exit),
:host([theme~="classic"]) [data-display="chips"] [part~="a2ui-choice-picker-option"] {
  border-radius: var(--_control-radius);
}

/* These three took the panel's radius, so a host's own still rounds them. */
:host([theme~="classic"]) :is(.drawer-new, .connect-row-button, .mcp-app-view-exit) {
  --_control-radius: var(--ag-ui-control-radius, var(--ag-ui-radius, 8px));
}

/* A task's buttons are smaller, and so is their corner. */
:host([theme~="classic"]) :is(.subagent-actions, .subagent-reply) {
  --_control-radius: var(--ag-ui-control-radius, 6px);
}

/* A card that asks: an accent line all round read as focus, so only the top edge
   has the accent, until it is answered. */
:host([theme~="classic"]) :is(.approval, .confirm, .question) {
  border-color: var(--_border);
  border-top-width: 3px;
  border-radius: 12px;
}

:host([theme~="classic"]) :is(.approval, .confirm, .question):not([data-resolved]) {
  border-top-color: var(--_accent-text);
}

/* Squarer than a button, so that a label is not taken for one. The scope's indigo
   is pulled to the text colour: on its tint, on a row under the pointer, the plain
   one is at 4.5:1 and a host's own accent below it. */
:host([theme~="classic"]) :is(.skill-row-scope, .connector-tag, .routine-destructive) {
  padding-inline: 7px;
  border-radius: 5px;
}

:host([theme~="classic"]) .skill-row-scope {
  color: color-mix(in oklch, var(--_accent-text) 80%, var(--_fg));
}
`;
