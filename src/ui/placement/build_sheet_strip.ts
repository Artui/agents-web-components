import type { UiStrings } from "../ui_strings.js";
import { waitingMark } from "./waiting_mark.js";

/** The strip a sheet rests as under `collapse-to="peek"`, and the parts its owner paints. */
export interface SheetStrip {
  /** The row under the handle, `part="sheet-strip"`; shown only while the sheet rests on it. */
  readonly row: HTMLDivElement;
  /** The open button: the title, the badge, and the running or the waiting mark. Focus lands here on close. */
  readonly control: HTMLButtonElement;
  /** The title's text, kept apart from the badge so a retitle leaves the badge in place. */
  readonly label: HTMLSpanElement;
  /** The unread count, hidden at zero; the owner paints it beside the launcher's. */
  readonly badge: HTMLSpanElement;
  readonly history: HTMLButtonElement;
}

export interface SheetStripOptions {
  readonly titleText: string | null;
  readonly strings: Pick<UiStrings, "chatHistory" | "chatWaiting" | "expand">;
  readonly signal: AbortSignal;
  readonly onOpen: () => void;
  readonly onHistory: () => void;
}

/**
 * Build the strip: what `collapse-to="bar"` shows, drawn inside the panel so
 * the sheet itself is the collapsed state. Two buttons side by side, since a
 * button cannot nest in a button, as in the bar.
 */
export function buildSheetStrip(options: SheetStripOptions): SheetStrip {
  const { strings, signal } = options;
  const row = document.createElement("div");
  row.className = "sheet-strip";
  row.setAttribute("part", "sheet-strip");

  const control = document.createElement("button");
  control.type = "button";
  control.className = "sheet-strip-title";
  control.setAttribute("part", "sheet-strip-title");
  control.setAttribute("aria-label", strings.expand);
  control.setAttribute("aria-expanded", "false");
  const label = document.createElement("span");
  label.className = "sheet-strip-label";
  label.textContent = options.titleText;
  // The count is in the control's label, so the badge is decoration to a screen reader.
  const badge = document.createElement("span");
  badge.className = "sheet-strip-badge";
  badge.setAttribute("part", "sheet-strip-badge");
  badge.setAttribute("aria-hidden", "true");
  badge.hidden = true;
  control.append(label, badge, waitingMark(control, "sheet-strip-waiting", strings.chatWaiting));
  control.addEventListener("click", options.onOpen, { signal });

  const history = document.createElement("button");
  history.type = "button";
  history.className = "sheet-strip-history";
  history.setAttribute("part", "sheet-strip-history");
  history.title = strings.chatHistory;
  history.setAttribute("aria-label", strings.chatHistory);
  // The bar's glyph, for the reason the bar gives: the header's icon slot is taken.
  const glyph = document.createElement("span");
  glyph.setAttribute("aria-hidden", "true");
  glyph.textContent = "☰";
  history.append(glyph);
  history.addEventListener("click", options.onHistory, { signal });

  row.append(control, history);
  return { row, control, label, badge, history };
}
