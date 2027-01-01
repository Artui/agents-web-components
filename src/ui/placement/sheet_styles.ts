import { FORCED_CHOSEN } from "../shell/forced_styles.js";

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

/* Closed, the sheet waits below the bottom edge, so opening rises from it
   instead of playing the desktop placement's slide or scale. The collapsed
   attribute is in the selector for weight over the sidebar's rail transforms
   (host rules of five attributes at most), not for scope; the strip is left
   out so its own rule, which keeps the panel in place, never has to win.
   The fade the collapse sets stays: opacity is not what travels, and the
   panel is off screen for most of it. Reduced motion needs nothing here:
   the transition is the one the whole sheet shortens to a frame. */
:host([data-narrow][data-small-viewport="sheet"][placement="floating"][collapsed]:not([data-sheet-peek])) .chat,
:host([data-narrow][data-small-viewport="sheet"][placement="bottom-left"][collapsed]:not([data-sheet-peek])) .chat,
:host([data-narrow][data-small-viewport="sheet"][placement="sidebar"][collapsed]:not([data-sheet-peek])) .chat,
:host([data-narrow][data-small-viewport="sheet"][placement="side"][collapsed]:not([data-sheet-peek])) .chat,
:host([data-narrow][data-small-viewport="sheet"]:not([placement])[collapsed]:not([data-sheet-peek])) .chat,
:host([data-narrow][data-small-viewport="sheet"][placement=""][collapsed]:not([data-sheet-peek])) .chat {
  transform: translateY(100%);
}

/* A drag sets the height every frame; easing toward each write would make
   the sheet trail the finger. Same weight as the shape and after it. */
:host([data-narrow][data-small-viewport="sheet"][data-sheet-dragging]) {
  transition: none;
}

/* The handle is the panel's first child. Hidden unless the sheet is open or
   resting on its strip, so a desktop width never shows a grip with nothing to
   resize. The header and the handle take the drag, so neither scrolls the
   page behind. */
[part~="sheet-handle"] {
  display: none;
}

