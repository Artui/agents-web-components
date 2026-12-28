import { BUTTON_BOX, HOVER_LOOK, PRIMARY_LOOK } from "../../ui/shell/button_parts.js";
import { FORCED_CHOSEN, FORCED_HOVER } from "../../ui/shell/forced_styles.js";
import { THEME_HOST } from "../../ui/themes/theme_hosts.js";

/** The input components' shadow styles; only the --_* aliases, never a public token. */
export const INPUT_STYLES: string = `
[part~="a2ui-button"] {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  min-width: 0;
}
/*
 * A button's label in a Row that holds buttons keeps a word whole while it can:
 * break-word, unlike anywhere, leaves the word's width in the min-content size, so the
 * control is capped at the card for a word wider than it. Each rule stands alone, as the
 * Row's wrapping does: a browser without :has() drops them and keeps today's look.
 */
[part~="a2ui-row"]:has(> [part~="a2ui-button"]) > [part~="a2ui-button"] > [part~="a2ui-button-control"] {
  max-width: 100%;
}
[part~="a2ui-row"]:has(> [part~="a2ui-button"]) > [part~="a2ui-button"] > [part~="a2ui-button-control"] [part~="a2ui-text"] {
  overflow-wrap: break-word;
}
[part~="a2ui-button-control"] {${BUTTON_BOX}
  border-radius: 8px;
  font-weight: 600;
}
[part~="a2ui-button-control"] [part~="a2ui-text"] {
  line-height: inherit;
}
[data-variant="primary"] > [part~="a2ui-button-control"] {${PRIMARY_LOOK}
}
[data-variant="borderless"] > [part~="a2ui-button-control"] {
  padding: 2px 4px;
  border-color: transparent;
  background: transparent;
}
[part~="a2ui-button-control"]:hover:not(:disabled) {
  filter: brightness(0.96);
}
/* The default theme's looks, as the buttons around the surface have them. */
${THEME_HOST.quiet} [part~="a2ui-button-control"] {
  border-radius: var(--_control-radius);
  font-weight: inherit;
}
${THEME_HOST.quiet} [part~="a2ui-button-control"]:hover:not(:disabled) {${HOVER_LOOK}
  filter: none;
}
[part~="a2ui-button-control"]:disabled {
  cursor: default;
  opacity: 0.6;
}
[part~="a2ui-text-field"],
[part~="a2ui-check-box"] {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}
[part~="a2ui-choice-picker"] {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}
[part~="a2ui-text-field-label"],
[part~="a2ui-choice-picker-label"] {
  padding: 0;
  color: var(--_ink-2);
  font-size: var(--_text-sm);
}
[part~="a2ui-text-field-input"],
[part~="a2ui-choice-picker-filter"] {
  box-sizing: border-box;
  width: 100%;
  padding: 6px 10px;
  border: 1px solid var(--_border);
  border-radius: 6px;
  background: var(--_input-bg);
  color: var(--_fg);
  font: inherit;
}
textarea[part~="a2ui-text-field-input"] {
  min-height: 4.5em;
  resize: vertical;
}
[part~="a2ui-text-field-input"][aria-invalid="true"] {
  border-color: var(--_danger);
}
[part~="a2ui-button-control"]:focus-visible,
[part~="a2ui-text-field-input"]:focus-visible,
[part~="a2ui-choice-picker-filter"]:focus-visible,
[part~="a2ui-check-box-input"]:focus-visible,
[part~="a2ui-choice-picker-input"]:focus-visible,
[data-display="chips"] [part~="a2ui-choice-picker-option"]:has(:focus-visible) {
  outline: 2px solid var(--_ring);
  outline-offset: 1px;
}
[part~="a2ui-check-box-label"],
[part~="a2ui-choice-picker-option"] {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
}
[part~="a2ui-check-box-input"],
[part~="a2ui-choice-picker-input"] {
  margin: 0;
  accent-color: var(--_accent);
}
[part~="a2ui-choice-picker-options"] {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
}
[data-display="chips"] [part~="a2ui-choice-picker-options"] {
  flex-direction: row;
  flex-wrap: wrap;
  gap: 6px;
}
[data-display="chips"] [part~="a2ui-choice-picker-option"] {
  position: relative;
  box-sizing: border-box;
  min-height: var(--_control-size-md);
  padding: 4px 12px;
  border: 1px solid var(--_border);
  border-radius: 999px;
  font-size: var(--_text-sm);
  line-height: 1.4;
}
[data-display="chips"] [part~="a2ui-choice-picker-option"][data-selected] {
  border-color: var(--_accent);
  background: var(--_accent);
  color: var(--_on-accent);
}
[data-display="chips"] [part~="a2ui-choice-picker-input"] {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
  pointer-events: none;
}
[part~="a2ui-text-field"] :disabled,
[part~="a2ui-check-box"] :disabled,
[part~="a2ui-choice-picker"]:disabled [part~="a2ui-choice-picker-option"] {
  cursor: default;
  opacity: 0.6;
}
/*
 * Each text of an input breaks a long word itself, as a Text does, so it holds wherever the surface
 * is drawn: the widget's card no longer sets this for the whole surface.
 */
[part~="a2ui-text-field-label"],
[part~="a2ui-choice-picker-label"],
[part~="a2ui-check-box-text"],
[part~="a2ui-choice-picker-option-text"],
[part~="a2ui-button-message"],
[part~="a2ui-text-field-message"],
[part~="a2ui-check-box-message"],
[part~="a2ui-choice-picker-message"] {
  min-width: 0;
  overflow-wrap: anywhere;
}
[part~="a2ui-button-message"],
[part~="a2ui-text-field-message"],
[part~="a2ui-check-box-message"],
[part~="a2ui-choice-picker-message"] {
  color: var(--_ink-3);
  font-size: var(--_text-xs);
  white-space: pre-line;
}
[part^="a2ui-"][data-severity="error"] {
  color: var(--_danger);
}
/* Every part of ours names itself first. */
[part^="a2ui-"][hidden] {
  display: none;
}
@media (pointer: coarse) {
  [part~="a2ui-button-control"],
  [data-display="chips"] [part~="a2ui-choice-picker-option"] {
    min-height: 44px;
  }
}
@media (forced-colors: active) {
  [data-variant="primary"] > [part~="a2ui-button-control"]:not(:disabled),
  [data-display="chips"] [part~="a2ui-choice-picker-option"][data-selected] {${FORCED_CHOSEN}
  }
  [part~="a2ui-button"] > [part~="a2ui-button-control"]:hover:not(:disabled) {${FORCED_HOVER}
  }
}
`;
