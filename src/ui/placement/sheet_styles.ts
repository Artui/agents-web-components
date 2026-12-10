// The bottom-sheet phone shape: data-small-viewport="sheet" on a narrow host.
export const SHEET_STYLES: string = `
/* Bottom sheet: the opt-in phone shape, reached from the same six placements
   the full-bleed block above covers, so page and embedded stay untouched.

   Joined right after that block and at the same weight, so it wins by order:
   the width, the side insets and the keyboard handling are the full-bleed
   shape's, and only the height, the top and the corners change.

   The height is a fraction of the layout viewport, less the host's reserved
   edges and the top gap, rather than of --_viewport-height, which shrinks
   with the on-screen keyboard: a sheet at a detent keeps its size while the
   keyboard lifts it, and the cap is what clips its top. The detent and a
   drag in progress are host privates the controller writes inline: the drag
   height wins over the detent, and with neither the sheet opens at 0.6.

   The cap is the visible height less the gap, so with the keyboard up the
   sheet never runs above the screen; the bottom keeps --_keyboard-inset,
   which is the lift. Box properties rather than the size aliases, so the
   host's size and inset tokens, which every alias reads first, do not
   override the detent. */
:host([data-narrow][data-small-viewport="sheet"][placement="floating"]),
:host([data-narrow][data-small-viewport="sheet"][placement="bottom-left"]),
:host([data-narrow][data-small-viewport="sheet"][placement="sidebar"]),
:host([data-narrow][data-small-viewport="sheet"][placement="side"]),
:host([data-narrow][data-small-viewport="sheet"]:not([placement])),
:host([data-narrow][data-small-viewport="sheet"][placement=""]) {
  inset: auto var(--_viewport-inset-right) calc(var(--_viewport-inset-bottom) + var(--_keyboard-inset))
    var(--_viewport-inset-left);
  height: var(
    --_sheet-drag-height,
    calc(
      var(--_sheet-detent, 0.6) *
        (100dvh - var(--_viewport-inset-top) - var(--_viewport-inset-bottom) - var(--_sheet-top-gap))
    )
  );
  max-height: calc(var(--_viewport-height) - var(--_sheet-top-gap));
  --_panel-radius: var(--ag-ui-panel-radius, 16px);
  --_shadow: var(--ag-ui-shadow, 0 -4px 24px rgb(0 0 0 / 0.12));
  /* The side column contains its layout, which would make the host the box
     the backdrop is fixed to; the sheet's backdrop covers the screen. */
  contain: none;
  transition: height var(--_motion) var(--_ease);
}

/* Square at the bottom edge, which is the screen's. */
:host([data-narrow][data-small-viewport="sheet"][placement="floating"]) .chat,
:host([data-narrow][data-small-viewport="sheet"][placement="bottom-left"]) .chat,
:host([data-narrow][data-small-viewport="sheet"][placement="sidebar"]) .chat,
:host([data-narrow][data-small-viewport="sheet"][placement="side"]) .chat,
:host([data-narrow][data-small-viewport="sheet"]:not([placement])) .chat,
:host([data-narrow][data-small-viewport="sheet"][placement=""]) .chat {
  border-bottom-left-radius: 0;
  border-bottom-right-radius: 0;
}

/* A drag sets the height every frame; easing toward each write would make
   the sheet trail the finger. Same weight as the shape and after it. */
:host([data-narrow][data-small-viewport="sheet"][data-sheet-dragging]) {
  transition: none;
}

/* The handle is the panel's first child. Hidden unless the sheet is open, so
   a desktop width never shows a grip with nothing to resize. The header and
   the handle take the drag, so neither scrolls the page behind. */
[part~="sheet-handle"] {
  display: none;
}

:host([data-narrow][data-small-viewport="sheet"][data-sheet]) [part~="sheet-handle"]:not([hidden]) {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 20px;
  margin: 0;
  padding: 0;
  border: 0;
  background: var(--_header-bg);
  cursor: grab;
  touch-action: none;
}

:host([data-narrow][data-small-viewport="sheet"][data-sheet]) [part~="sheet-handle"]::before {
  content: "";
  width: 36px;
  height: 4px;
  border-radius: 2px;
  background: var(--_line-strong);
}

:host([data-narrow][data-small-viewport="sheet"][data-sheet]) [part~="sheet-handle"]:focus-visible {
  outline: 2px solid var(--_ring);
  outline-offset: -2px;
}

:host([data-narrow][data-small-viewport="sheet"][data-sheet]) .header {
  touch-action: none;
}

/* The backdrop is the panel's sibling, shown only at detent 1, where the
   sheet is modal: fixed to the screen and behind the panel inside the
   host's own stacking context, so the top gap shows the dim and a tap there
   lands on it rather than on the page. */
[part~="backdrop"] {
  display: none;
}

:host([data-narrow][data-small-viewport="sheet"][data-sheet="full"]) [part~="backdrop"]:not([hidden]) {
  display: block;
  position: fixed;
  inset: 0;
  z-index: -1;
  background: var(--_sheet-backdrop);
}
`;
