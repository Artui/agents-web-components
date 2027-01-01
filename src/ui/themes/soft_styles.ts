// The soft theme's structure: pills, tinted surfaces, rounded cards.
export const SOFT_STYLES: string = `
/* ── Soft ────────────────────────────────────────────────────────────────
   Structure only; the tokens are in soft_tokens, set before the density
   presets. */

:host([theme~="soft"]) .chat {
  line-height: var(--_leading);
  background: var(--_bg);
}

:host([theme~="soft"]) .header {
  border-bottom-color: transparent;
  padding-block: 14px 12px;
  padding-inline: 20px 16px;
}

:host([theme~="soft"]) .header-title {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  font-size: var(--_text-lg);
  font-weight: 600;
  letter-spacing: -0.015em;
}

:host([theme~="soft"]) .header-title::before {
  content: "";
  width: 22px;
  height: 22px;
  border-radius: 8px;
  background: linear-gradient(140deg, color-mix(in oklch, var(--_accent) 55%, var(--_bg)), var(--_accent));
}

/* Both inks yield once the host sets the header text, since the header behind
   them is then the host's colour (see the switches in the token defaults). */
:host([theme~="soft"]) .header-btn {
  color: var(--_header-fg-set, var(--_ink-3));
  border-radius: 10px;
}

:host([theme~="soft"]) .header-btn:hover {
  color: var(--_header-fg-set, var(--_accent-ink));
}

:host([theme~="soft"]) .messages {
  background: linear-gradient(var(--_tint), var(--_bg) 120px);
}

:host([theme~="soft"]) .message--user {
  border-radius: var(--_msg-radius);
  border-end-end-radius: 6px;
  padding: 9px 14px;
}

:host([theme~="soft"]) .message--assistant {
  padding: 0 2px;
  max-width: 100%;
}

:host([theme~="soft"]) .message--assistant a,
:host([theme~="soft"]) :is(.child-report-body a, .child-report-toggle, .child-report-link) {
  color: var(--_accent-ink);
}

/* The step group's row as a tinted pill. Unscoped to grouped mode: a card
   mode hides the row and drops the list's box, so neither reaches a
   flattened card. */
:host([theme~="soft"]) .tool-group-head {
  background: var(--_tint);
  border: 1px solid var(--_border);
  border-radius: 999px;
  padding-block: 5px;
  padding-inline: 9px 12px;
  margin-inline-start: 0;
}

:host([theme~="soft"]) .tool-group-head:hover {
  background: var(--_tint-2);
}

:host([theme~="soft"]) .tool-group-list {
  border-inline-start-color: var(--_tint-2);
  margin-inline-start: 14px;
}

:host([theme~="soft"]) .chart-block {
  background: var(--_bg);
  border: 1px solid var(--_border);
  border-radius: var(--_radius);
  padding: 12px 14px;
}

:host([theme~="soft"]) .input-row {
  border-top: 0;
  padding-block: 6px 16px;
}

:host([theme~="soft"]) .composer {
  padding: 8px;
  padding-inline-start: 14px;
  border-color: var(--_border);
  box-shadow: 0 6px 20px -10px color-mix(in oklch, var(--_accent) 35%, transparent);
}

:host([theme~="soft"]) .composer:focus-within {
  border-color: color-mix(in oklch, var(--_accent) 50%, var(--_bg));
  box-shadow: 0 0 0 4px var(--_tint-2);
}

:host([theme~="soft"]) .send {
  border-radius: 999px;
}

:host([theme~="soft"]) :is(.suggestion-chip, .skill-chip) {
  background: var(--_tint-2);
  border: 1px solid transparent;
  color: var(--_accent-ink);
  border-radius: 999px;
  font-weight: 500;
}

:host([theme~="soft"]) :is(.suggestion-chip, .skill-chip):hover {
  border-color: color-mix(in oklch, var(--_accent) 35%, var(--_bg));
}

/* Every card that asks for a decision is one card. */
:host([theme~="soft"]) :is(.approval, .question, .confirm) {
  background: var(--_tint);
  border-color: var(--_border);
  border-radius: 18px;
  padding: 16px;
}

:host([theme~="soft"]) .confirm {
  gap: 14px;
}

:host([theme~="soft"]) .confirm-btn {
  padding: 4px 16px;
}

:host([theme~="soft"]) .confirm-btn:not(.confirm-btn--confirm) {
  font-weight: 500;
}

/* The question an editor asks before a write. */
:host([theme~="soft"]) .routine-confirm {
  background: var(--_tint);
  border-radius: 14px;
}

/* A text field, not a checkbox: the browser draws that one itself. */
:host([theme~="soft"])
  :is(
    .approval-field-input,
    .approval-args,
    .question-input,
    .subagent-reply-input,
    .drawer-rename-input,
    .skill-form :is(input, textarea, select),
    [part~="a2ui-text-field-input"],
    [part~="a2ui-choice-picker-filter"],
    [part~="a2ui-save-input"]
  ) {
  border-radius: 12px;
}

/* This field follows the host's own radius, and is a field of the theme without one. */
:host([theme~="soft"]) .drawer-filter {
  --_radius: var(--ag-ui-radius, 12px);
}

:host([theme~="soft"]) :is(.drawer-new, .connect-row-button) {
  --_control-radius: var(--ag-ui-control-radius, var(--ag-ui-radius, max(22px, calc(var(--_control-size-lg) / 2))));
}

/* The two segments are one button. */
:host([theme~="soft"]) .connector-seg {
  border-radius: var(--_control-radius);
}

/* A label has the corner of a tag, so that it is not taken for a button. */
:host([theme~="soft"]) :is(.skill-row-scope, .connector-tag, .routine-destructive) {
  border-radius: 7px;
}

:host([theme~="soft"]) .skill-row-scope {
  background: var(--_tint-2);
  color: var(--_accent-ink);
}

/* A tint under the host's own answer tint. */
:host([theme~="soft"]) .attachment-chip {
  background: linear-gradient(var(--_assistant-bg), var(--_assistant-bg)) var(--_tint);
}

:host([theme~="soft"]) .launcher {
  border: 0;
  box-shadow: 0 14px 30px -12px color-mix(in oklch, var(--_accent) 70%, transparent);
}
`;
