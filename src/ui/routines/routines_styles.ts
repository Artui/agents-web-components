import { HOVER_LOOK } from "../shell/button_parts.js";
import { FORCED_CHOSEN } from "../shell/forced_styles.js";

// The routines view inside the full-panel view (it borrows the skill editor's
// rows, fields and buttons). The routine badge on a thread row it once held is
// history/drawer_routine_styles.ts: the drawer draws it without the view loaded.
export const ROUTINES_STYLES: string = `
.routine-row {
  flex-direction: column;
  align-items: stretch;
  gap: 0;
}

.routine-row-name {
  font-family: inherit;
}

.routine-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  padding: 0 10px 8px;
}

/* The buttons are one flex item: when the result and the buttons do not fit one
   line, the group drops to the next line whole, and wraps only where that is too short. */
.routine-buttons {
  flex-wrap: wrap;
  justify-content: flex-end;
  margin-inline-start: auto;
}

.routine-buttons,
.routine-time {
  display: flex;
  align-items: center;
  gap: 4px;
}

.routine-last {
  padding: 0;
  border: none;
  background: none;
  color: var(--_muted);
  font: inherit;
  font-size: var(--_text-xs);
}

button.routine-last {
  text-decoration: underline;
  cursor: pointer;
}

.routine-last[data-failed] {
  color: var(--_danger-text);
}

@media (pointer: coarse) {
  button.routine-last {
    min-height: var(--_control-size-sm);
  }
}

.routine-buttons .skill-editor-btn {
  padding: 4px 8px;
}

.routine-kinds,
.routine-days {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  font-size: var(--_text-sm);
}

.routine-days {
  gap: 4px;
}

.routine-kinds label,
.routine-day {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  cursor: pointer;
}

/* Centred on the first line of the words: 1lh reads the inherited line, 13px is the radio. */
.routine-kinds label {
  align-items: flex-start;
  gap: 6px;
}

.routine-kinds input {
  flex: none;
  margin: 0;
  margin-block-start: calc((1lh - 13px) / 2);
  font: inherit;
}

/* A day is a toggle pill: its checkbox stays in the tab order and the
   accessibility tree, out of sight, and the pill shows its state. */
.routine-day {
  position: relative;
  box-sizing: border-box;
  min-height: var(--_control-size-sm);
  padding: 2px 10px;
  border: 1px solid var(--_border);
  border-radius: 999px;
  color: var(--_muted);
  line-height: 1.4;
}

.routine-day:has(:checked) {
  border-color: var(--_accent);
  background: var(--_accent);
  color: var(--_on-accent);
}

.routine-day:hover {${HOVER_LOOK}
}

.routine-day:has(:focus-visible) {
  outline: 2px solid var(--_ring);
  outline-offset: 1px;
}

.routine-day input {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: 0;
  clip-path: inset(50%);
}

.routine-weekly {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.routine-form select,
.routine-form input[type="number"] {
  max-width: 12em;
}

/* A refused field; the form is there for weight, over the line the field has at rest. */
.routine-form .skill-field [aria-invalid="true"] {
  border-color: var(--_danger);
}

/* The time is two selects drawn by the panel's tokens, not the browser's
   time popup; they size to their two digits. */
.routine-time select {
  width: auto;
}

.routine-tool .skill-switch span {
  flex-direction: row;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.routine-tool-name {
  overflow-wrap: anywhere;
}

.routine-destructive {
  color: var(--_danger-text);
}

/* The question Delete asks sits under the row's actions, inset as they are. */
.routine-delete-question {
  margin: 0 10px 8px;
}

.routine-delete-status {
  margin: 0;
  padding: 0 10px 8px;
  color: var(--_muted);
  font-size: var(--_text-xs);
}

.routine-delete-status[data-failed] {
  color: var(--_danger-text);
}
@media (forced-colors: active) {
  .routine-day:has(:checked) {${FORCED_CHOSEN}
  }
}
`;
