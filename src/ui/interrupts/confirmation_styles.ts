// The confirmation card for a destructive client tool, and the editable
// arguments an approval shares with it.
export const CONFIRMATION_STYLES: string = `
/* Inline confirmation card — lives in the transcript, no overlay. */
.confirm {
  align-self: stretch;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  background: var(--_bg);
  border: 1px solid var(--_accent);
  border-radius: 10px;
}

/* Focused itself when nothing on the page holds focus, as the approval card is. */
.confirm:focus-visible {
  outline: 2px solid var(--_ring);
  outline-offset: -2px;
}

.confirm[data-resolved] {
  opacity: 0.7;
  border-color: var(--_border);
}

/* A question keeps the lines it was written on, and a long word in one breaks
   instead of leaving the card. */
.confirm-body {
  font-weight: 600;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.confirm-args {
  margin: 0;
  padding: 8px 10px;
  max-height: 140px;
  overflow: auto;
  font-size: 12px;
  font-family: ui-monospace, "SF Mono", Menlo, monospace;
  background: var(--_assistant-bg);
  border-radius: 8px;
  white-space: pre-wrap;
  word-break: break-word;
}

/* The labelled list, in the card's own face: only the exact text is code. Taller
   than that text, since it is what the person reads before they answer. */
.confirm-args[data-formatted] {
  max-height: 260px;
  font-family: inherit;
  white-space: normal;
}

/* The tool card's own control, at the size of this card's text. Above the
   arguments, so it is not beside the buttons that answer. */
.confirm > .tool-call-raw-toggle {
  align-self: flex-end;
  font-size: 12px;
}

.confirm-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  justify-content: flex-end;
}

.confirm-btn {
  border: 1px solid var(--_border);
  border-radius: 8px;
  padding: 8px 14px;
  font: inherit;
  font-weight: 600;
  cursor: pointer;
  background: var(--_bg);
  color: var(--_fg);
}

.confirm-btn:disabled {
  cursor: default;
  opacity: 0.6;
}

.confirm-btn--confirm {
  border-color: var(--_accent);
  background: var(--_accent);
  color: var(--_on-accent);
}

/* The session waiver. Deliberately the quietest of the three: it is the widest
   decision on the card, so it should be reachable without being the one the eye
   lands on when the user means to say yes once. */
.confirm-btn--always {
  font-weight: 500;
  opacity: 0.85;
}

.confirm-btn--always:hover,
.confirm-btn--always:focus-visible {
  opacity: 1;
}

/* Editable arguments on an approval card. A plain field rather than a code
   editor: it holds the JSON a card already displays, and the only interaction
   is correcting a value before letting the call run. */
.approval-edit {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.approval-args {
  box-sizing: border-box;
  width: 100%;
  resize: vertical;
  border: 1px solid var(--_border);
  border-radius: 8px;
  padding: 8px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.85em;
  background: var(--_bg);
  color: var(--_fg);
}

.approval-args:focus-visible {
  border-color: var(--_accent);
  outline: none;
}

.approval-error {
  font-size: 0.85em;
  color: var(--_danger);
}

/* Message action row. Sits under a finished assistant bubble.
`;
