// The named agents panel inside the full-panel view: it borrows the skill editor's rows, fields
// and buttons, and the routines' question.
export const NAMED_AGENTS_STYLES: string = `
.named-agent-row {
  align-items: center;
}

.named-agent-row > .skill-editor-btn {
  margin-block-start: 0;
}

.named-agent-mark {
  display: contents;
}

.named-agent-row > .named-agent-mark::slotted(*) {
  flex: none;
  margin-inline-start: 10px;
}

.named-agent-row-head,
.named-agent-head-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 8px;
  min-width: 0;
}

.named-agent-name {
  font-family: inherit;
  overflow-wrap: anywhere;
}

/* Two lines of what it is for: a description is a sentence or two. */
.named-agent-description {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  color: var(--_muted);
  font-size: var(--_text-sm);
}

.named-agent-reason {
  margin: 0;
  color: var(--_danger-text);
  font-size: var(--_text-sm);
  overflow-wrap: anywhere;
}

/* The state in a word. Only a dot tells on from the rest, so that a list of agents that are on stays quiet. */
.named-agent-state {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--_muted);
  font-size: var(--_text-xs);
  white-space: nowrap;
}

.named-agent-state::before {
  content: "";
  box-sizing: border-box;
  width: 7px;
  height: 7px;
  border: 1.5px solid currentColor;
  border-radius: 50%;
}

.named-agent-state[data-state="on"]::before {
  border-color: var(--_accent);
  background: var(--_accent);
}

.named-agent-search {
  box-sizing: border-box;
  width: 100%;
  min-height: var(--_control-size-md);
  margin-block-end: 8px;
  padding: 6px 10px;
  border: 1px solid var(--_border);
  border-radius: var(--_control-radius, 6px);
  background: var(--_input-bg);
  color: inherit;
  font: inherit;
}

.named-agent-page,
.named-agent-texts {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.named-agent-section {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.named-agent-head {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.named-agent-head-line .named-agent-state {
  font-size: var(--_text-md);
  color: var(--_fg);
}

.named-agent-heading {
  margin: 0;
  font-size: var(--_text-sm);
  font-weight: 600;
}

.named-agent-section > .skill-field-hint,
.named-agent-head > .named-agent-error {
  margin: 0;
}

/* On a line of its own above the footer's buttons. */
.named-agent-ask-unsaved {
  flex-basis: 100%;
  margin: 0;
}

.named-agent-ask-unsaved[hidden] {
  display: none !important;
}

.named-agent-text {
  margin: 0;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

.named-agent-form textarea {
  resize: vertical;
}

.named-agent-form-end {
  display: flex;
  justify-content: flex-end;
}

.named-agent-notice p {
  margin: 0;
}

.named-agent-notice p + p {
  margin-block-start: 4px;
}

/* The switch: a track, and a knob that the writing direction places. */
.named-agent-switch {
  position: relative;
  box-sizing: border-box;
  flex: none;
  width: 38px;
  height: 22px;
  margin-inline-start: auto;
  padding: 0;
  border: 1px solid var(--_muted);
  border-radius: 999px;
  background: transparent;
  color: var(--_muted);
  cursor: pointer;
}

.named-agent-switch::before {
  content: "";
  position: absolute;
  inset-block: 0;
  inset-inline-start: 3px;
  width: 14px;
  height: 14px;
  margin-block: auto;
  border-radius: 50%;
  background: currentColor;
}

.named-agent-switch[aria-checked="true"] {
  border-color: var(--_accent);
  background: var(--_accent);
  color: var(--_on-accent);
}

.named-agent-switch[aria-checked="true"]::before {
  inset-inline: auto 3px;
}

/* A shadow, so that the ring of a focused switch stays under the pointer. */
.named-agent-switch:hover:not([aria-disabled="true"]) {
  box-shadow: 0 0 0 3px var(--_hover);
}

.named-agent-switch:focus-visible {
  outline: 2px solid var(--_ring);
  outline-offset: 2px;
}

.named-agent-switch[aria-disabled="true"]:not(.busy-button) {
  opacity: var(--_disabled-opacity);
  cursor: default;
}

/* While it is being turned the ring stands where the knob was. */
button.named-agent-switch.busy-button {
  padding: 0;
}

.named-agent-switch.busy-button::before {
  content: none;
}

.named-agent-switch.busy-button > .busy-spinner {
  inset-inline: 0;
  margin: auto;
  font-size: 12px;
}

@media (pointer: coarse) {
  .named-agent-switch::after {
    content: "";
    position: absolute;
    inset: -11px -4px;
  }
}

.named-agent-limits {
  gap: 12px;
}

.named-agent-limits > .skill-editor-btn {
  align-self: flex-end;
}

.named-agent-amounts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(150px, 100%), 1fr));
  gap: 12px;
}

.named-agent-tool {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 4px 0;
  cursor: pointer;
}

.named-agent-tool input {
  flex: none;
  margin: 0;
  /* Its own font would make the line it is centred on a shorter one. */
  font: inherit;
  width: 14px;
  height: 14px;
  margin-block-start: calc((1lh - 14px) / 2);
}

.named-agent-tool > span {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0 8px;
  min-width: 0;
}

.named-agent-tool-name {
  overflow-wrap: anywhere;
}

.named-agent-amount-list {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 2px 12px;
  margin: 0;
}

.named-agent-amount-list dt {
  color: var(--_muted);
}

.named-agent-amount-list dd {
  margin: 0;
}

.named-agent-routines {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.named-agent-routine {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0 8px;
}

.named-agent-routine-name {
  overflow-wrap: anywhere;
}

.named-agent-handle {
  margin: 0;
  color: var(--_muted);
  font-size: var(--_text-xs);
}

.named-agent-handle code {
  font-family: var(--_code-font);
  overflow-wrap: anywhere;
  user-select: all;
}

.named-agent-form .skill-field [aria-invalid="true"],
.named-agent-limits .skill-field [aria-invalid="true"] {
  border-color: var(--_danger);
}

@media (forced-colors: active) {
  .named-agent-switch[aria-checked="true"],
  .named-agent-state[data-state="on"]::before {
    forced-color-adjust: none;
    border-color: Highlight;
    background: Highlight;
    color: HighlightText;
  }

  /* A background is given the page's colour here, which would hide the knob. */
  .named-agent-switch::before {
    forced-color-adjust: none;
    background: ButtonText;
  }

  .named-agent-switch[aria-checked="true"]::before {
    background: HighlightText;
  }
}
`;