:host([data-narrow][data-small-viewport="sheet"][data-sheet]) [part~="sheet-handle"]:not([hidden]),
:host([data-narrow][data-small-viewport="sheet"][data-sheet-peek]) [part~="sheet-handle"]:not([hidden]) {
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

:host([data-narrow][data-small-viewport="sheet"][data-sheet]) [part~="sheet-handle"]::before,
:host([data-narrow][data-small-viewport="sheet"][data-sheet-peek]) [part~="sheet-handle"]::before {
  content: "";
  width: 36px;
  height: 4px;
  border-radius: 2px;
  background: var(--_line-strong);
}

:host([data-narrow][data-small-viewport="sheet"][data-sheet]) [part~="sheet-handle"]:focus-visible,
:host([data-narrow][data-small-viewport="sheet"][data-sheet-peek]) [part~="sheet-handle"]:focus-visible {
  outline: 2px solid var(--_ring);
  outline-offset: -2px;
}

:host([data-narrow][data-small-viewport="sheet"][data-sheet]) .header {
  touch-action: none;
}

/* The backdrop is the panel's sibling, shown at every dimmed detent, where
   the sheet is modal, and during a drag toward one: fixed to the screen and
   behind the panel inside the host's own stacking context, so the page
   above shows the dim and a tap there lands on it rather than on the page.
   The controller marks it hidden, and writes its opacity inline while a
   drag runs; letting go eases that opacity to the detent's.

   Hidden does not remove it: it stays laid out at opacity 0 so the dim
   fades in and out over the sheet's own motion. Visibility flips after the
   fade, and pointer events stop at once, so a fading-out dim takes no tap.
   Opacity and visibility, not display with a discrete transition, because
   the floors predate it in Firefox. Reduced motion shortens --_motion to a
   frame, which is the whole of its story. */
[part~="backdrop"] {
  display: none;
}

:host([data-narrow][data-small-viewport="sheet"]) [part~="backdrop"] {
  display: block;
  position: fixed;
  inset: 0;
  z-index: -1;
  background: var(--_sheet-backdrop);
  opacity: 1;
  visibility: visible;
  pointer-events: auto;
  transition: opacity var(--_motion) var(--_ease);
}

:host([data-narrow][data-small-viewport="sheet"]) [part~="backdrop"][hidden] {
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  transition:
    opacity var(--_motion) var(--_ease),
    visibility 0s linear var(--_motion);
}

/* After the two above and at the same weight, so a drag's inline writes land
   at once: easing toward each would make the dim trail the finger. */
:host([data-narrow][data-small-viewport="sheet"][data-sheet-dragging]) [part~="backdrop"] {
  transition: none;
}

/* The strip (collapse-to="peek"): the closed sheet resting at the bottom edge
   as its handle and one row, the title, the unread badge, the running mark
   and the history button. The panel stays drawn, so the collapse rules that
   hide it, the launcher that would replace it and the host's dropped pointer
   events are each restated here; the collapsed attribute is in the selector
   for weight over the sidebar's rail, not for scope. 68px is the handle's 20
   and the row's 48, so strip to detent is one height transition. Nothing
   dims: the backdrop only shows at an open detent. */
.sheet-strip {
  display: none;
}

:host([data-collapsed-to="peek"]) .launcher {
  display: none;
}

:host([data-narrow][data-small-viewport="sheet"][data-sheet-peek][collapsed]) {
  width: var(--_width);
  height: 68px;
  max-height: none;
  pointer-events: auto;
}

:host([data-narrow][data-small-viewport="sheet"][data-sheet-peek][collapsed]) .chat {
  opacity: 1;
  transform: none;
  visibility: visible;
}

:host([data-narrow][data-small-viewport="sheet"][data-sheet-peek][collapsed]) .chat > :not(.sheet-handle, .sheet-strip) {
  display: none;
}

:host([data-narrow][data-small-viewport="sheet"][data-sheet-peek][collapsed]) .sheet-strip {
  display: flex;
  flex: none;
  align-items: center;
  gap: 4px;
  box-sizing: border-box;
  height: 48px;
  padding: 0 8px 4px;
  background: var(--_header-bg);
  touch-action: none;
}

.sheet-strip-title {
  display: inline-flex;
  flex: 1 1 auto;
  align-items: center;
  gap: 8px;
  min-width: 0;
  height: 40px;
  padding: 0 10px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--_fg);
  font: inherit;
  font-weight: 600;
  text-align: start;
  cursor: pointer;
}

.sheet-strip-label {
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.sheet-strip-badge {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  min-width: var(--_badge-size);
  height: var(--_badge-size);
  padding: 0 5px;
  border-radius: 999px;
  background: var(--_badge-bg);
  color: var(--_badge-fg);
  font-size: var(--_badge-font-size);
  font-weight: 600;
  line-height: 1;
}

.sheet-strip-badge[hidden] {
  display: none !important;
}

/* The running mark, as on the bar: the element reflects a run as data-running. */
:host([data-running]) .sheet-strip-title::after {
  content: "";
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--_accent);
  animation: ag-ui-dock-running 1.2s ease-in-out infinite;
}

/* The waiting mark in its place, as on the bar. */
:host([data-asking]) .sheet-strip-title::after {
  content: none;
}

@media (prefers-reduced-motion: reduce) {
  :host([data-running]) .sheet-strip-title::after {
    animation: none;
  }
}

.sheet-strip-history {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  padding: 0;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--_muted);
  font: inherit;
  cursor: pointer;
}

.sheet-strip-title:hover,
.sheet-strip-history:hover {
  background: var(--_wash);
}

.sheet-strip-title:focus-visible,
.sheet-strip-history:focus-visible {
  outline: 2px solid var(--_ring);
  outline-offset: -2px;
}

/* A count, drawn as the inbox draws its own. The ring holds it off what it sits on, and is
   important because the pair colours the outline too. */
@media (forced-colors: active) {
  .sheet-strip-badge {${FORCED_CHOSEN}
    outline: 2px solid Canvas !important;
  }

  :host([data-running]) .sheet-strip-title::after {
    forced-color-adjust: none;
    background: CanvasText;
  }
}
`;
