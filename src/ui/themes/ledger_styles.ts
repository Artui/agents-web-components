// The ledger theme's structure: rules, square corners, serif and monospace, and buttons and
// labels in monospace capitals.
export const LEDGER_STYLES: string = `
/* ── Ledger ──────────────────────────────────────────────────────────────
   Structure only; the tokens are in ledger_tokens. Serif for what the
   agent says, monospace for what the machine did. */

:host([theme~="ledger"]) .chat {
  line-height: var(--_leading);
  border-color: var(--_line-strong);
}

:host([theme~="ledger"]) .header {
  padding-block: 8px;
  padding-inline: 14px 10px;
  border-bottom-color: var(--_line-strong);
}

:host([theme~="ledger"]) .header-title {
  font-family: var(--_code-font);
  font-size: var(--_text-xs);
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

:host([theme~="ledger"]) .header-title::before {
  content: "";
  display: inline-block;
  width: 7px;
  height: 7px;
  margin-inline-end: 8px;
  background: var(--_accent);
  vertical-align: 1px;
}

/* Both inks yield once the host sets the header text, since the header behind
   them is then the host's colour (see the switches in the token defaults). */
:host([theme~="ledger"]) .header-btn {
  color: var(--_header-fg-set, var(--_ink-3));
  border-radius: 3px;
}

:host([theme~="ledger"]) .header-btn:hover {
  color: var(--_header-fg-set, var(--_fg));
}

:host([theme~="ledger"]) .message--user {
  align-self: stretch;
  max-width: 100%;
  margin-top: 6px;
  padding-block: 2px;
  padding-inline: 12px 0;
  border-inline-start: 2px solid var(--_fg);
  font-weight: 500;
}

:host([theme~="ledger"]) .message--user + .answer,
:host([theme~="ledger"]) .answer + .message--user {
  margin-top: 4px;
}

:host([theme~="ledger"]) .answer + .message--user {
  border-top: 0;
}

:host([theme~="ledger"]) .message--assistant {
  padding: 0;
  max-width: 100%;
  font-family: var(--_serif);
  font-size: var(--_text-lg);
  line-height: 1.5;
}

:host([theme~="ledger"]) .message--assistant a,
:host([theme~="ledger"]) :is(.child-report-body a, .child-report-toggle, .child-report-link) {
  color: var(--_accent-ink);
}

:host([theme~="ledger"]) .thoughts-toggle {
  font-family: var(--_code-font);
  font-size: var(--_text-xs);
  letter-spacing: 0.01em;
}

/* The step group's row reads as a ledger heading. Unscoped to grouped mode:
   a card mode hides the row and drops the list's box, so neither reaches a
   flattened card. */
:host([theme~="ledger"]) .tool-group-head {
  font-family: var(--_code-font);
  font-size: var(--_text-xs);
  border-radius: 2px;
  text-transform: uppercase;
  letter-spacing: 0.06em;
}

:host([theme~="ledger"]) .tool-group-list {
  border-inline-start: 1px dashed var(--_line-strong);
}

:host([theme~="ledger"]) .chart-block {
  border-top: 1px solid var(--_line-strong);
  border-bottom: 1px solid var(--_line);
  padding: 8px 0;
}

:host([theme~="ledger"]) .chart-title {
  font-family: var(--_code-font);
  font-size: var(--_text-xs);
  text-transform: uppercase;
  letter-spacing: 0.08em;
}

:host([theme~="ledger"]) .input-row {
  padding-block: 10px;
  border-top: 1px solid var(--_line-strong);
}

:host([theme~="ledger"]) .composer {
  border-color: var(--_line-strong);
}

:host([theme~="ledger"]) .composer:focus-within {
  border-color: var(--_fg);
}

:host([theme~="ledger"]) .send {
  border-radius: 3px;
}

:host([theme~="ledger"]) :is(.suggestion-chip, .skill-chip) {
  background: transparent;
  border: 1px solid var(--_line-strong);
  color: var(--_ink-2);
  border-radius: 2px;
  font-family: var(--_code-font);
  font-size: var(--_text-xs);
  padding: 3px 8px;
}

:host([theme~="ledger"]) :is(.suggestion-chip, .skill-chip):hover {
  border-color: var(--_fg);
  color: var(--_fg);
}

/* Every card that asks is one card. */
:host([theme~="ledger"]) :is(.approval, .question, .confirm) {
  border: 1px solid var(--_fg);
  border-inline-start: 3px solid var(--_accent);
  border-radius: 2px;
  padding: 10px 12px;
  gap: 10px;
  background: var(--_bg);
}

:host([theme~="ledger"]) :is(.approval, .question)[data-resolved] {
  border-color: var(--_border);
}

/* What a person presses is lettered as the header's title is. The strings stay as they are
   written, so only the sheet makes them capitals. */
:host([theme~="ledger"])
  :is(
    .skill-editor-btn,
    .code-copy,
    .jump-latest,
    .quote-selection,
    .mcp-app-view-exit,
    .run-notice-undo,
    .model-file-download,
    [part~="a2ui-button-control"],
    [part~="a2ui-save-button"],
    [part~="a2ui-save-submit"],
    [part~="a2ui-save-close"],
    [part~="a2ui-save-offer"]
  ) {
  /* Smaller than the text around it, and a host's own size for that text still sets it. */
  --_text-sm: var(--ag-ui-text-sm, 11px);
  font-family: var(--_code-font);
  font-size: var(--_text-sm);
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

/* The corner of these is a fixed one in the base sheet. Their size is 11px beside the theme's own
   text, and a host's size for that text still sets it. */
:host([theme~="ledger"]) :is(.code-copy, .jump-latest, .quote-selection) {
  border-radius: var(--_control-radius);
  font-size: calc(var(--_font-size) * 11 / 13);
}

:host([theme~="ledger"]) .code-copy {
  font-size: calc(var(--_text-lg) * 22 / 29);
}

/* These took the card's own size, so a host's size for the chat still sets it. */
:host([theme~="ledger"]) :is(.approval, .question) .skill-editor-btn {
  --_font-size: var(--ag-ui-font-size, var(--ag-ui-text-md, 11px));
  font-size: var(--_font-size);
}

:host([theme~="ledger"]) .confirm-btn {
  --_text-xs: var(--ag-ui-text-xs, 11px);
  padding: 5px 12px;
  font-size: var(--_text-xs);
  border-color: var(--_line-strong);
}

:host([theme~="ledger"]) .confirm-btn--confirm {
  border-color: var(--_accent);
}

/* Picked rather than pressed: monospace, in the letters they are written in. */
:host([theme~="ledger"]) :is(.routine-day, .connector-seg-btn),
:host([theme~="ledger"]) [data-display="chips"] [part~="a2ui-choice-picker-option"] {
  font-family: var(--_code-font);
}

:host([theme~="ledger"]) :is(.routine-day, .connector-seg),
:host([theme~="ledger"]) [data-display="chips"] [part~="a2ui-choice-picker-option"] {
  border-radius: var(--_control-radius);
}

/* A field has the stronger line, unless the host set one. The alias changes and not the line, so
   that a refused field stays red and the one in focus keeps the accent. */
:host([theme~="ledger"])
  :is(
    .approval-field-input,
    .approval-args,
    .question-input,
    .subagent-reply-input,
    .drawer-rename-input,
    .drawer-filter,
    [part~="a2ui-text-field-input"],
    [part~="a2ui-choice-picker-filter"],
    [part~="a2ui-save-input"]
  ),
:host([theme~="ledger"]) :is(.skill-field, .skill-form) :is(input, textarea, select) {
  --_border: var(--ag-ui-border, var(--_line-strong));
  border-radius: 2px;
}

:host([theme~="ledger"]) :is(.attachment-chip, .routine-confirm),
/* A card in a step group has the group's edges and no corner of its own. */
:host([theme~="ledger"]) .tool-call:not(.tool-group .tool-call) {
  border-radius: 2px;
}

/* The ones a public radius already drives keep reading it. */
:host([theme~="ledger"]) :is(.connect-row, .drawer-filter) {
  --_radius: var(--ag-ui-radius, 2px);
  border-radius: var(--_radius);
}

:host([theme~="ledger"]) :is(.drawer-new, .connect-row-button) {
  --_control-radius: var(--ag-ui-control-radius, var(--ag-ui-radius, 2px));
}

:host([theme~="ledger"]) :is(.mcp-app-view-exit, .run-notice-undo, .model-file-download) {
  --_radius: var(--ag-ui-radius, var(--_control-radius));
}

/* The clear line stays, for a page that colours it and for forced colours. */
:host([theme~="ledger"]) :is(.skill-row-scope, .connector-tag, .routine-destructive) {
  padding: 0;
  border-radius: 0;
  background: none;
  font-family: var(--_code-font);
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

:host([theme~="ledger"]) .launcher {
  border: 0;
}
`;
