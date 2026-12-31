// An attachment chip, in the tray and in a sent message alike, the drop
// outline, and the note a cancelled run leaves and the usage line beside it,
// which sit here only because no rule moved in the split.
export const ATTACHMENT_CHIP_STYLES: string = `
/* A chip carries its own text colour because it carries its own background.
   The same chip renders in two places with opposite inherited colours: the
   composer tray gives it the panel's, a sent user bubble gives it the user
   foreground, which is white on the stock light theme and near-invisible
   against the chip. Pairing the colour with the background it belongs to makes
   both placements read alike. Overridden below for an errored chip, which
   keeps its red. */
.attachment-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  /* Without this the 100% below caps the content box, so the chip still
     overflows its container by its own padding and border. Invisible while a
     character cap kept names short; routine once the container is what bounds
     the name. */
  box-sizing: border-box;
  max-width: 100%;
  min-height: var(--_control-size-md);
  padding: 4px 8px;
  border: 1px solid var(--_border);
  border-radius: 999px;
  background: var(--_assistant-bg);
  color: var(--_text);
  font-size: 0.85em;
  position: relative;
}

.attachment-chip--error {
  border-color: var(--_danger-text);
  color: var(--_danger-text);
}

/* The type mark. Painted from currentColor, so it carries the chip's state
   with it and turns red along with an errored one; muted by opacity rather
   than a colour, which is what keeps that true. Sized from the chip's own text
   rather than --ag-ui-glyph-size, the way an icon holder's glyph takes the
   holder's size: the composer's 18px buttons would make a chip button-height. */
.attachment-chip-icon {
  display: inline-flex;
  flex: none;
  opacity: 0.75;
}

:is(.attachment-chip-icon, .attachment-chip-remove, .attachment-chip-retry) .glyph {
  width: 1.25em;
  height: 1.25em;
}

/* No character cap: the chip is already max-width 100%, so its container is
   what bounds the name, and a fixed cap only truncated names the chip had room
   for. min-width: 0 is what lets the flex item shrink past its content, so the
   ellipsis appears at the container edge instead of the chip overflowing. */
.attachment-chip-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
}

.attachment-chip-size {
  color: var(--_muted);
  white-space: nowrap;
}

/* What went wrong is a sentence, where a size is a word: it wraps, so that the
   buttons after it stay in the chip on a narrow panel. It gives way before the
   name does, which says which file it is about, down to the width of a word. */
.attachment-chip--error .attachment-chip-size {
  flex-shrink: 3;
  min-width: 5.5em;
  overflow-wrap: anywhere;
  color: var(--_danger-text);
  white-space: normal;
}

/* The progress bar fills as the file uploads. Of a width of its own: a share of
   the chip's took the room the file's name needs. */
.attachment-chip-bar {
  flex: 0 0 48px;
  height: 3px;
  border-radius: 2px;
  background: var(--_border);
  overflow: hidden;
}

.attachment-chip-bar-fill {
  height: 100%;
  background: var(--_accent);
  transition: width var(--_motion) var(--_ease);
}

/* As tall as the chip's inside, which its least height keeps. */
.attachment-chip-remove,
.attachment-chip-retry {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border: none;
  border-radius: 6px;
  background: none;
  color: inherit;
  font: inherit;
  cursor: pointer;
  padding: 0;
  opacity: 0.7;
}

/* Red has less to spare than the text's ink, so it is faded less. */
.attachment-chip--error :is(.attachment-chip-icon, .attachment-chip-remove, .attachment-chip-retry) {
  opacity: 0.85;
}

.attachment-chip-remove:hover,
.attachment-chip-retry:hover {
  opacity: 1;
}

/* A subtle outline while a file is dragged over the shell. */
.chat--dragover {
  outline: 2px dashed var(--_accent);
  outline-offset: -4px;
}

/* Muted "⏹ Stopped" line after a cancelled run — a note, not an error bubble. */
.stopped-note,
.usage-line {
  align-self: flex-start;
  color: var(--_muted);
  font-size: 12px;
  padding: 2px 4px;
}

/* Forced colours leave neither fill: the track takes a line, which adds nothing to
   the chip's height, and what has uploaded is filled in the highlight. */
@media (forced-colors: active) {
  .attachment-chip-bar {
    outline: 1px solid CanvasText;
  }

  .attachment-chip-bar-fill {
    background: Highlight;
  }
}
`;
