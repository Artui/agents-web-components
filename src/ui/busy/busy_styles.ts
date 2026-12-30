/** In a button, no taller than its label. */
const IN_BUTTON = "min(1em, var(--_spinner-size-set, 1em))";

/** What the label moves by: half of the ring and its gap, and no more than the padding there is. */
const SHIFT = `min(12px, ${IN_BUTTON} * 0.625)`;

/**
 * What says that something is under way: the spinner, beside a line of text and in a button. The
 * chat has it in its sheet. Another element that draws either joins it to its own, and declares
 * --_spinner-size-set and --_tool-spin-duration on its host.
 */
export const BUSY_STYLES: string = `
/* Its text size is its size, that of the words beside it, and the rest is a share of that: at 0px
   nothing is left of it. */
.busy-spinner {
  display: inline-block;
  flex: none;
  box-sizing: border-box;
  width: 1em;
  height: 1em;
  margin-inline-end: 0.5em;
  border: min(2px, 0.2em) solid color-mix(in srgb, currentColor 25%, transparent);
  border-top-color: currentColor;
  border-radius: 50%;
  font-size: var(--_spinner-size-set, 1em);
  vertical-align: -0.125em;
  animation: ag-ui-busy-spin var(--_tool-spin-duration) linear infinite;
}

@keyframes ag-ui-busy-spin {
  to {
    transform: rotate(360deg);
  }
}

/* The label moves over within the padding of the shared button box, so neither the width of the
   button nor where its label wraps changes. A place of its own that the owner gives the button is kept. */
:where(.busy-button) {
  position: relative;
}
button.busy-button {
  padding-inline: calc(12px + ${SHIFT}) calc(12px - ${SHIFT});
  cursor: progress;
}

/* Out of the flow, or the label could wrap after it. It has no inline inset, so it stands where the
   label starts, and its margin takes it before that. */
.busy-button > .busy-spinner {
  position: absolute;
  inset-block: 0;
  margin-block: auto;
  margin-inline: -1.25em 0;
  font-size: ${IN_BUTTON};
}

@media (prefers-reduced-motion: reduce) {
  .busy-spinner {
    animation: none;
  }
}

/* Forced colours give the whole ring one colour, which closes the gap that shows it turning. */
@media (forced-colors: active) {
  .busy-spinner {
    border-top-color: Canvas;
  }
}
`;
