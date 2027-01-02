/** The line about arguments a card that asks leaves out, for each stylesheet that draws one. */
export const NOT_SHOWN_LINE_STYLES = `
/* On a card that asks: how many arguments its list leaves out, before View raw. In
   the card's full colour, as a person must not pass it over. Empty while the raw
   text shows, and then no part rule of a page gives it a box. */
.arguments-not-shown {
  color: var(--_fg);
  font-size: 12px;
  overflow-wrap: anywhere;
}

.arguments-not-shown:empty {
  display: none !important;
}
`;

/** The row that holds the line and its View raw control. */
export const NOT_SHOWN_ROW_STYLES = `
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
`;
