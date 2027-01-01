// A running delegation's controls, under its sub-agent row: a question, small
// buttons, a one-line reply field and a refusal line; and the Stop beside a
// folded step group's head, here because only a delegation draws it. Every class here that
// declares a display has its own hidden rule, since the panel hides each part
// with the hidden attribute.

import { PRIMARY_LOOK } from "../shell/button_parts.js";
import { FORCED_CHOSEN } from "../shell/forced_styles.js";
import { THEME_HOST } from "../themes/theme_hosts.js";

export const SUBAGENT_CONTROL_STYLES: string = `
.subagent-controls {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
  padding: 2px 0 4px;
}

.subagent-controls[hidden] {
  display: none !important;
}

.subagent-actions[hidden] {
  display: none !important;
}

.subagent-question {
  margin: 0;
  color: var(--_fg);
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

.subagent-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  min-width: 0;
}

/* Inline in the transcript, so smaller than a row's buttons. */
.subagent-controls .skill-editor-btn {
  flex: none;
  min-height: var(--_control-size-sm);
  padding: 2px 10px;
}

/* One button is filled at a time, the next one to press: Send while a reply is open,
   so the Answer beside it is no more than a button. */
.subagent-reply-send {${PRIMARY_LOOK}
}

.subagent-steer[aria-expanded="true"] {
  color: var(--_accent-text);
}

/* The named themes fill an open Steer with a neutral grey. */
${THEME_HOST.named} .subagent-steer[aria-expanded="true"] {
  background: color-mix(in srgb, var(--_fg) 12%, var(--_bg));
  color: var(--_fg);
}

.subagent-actions:has([aria-expanded="true"]) .subagent-answer {
  border-color: var(--_border);
  background: var(--_bg);
  color: var(--_fg);
}

/* Forced colours drop the looks above, so an open Steer is drawn as the chosen one and Send as
   the main button. The control styles leave Answer plain beside an open reply. */
@media (forced-colors: active) {
  .subagent-steer[aria-expanded="true"],
  .subagent-reply-send:not(:disabled) {${FORCED_CHOSEN}
  }
}

/* A mark alone, in a full target for a finger; its name and tooltip say what it
   stops, and so does the row beside it. */
.tool-group-stop {
  box-sizing: border-box;
  flex: none;
  min-width: var(--_control-size-sm);
  min-height: var(--_control-size-sm);
  padding: 2px;
  border: 1px solid var(--_border);
  border-radius: 6px;
  background: var(--_bg);
  cursor: pointer;
  line-height: 0;
}

.subagent-cancel,
.subagent-stop,
.tool-group-stop {
  border-color: currentColor;
  color: var(--_danger-text);
}

/* Drawn in the ink of the button, which forced colours repaint with it. */
.tool-group-stop-icon {
  display: block;
  width: var(--_glyph-size);
  height: var(--_glyph-size);
  margin: 0 auto;
}

.tool-group-stop-icon .glyph {
  display: block;
  width: 100%;
  height: 100%;
}

.subagent-stop:focus-visible,
.tool-group-stop:focus-visible {
  outline: 2px solid var(--_ring);
  outline-offset: 1px;
}

.subagent-steer:disabled,
.subagent-answer:disabled,
.subagent-cancel:disabled,
.subagent-stop[aria-disabled="true"],
.subagent-reply-send:disabled,
.tool-group-stop[aria-disabled="true"] {
  cursor: default;
  opacity: var(--_disabled-opacity);
}

.subagent-steer[hidden],
.subagent-answer[hidden],
.subagent-cancel[hidden],
.subagent-stop[hidden],
.subagent-question[hidden],
.subagent-control-error[hidden] {
  display: none !important;
}

/* The run ended under the call, so there is nothing left to stop. */
.tool-call[data-status="interrupted"] .subagent-stop {
  display: none;
}

.subagent-reply {
  display: flex;
  gap: 6px;
  min-width: 0;
  margin: 0;
}

.subagent-reply[hidden] {
  display: none !important;
}

.subagent-reply-input {
  flex: 1 1 auto;
  min-width: 0;
  box-sizing: border-box;
  padding: 1px 8px;
  border: 1px solid var(--_border);
  border-radius: 6px;
  background: var(--_bg);
  color: var(--_fg);
  font: inherit;
  line-height: 1.4;
}

.subagent-control-error,
.tool-group-stop-error {
  margin: 0;
  color: var(--_danger-text);
  font-size: 0.9em;
  overflow-wrap: anywhere;
}
`;
