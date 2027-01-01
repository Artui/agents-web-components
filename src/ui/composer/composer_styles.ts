// The composer: field, tool row, icon buttons, send and stop, and the glyph
// class every icon button and icon holder paints with.
export const COMPOSER_STYLES: string = `
/* ── Composer ───────────────────────────────────────────────────────────────
   One surface owns the border, the background and the focus ring; the field
   and its tool row sit inside it, rather than being siblings stretched to the
   textarea's height. */
.input-row {
  display: flex;
  padding: 12px;
  border-top: 1px solid var(--_border);
}

.composer {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 6px;
  padding-inline-start: 10px;
  background: var(--_input-bg);
  border: 1px solid var(--_border);
  border-radius: var(--_composer-radius);
  transition: border-color var(--_motion) var(--_ease);
}

.composer:focus-within {
  border-color: var(--_accent);
}

/* The field grows with its content (sized by #autoGrow) up to the ceiling,
   then scrolls. border-box keeps that measurement stable: with content-box the
   padding would be added to every scrollHeight read and the field would creep
   taller on each keystroke. */
.input {
  box-sizing: border-box;
  resize: none;
  max-height: var(--_composer-max-height);
  overflow-y: auto;
  /* Scrolling past the end of this must not scroll the page behind it. */
  overscroll-behavior: contain;
  padding: 6px 4px 2px;
  background: transparent;
  border: none;
  font: inherit;
  color: inherit;
  outline: none;
}

.composer-tools {
  display: flex;
  align-items: center;
  gap: 2px;
}

/* Icon buttons: quiet at rest, so the field is what the eye lands on. They
   keep their size when the row is short of width: the place chip beside them
   is what gives way. */
.attach-btn,
.voice-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: var(--_tool-btn-size);
  height: var(--_tool-btn-size);
  padding: 0;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--_muted);
  font: inherit;
  line-height: 1;
  cursor: pointer;
  transition:
    background-color var(--_motion) var(--_ease),
    color var(--_motion) var(--_ease);
}

.attach-btn:hover,
.voice-btn:hover {
  background: var(--_hover);
  color: var(--_fg);
}

.attach-btn:disabled {
  cursor: default;
  opacity: var(--_disabled-opacity);
}

/* The same trap the attachment tray carries a note about, two rules along: an
   author display beats the UA stylesheet's rule for the hidden property, so a
   button the element has explicitly hidden keeps laying out and painting. The
   clip is hidden until a host supplies an upload handler or an attachments URL,
   and without this it is a visible control that cannot do anything.

   The mic needs no such rule, and the asymmetry is worth knowing before adding
   one: it is not hidden when unconfigured, it is never built. The voice wiring
   returns before constructing the button, leaving only an empty voice slot that
   is display: contents. A hidden-state rule for the mic would match nothing. */
.attach-btn[hidden] {
  display: none !important;
}

/* The length counter, shown only near maxlength. It takes Send's push to the
   end, so the pair close the row together; it keeps its width, like the icon
   buttons, and the place chip gives way. Tabular figures stop it jittering as
   the count changes. Over the limit is reachable only by script, and reads as
   the danger colour. */
.composer-counter {
  flex: none;
  margin-inline-start: auto;
  padding: 0 6px;
  color: var(--_muted);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.composer-counter[hidden] {
  display: none !important;
}

.composer-counter[data-state="over"] {
  color: var(--_danger-text);
  font-weight: 600;
}

.composer-counter:not([hidden]) + .send {
  margin-inline-start: 0;
}

/* Send closes the row at its end: a circle, the only filled control in the
   composer, so "the thing that acts" reads at a glance. */
.send {
  margin-inline-start: auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: var(--_send-size);
  height: var(--_send-size);
  padding: 0;
  border: none;
  border-radius: 50%;
  background: var(--_accent);
  color: var(--_on-accent);
  font: inherit;
  line-height: 1;
  cursor: pointer;
  transition:
    background-color var(--_motion) var(--_ease),
    transform var(--_motion) var(--_ease-pop);
}

.send:hover {
  transform: scale(1.08);
}

.send:active {
  transform: scale(0.92);
}

.send:disabled {
  opacity: var(--_disabled-opacity);
  cursor: default;
  transform: none;
}

/* The composer button doubles as the Stop control while a run is in flight —
   same circle, different glyph, so nothing moves when a run starts. */
.send[data-state="running"] {
  background: var(--_muted);
  color: var(--_on-muted);
}

.send[data-state="idle"] .send-stop,
.send[data-state="running"] .send-send {
  display: none;
}

/* Stop while it waits for a page tool, and the mic while it transcribes: the
   button keeps its size, and the shared button's ring stands in the middle of
   it where the glyph was. The padding and the ring's place undo what that
   button does for a label. */
:is(.send, .voice-btn).busy-button {
  padding: 0;
  transform: none;
}

.send.busy-button .send-stop,
.voice-btn.busy-button > slot {
  display: none;
}

:is(.send, .voice-btn).busy-button > .busy-spinner {
  position: static;
  margin: 0;
  font-size: var(--_glyph-size);
}

/* Glyphs — one class, painted from the button's own colour so every state
   (hover, recording, running) carries the icon with it. */
.glyph {
  width: var(--_glyph-size);
  height: var(--_glyph-size);
  fill: none;
  stroke: currentColor;
  stroke-width: var(--_glyph-stroke);
  stroke-linecap: round;
  stroke-linejoin: round;
}

.glyph--solid {
  fill: currentColor;
  stroke: none;
}

/* In an icon holder (header brand, launcher) the glyph takes the holder's size
   rather than the composer's. */
.icon-holder .glyph {
  width: 100%;
  height: 100%;
}
`;
