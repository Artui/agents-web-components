import { showLate } from "../ui/busy/show_late.js";
import { viewPart } from "./view_part.js";

/**
 * How long a framed app may say nothing before its frame is left as it is. Its HTML is already
 * here, so one that speaks the bridge does so well within this on a slow device. One that does not
 * may have painted, and nothing tells the page.
 */
const SILENT_APP_MS = 5000;

/** The box that says a view is loading: see {@link viewLoading}. */
export interface ViewLoading {
  readonly element: HTMLElement;
  /** Gives the app, whose frame now stands after the box and under it, its time to speak. */
  framed(): void;
  /** Takes the box away, with its timers. */
  end(): void;
}

/**
 * A box which says `text` once the wait is worth saying. The sheet makes it as high as the frame is
 * at first, in the frame's place during the read and over the frame after it, so nothing moves
 * between the two, and lets clicks through it.
 */
export function viewLoading(text: string): ViewLoading {
  const element = viewPart("div", "loading");
  element.setAttribute("role", "status");
  const said = showLate(element, text);
  let limit: ReturnType<typeof setTimeout> | undefined;
  const end = (): void => {
    said();
    clearTimeout(limit);
    element.remove();
  };
  return {
    element,
    framed() {
      limit = setTimeout(end, SILENT_APP_MS);
    },
    end,
  };
}
