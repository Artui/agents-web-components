// The connector line under a tool call's head. Drawn by the transcript, which
// never loads the connectors panel, so it sits in the built-in sheet right after
// the panel's slot, where it was the panel module's last rule.
export const CONNECTOR_PROVENANCE_STYLES: string = `
/* The connector a tool call came from, a line of its own under the card's head
   in every display mode. A full row too where a step group lays the card out as
   a wrapping row, so the name and host never squeeze the head. Here rather than
   beside the card's own rules because an approval card names a connector the
   same way. */
.connector-provenance {
  flex-basis: 100%;
  min-width: 0;
  font-family: var(--_font);
  font-size: var(--_text-xs);
  color: var(--_muted);
  overflow-wrap: anywhere;
}
`;
