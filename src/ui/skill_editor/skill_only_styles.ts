// What only the skill editor draws: its scopes, its slash name and body, and the question a
// move to another scope asks. Apart, so that the other two editors do not carry it.
export const SKILL_ONLY_STYLES: string = `
/* The name and its scope badge share a line; a long name wraps rather than
   pushing the badge out of the row. */
.skill-row-line {
  display: flex;
  align-items: baseline;
  gap: 6px;
  min-width: 0;
}

.skill-row-line > .skill-row-name {
  min-width: 0;
  overflow-wrap: anywhere;
}

.skill-row-scope {
  flex: 0 0 auto;
  color: var(--_muted);
}

/* Who manages a skill: the words, or the page's own content in their place. */
.skill-managed {
  color: var(--_muted);
  font-size: var(--_text-xs);
  overflow-wrap: anywhere;
}

/* An image fits a narrow panel, and has room from the lines around it. */
.skill-managed ::slotted(*) {
  max-width: 100%;
  margin-block: 3px;
}

.skill-view-notice {
  display: grid;
  gap: 4px;
  overflow-wrap: anywhere;
}

.skill-view-notice p {
  margin: 0;
}

.skill-view-notice a {
  justify-self: start;
  color: inherit;
}

.skill-view-notice .skill-managed {
  color: inherit;
  font-size: inherit;
  font-weight: 600;
}

.skill-view {
  margin: 16px 0 0;
  overflow-wrap: anywhere;
}

.skill-view dt {
  font-size: var(--_text-sm);
  font-weight: 600;
}

/* As it was written, its line ends included. */
.skill-view dd {
  margin: 4px 0 16px;
  white-space: pre-wrap;
}

.skill-field-slash {
  display: flex;
  align-items: center;
  gap: 2px;
  font-family: var(--_code-font);
}

.skill-field--bad input[type="text"],
.skill-field--bad textarea {
  border-color: var(--_danger);
}

.skill-form-body {
  min-height: 160px;
  resize: vertical;
}

/* The scope and its button share a line, and wrap in a narrow panel. */
.skill-share-row,
.skill-create-scopes {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 12px;
  padding: 4px 0;
}

.skill-create-scope {
  display: flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
}

.skill-create-scope input {
  margin: 0;
}

.skill-share-question {
  margin: 4px 0;
}

.skill-share-question p:first-child {
  font-weight: 600;
}

.skill-share-question p[role="status"] {
  flex: 1;
  color: var(--_muted);
}

.skill-share-question .skill-editor-btn[aria-disabled="true"] {
  border-color: var(--_border);
}

.skill-share-unsaved {
  flex-basis: 100%;
  margin: 0;
}
`;
