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

/* While there is more below the edge, a shade lies on it: some systems draw no
   scrollbar, and a person must know that they have not seen the whole call. The
   plain strip scrolls with the text and covers the shade at the end, over the
   card's own ground, as a theme may give this box a tint that lets it through. */
.confirm-args {
  background:
    linear-gradient(var(--_assistant-bg), var(--_assistant-bg)) bottom / 100% 14px no-repeat local,
    linear-gradient(var(--_bg), var(--_bg)) bottom / 100% 14px no-repeat local,
    linear-gradient(to top, color-mix(in srgb, var(--_fg) 30%, transparent), transparent) bottom /
      100% 12px no-repeat scroll,
    var(--_assistant-bg);
}

/* The labelled list, in the card's own face: only the exact text is code. Taller
   than that text, since it is what the person reads before they answer. */
.confirm-args[data-formatted] {
  max-height: 260px;
  font-family: inherit;
  white-space: normal;
}

/* The exact call reads from the left. What an embedded view asks to say is
   words, in the same box. */
.confirm:not([data-mcp-app-request="ui/message"]) > .confirm-args:not([data-formatted]) {
  direction: ltr;
}

/* The tool card's own control, at the size of this card's text. Above the
   arguments, so it is not beside the buttons that answer. */
.confirm > .tool-call-raw-toggle {
  align-self: flex-end;
  font-size: 12px;
}

/* That control after the line that says what the list leaves out. The line may wrap
   in a narrow card, and the control stays whole at the end of the row. */
.arguments-not-shown-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.arguments-not-shown-row > .tool-call-raw-toggle {
  flex: none;
  margin-inline-start: auto;
  font-size: 12px;
}

.confirm-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  justify-content: flex-end;
}

/* The buttons of every card that asks for a decision, over the size of a row's. A
   long answer wraps inside the card. */
:is(.approval, .confirm, .question) .skill-editor-btn {
  min-height: var(--_control-size-lg);
  padding: 4px 14px;
  border-radius: var(--_control-radius, 8px);
  font-size: inherit;
  white-space: normal;
  overflow-wrap: anywhere;
}

:is(.approval, .confirm, .question) .skill-editor-btn:disabled {
  cursor: default;
  opacity: var(--_disabled-opacity);
}

/* The ones that answer. */
.approval-btn,
.confirm-btn,
.question-btn {
  font-weight: 600;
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
  direction: ltr;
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
  color: var(--_danger-text);
}
`;
