// How this works: a row for each feature, under the welcome's list of facts.
export const HOW_IT_WORKS_STYLES: string = `
.how-rows {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
}

.welcome-facts + .how-rows {
  margin-block-start: 12px;
}

.how-row {
  display: flex;
  align-items: center;
  gap: var(--_space);
  padding-block: 12px;
  border-block-start: 1px solid var(--_border);
}

.how-words {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}

.how-name {
  font-weight: 600;
}

.how-text {
  color: var(--_ink-2);
  font-size: var(--_text-sm);
  text-wrap: pretty;
}

/* A button or a link, in one size: a link counts its padding beside its height. */
.how-open {
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  flex: none;
  text-decoration: none;
}
`;
