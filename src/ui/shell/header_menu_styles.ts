// The header's More menu: the controls the row has no room for, as labelled rows.
export const HEADER_MENU_STYLES: string = `
/* A sibling of the header rather than inside it, so a press on its padding never
   starts a panel drag; placed under the header by an inline inset the menu sets
   as it opens. */
.header-menu {
  position: absolute;
  inset-inline-end: 8px;
  z-index: 7;
  display: flex;
  flex-direction: column;
  min-width: 11rem;
  max-width: calc(100% - 16px);
  padding: 4px;
  border: 1px solid var(--_border);
  border-radius: 8px;
  background: var(--_bg);
  color: var(--_fg);
  box-shadow: var(--_shadow-set, var(--_frame-shadow));
}

/* Closed, the menu is laid out and not drawn, not display: none: a style that hides
   one of its items then takes a size from it, which is what refits the header.
   Flat and clipped, so it adds nothing to scroll to in a short or narrow panel. */
.header-menu[hidden] {
  visibility: hidden;
  height: 0;
  min-width: 0;
  padding: 0;
  border-width: 0;
  overflow: hidden;
}

/* Said of each item too, and against the host: a part rule that makes the header's
   buttons visible would put these back in reach of a screen reader. */
.header-menu[hidden] > .header-btn {
  visibility: hidden !important;
}

/* A control in the menu is a row: its glyph, then its name, in the panel's ink
   rather than the header's, since the menu sits on the panel. The leading :host
   is there for weight, not scope: each theme restates the header button's ink
   at this weight, and this module comes after the themes. */
:host .header-menu .header-btn {
  width: auto;
  height: 32px;
  justify-content: flex-start;
  gap: 10px;
  padding: 0 10px;
  border-radius: 6px;
  color: var(--_fg);
  opacity: 1;
  font-size: 0.875rem;
  text-align: start;
}

:host .header-menu .header-btn:hover,
:host .header-menu .header-btn:focus-visible {
  color: var(--_fg);
  background: var(--_hover);
}

/* The header button's line-height is one font size, which the clip would cut
   the descenders at. */
.header-menu .header-btn::after {
  content: attr(aria-label);
  line-height: 1.4;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
`;
