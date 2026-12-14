import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";

/** The thread the mounted chat shows, for a run row that has to be its own to be resumed. */
export function shownThread(): string | null {
  return (document.querySelector(ELEMENT_TAG) as AgUiChat | null)?.threadId ?? null;
}
