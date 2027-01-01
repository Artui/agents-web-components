/**
 * The list's own rules, adopted after the widget's sheet, whose tokens, button
 * and message lines it uses. Its cards carry their own sheets.
 */
export const WIDGETS_STYLES = `
.list {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: var(--_space);
  min-width: 0;
  overflow-wrap: anywhere;
}
/* As many columns as fit the element, not the window, and one when it is narrower than a column. */
.widgets {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr));
  align-items: start;
  gap: var(--_pad);
  min-width: 0;
}
.widgets-print,
.widgets-print-status {
  align-self: flex-end;
}
.messages:focus {
  outline: none;
}
.messages:focus-visible {
  outline: 2px solid var(--_ring);
  outline-offset: 2px;
}
.empty-slot {
  display: block;
}
/* With the page's content shown the region takes no room, so its ring is drawn around that. */
.messages.emptied:focus-visible {
  outline: none;
}
.messages.emptied:focus-visible + .empty-slot {
  outline: 2px solid var(--_ring);
  outline-offset: 2px;
}
/* Heard, not seen: of a card that goes, that it is gone shows; of a sentence, the page's content. */
.heard,
.replaced {
  position: absolute;
  inset: 0 auto auto 0;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
`;
