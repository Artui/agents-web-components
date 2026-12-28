// The code theme's look: small corners, question cards with a green edge, and
// labels in brackets. The rest of its structure is the base stylesheet, as classic's is.
export const CODE_STYLES: string = `
/* ── Code ─────────────────────────────────────────────────────────────────
   3px on what a person presses or fills in, and on a tool's card. A text
   button and the message box take it from code_tokens. The panel, the bubbles
   and the launcher keep their own. */
:host([theme~="code"])
  :is(
    .send,
    .attach-btn,
    .voice-btn,
    .place,
    .place-toggle,
    .reference,
    .reference-remove,
    .header-btn,
    .message-action,
    .code-copy,
    .jump-latest,
    .quote-selection,
    .suggestion-chip,
    .skill-chip,
    .attachment-chip,
    .attachment-chip-remove,
    .attachment-chip-retry,
    .drawer-close,
    .drawer-row-rename,
    .drawer-row-delete,
    .drawer-rename-input,
    .tool-group-head,
    .tool-group-stop,
    .routine-day,
    .connector-seg,
    .approval-args,
    .approval-field-input,
    .question-input,
    .subagent-reply-input,
    [part~="a2ui-text-field-input"],
    [part~="a2ui-choice-picker-filter"],
    [part~="a2ui-save-input"]
  ),
:host([theme~="code"]) :is(.skill-field, .skill-form) :is(input, textarea, select),
:host([theme~="code"]) [data-display="chips"] [part~="a2ui-choice-picker-option"],
/* A card in a step group has the group's edges and no corner of its own. */
:host([theme~="code"]) .tool-call:not(.tool-group .tool-call),
/* Doubled classes, for weight over the rule each of these restates. */
:host([theme~="code"]) .header-menu .header-btn,
:host([theme~="code"]) .reference .reference-include.reference-include {
  border-radius: 3px;
}

/* The ones a public radius already drives keep reading it: only the alias changes, on each alone. */
:host([theme~="code"]) .queued-chip {
  --_msg-radius: var(--ag-ui-msg-radius, 3px);
}

:host([theme~="code"]) :is(.connect-row, .drawer-filter) {
  --_radius: var(--ag-ui-radius, 3px);
}

:host([theme~="code"]) :is(.drawer-new, .connect-row-button) {
  --_control-radius: var(--ag-ui-control-radius, var(--ag-ui-radius, 3px));
}

:host([theme~="code"]) :is(.mcp-app-view-exit, .run-notice-undo, .model-file-download) {
  --_radius: var(--ag-ui-radius, var(--_control-radius));
}

/* An accent line all round read as focus, so the accent is one edge. It goes
   grey with the rest once the card is answered. */
:host([theme~="code"]) :is(.approval, .question, .confirm) {
  border-color: var(--_border);
  border-inline-start: 3px solid var(--_accent);
  border-radius: 3px;
}

:host([theme~="code"]) :is(.approval, .question)[data-resolved] {
  border-inline-start-color: var(--_border);
}

/* The clear line stays, for a page that colours it and for forced colours. */
:host([theme~="code"]) :is(.skill-row-scope, .connector-tag, .routine-destructive) {
  flex-wrap: nowrap;
  gap: 0;
  padding: 0;
  border-radius: 0;
  background: none;
}

/* The empty alternative text keeps the brackets from being read out. A browser
   without that syntax drops the second line and keeps the first. */
:host([theme~="code"]) :is(.skill-row-scope, .connector-tag, .routine-destructive)::before {
  content: "[";
  content: "[" / "";
}

:host([theme~="code"]) :is(.skill-row-scope, .connector-tag, .routine-destructive)::after {
  content: "]";
  content: "]" / "";
}
`;
