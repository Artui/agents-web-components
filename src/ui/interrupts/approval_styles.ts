// The approval card that gates a server-side tool call.
export const APPROVAL_STYLES: string = `
/* Approval card — the server-side-tool gate (approve/deny an interrupt). */
.approval {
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

/* The card takes focus itself when nothing on the page holds it. The ring sits
   inside the border, so a tool card's clipped edge cannot cut it. */
.approval:focus-visible {
  outline: 2px solid var(--_ring);
  outline-offset: -2px;
}

.approval[data-resolved] {
  opacity: 0.7;
  border-color: var(--_border);
}

/* A question keeps the lines it was written on, and a long word in one breaks
   instead of leaving the card. */
.approval-body {
  font-weight: 600;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.approval .tool-call-raw-toggle {
  display: block;
  margin-inline-start: auto;
  font-size: 12px;
}

/* Wraps so that in a narrow card, where the card sits inside a tool card,
   Approve drops under Deny rather than pushing Deny out of the card. */
.approval-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  justify-content: flex-end;
}

/* The decision, at the end of the card where the buttons were. */
.approval-decision {
  color: var(--_muted);
  font-size: 0.85em;
  font-style: italic;
  text-align: end;
}

/* Many levels in a narrow card scroll sideways inside it, rather than run past its edge. */
.approval-edit > .tool-call-fields {
  overflow-x: auto;
}

/* This list has no box of its own, and what is past the levels it opens can be a
   screen or more of JSON in a narrow column, with the buttons under it. So that
   scrolls in its place, under the shade that says it goes on. */
.approval-edit > .tool-call-fields .tool-call-field-value[data-kind="json"] {
  max-height: 160px;
  overflow-y: auto;
  background:
    linear-gradient(var(--_bg), var(--_bg)) bottom / 100% 14px no-repeat local,
    linear-gradient(to top, color-mix(in srgb, var(--_fg) 30%, transparent), transparent) bottom /
      100% 12px no-repeat scroll,
    var(--_bg);
}

/* The approval form, under approveWithEdits with an argument projection: the
   call read as a labelled list, the two ways to edit it, and a field per
   argument. A field stacks its label over its control, which the column
   stretches to the card's width whatever its intrinsic width (a select's is its
   longest choice), so a narrow card holds every control inside it. */
.approval-modes {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.approval-fields {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.approval-field {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.approval-field-label {
  color: var(--_muted);
  font-size: 0.85em;
  overflow-wrap: anywhere;
}

.approval-field-input {
  box-sizing: border-box;
  border: 1px solid var(--_border);
  border-radius: 6px;
  padding: 6px 8px;
  font: inherit;
  background: var(--_input-bg);
  color: var(--_fg);
}

textarea.approval-field-input {
  resize: vertical;
}

.approval-field-input:focus-visible {
  outline: 2px solid var(--_ring);
  outline-offset: 1px;
}

.approval-field-input[aria-invalid="true"] {
  border-color: var(--_danger);
}

/* A checkbox sits before its label on one line rather than under it. */
.approval-field[data-kind="checkbox"] {
  flex-direction: row-reverse;
  justify-content: flex-end;
  align-items: center;
  gap: 8px;
}

.approval-field[data-kind="checkbox"] .approval-field-input {
  margin: 0;
}

/* Always allow on a connector's call: the box before its label on one line, a
   long tool name wrapping inside the card rather than past it; the line that
   replaces it when the write is refused or fails reads like the provenance line,
   and so does the line shown in the box's place on a shared connector's card, or
   for a tool the caller may not always allow. */
.approval-always {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  min-width: 0;
  font-size: 0.85em;
  overflow-wrap: anywhere;
  cursor: pointer;
}

.approval-always input {
  flex: none;
  margin: 0;
}

.approval-always-note,
.approval-always-asks {
  color: var(--_muted);
  font-size: 0.85em;
  overflow-wrap: anywhere;
}

/* Each class above that declares a display keeps the hidden attribute working. */
.approval-always[hidden],
.approval-modes[hidden],
.approval-fields[hidden],
.approval-field[hidden],
.approval-args[hidden],
.approval-error[hidden],
.confirm-args[hidden] {
  display: none !important;
}
`;
