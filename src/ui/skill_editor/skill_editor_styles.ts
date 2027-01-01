// What the skill, routine and connector editors share: rows, empty state, form, question
// and footer. What only the skill editor draws is in skill_only_styles.ts.
export const SKILL_EDITOR_STYLES: string = `
/* Several classes below set a display, which beats the user-agent rule for the
   hidden attribute; this outweighs each of them, in every editor. */
.panel-view [hidden] {
  display: none !important;
}

.skill-rows {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.skill-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  border-radius: 8px;
}

.skill-row:hover {
  background: var(--_hover);
}

.skill-row-open {
  display: grid;
  gap: 2px;
  flex: 1;
  min-width: 0;
  padding: 8px 10px;
  border: none;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: start;
  cursor: pointer;
}

.skill-row-name {
  font-family: var(--_code-font);
  font-size: var(--_text-sm);
  font-weight: 600;
}

/* One line of a longer text, cut rather than wrapped. */
.skill-row-desc,
.routine-question {
  color: var(--_muted);
  font-size: var(--_text-sm);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.skill-row-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  color: var(--_muted);
  font-size: var(--_text-xs);
}

/* In the muted ink its description has already. Faded, neither held 4.5:1. */
.skill-row--off .skill-row-name {
  color: var(--_muted);
}

.skill-row > .skill-editor-btn {
  margin-block-start: 8px;
  margin-inline-end: 8px;
  flex: 0 0 auto;
}

.skill-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  padding: 32px 12px;
  text-align: center;
}

.skill-empty h3 {
  margin: 0;
  font-size: var(--_text-md);
}

.skill-empty p {
  margin: 0;
  color: var(--_muted);
  max-width: 32ch;
}

.skill-empty code {
  white-space: nowrap;
  unicode-bidi: plaintext;
}

.skill-form {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.skill-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 0;
  padding: 0;
  border: none;
  min-width: 0;
}

.skill-field-label {
  padding: 0;
  font-size: var(--_text-sm);
  font-weight: 600;
}

.skill-field input[type="text"],
.skill-field textarea,
.skill-form select,
.skill-field > input {
  box-sizing: border-box;
  width: 100%;
  padding: 6px 8px;
  border: 1px solid var(--_border);
  border-radius: 6px;
  background: var(--_input-bg);
  color: inherit;
  font: inherit;
}

.skill-field-hint,
.skill-switch small {
  color: var(--_muted);
  font-size: var(--_text-xs);
}

.skill-field-error,
.skill-form-error {
  color: var(--_danger-text);
  font-size: var(--_text-sm);
}

.skill-switch {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 6px 0;
  cursor: pointer;
}

.skill-switch span {
  display: flex;
  flex-direction: column;
}

.skill-switch b {
  font-weight: 500;
}

/* What a view says, and the question it asks before a write. */
.skill-notice,
.routine-confirm {
  padding: 8px 10px;
  border-radius: 6px;
  background: var(--_wash);
  font-size: var(--_text-sm);
}

.routine-confirm {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
}

.routine-confirm p {
  flex-basis: 100%;
  margin: 0;
  overflow-wrap: anywhere;
}

/* A question takes focus itself, so it needs a ring where a key opened it. */
.routine-confirm:focus-visible {
  outline: 2px solid var(--_ring);
  outline-offset: -2px;
}

/* The end of a footer: the primary action with the button before it, which move
   to a second line together where the first is full. */
.skill-editor-grow {
  display: flex;
  flex: auto;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}

/* Off, or waiting for another button's write. The one that is working keeps its full ink. */
:where(.panel-view) .skill-editor-btn:is(:disabled, [aria-disabled="true"]:not(.busy-button)) {
  opacity: var(--_disabled-opacity);
  cursor: default;
}

/* Held while it is written: the whole form, or the fields beside the question that is. */
.skill-form[inert],
.skill-form [inert] {
  opacity: var(--_disabled-opacity);
}

.skill-editor-btn--block {
  flex: 1;
}
`;
