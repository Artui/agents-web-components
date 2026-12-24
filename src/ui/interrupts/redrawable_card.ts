import type { PayloadDisplay } from "../progress/readable_payload.js";

/**
 * How `<ag-ui-chat>` reaches a card that is asking, to draw its arguments again once the
 * tool catalog lands. Not part of the public options: a host passes `display` whole.
 */
export interface RedrawableCard {
  /** Handed how to redraw under another `display`; not called by a card with nothing to redraw. */
  readonly onDrawn?: (redraw: (display: PayloadDisplay) => void) => void;
}
