import { SHEET_DETENT_EVENT } from "../../constants.js";
import type { SheetDetentDetail } from "../../core/events/sheet_detent_detail.js";
import { FocusTrap } from "../shell/focus_trap.js";
import type { UiStrings } from "../ui_strings.js";

/** The detent the sheet rests at, unitless, for the sheet rules to multiply. */
const DETENT = "--_sheet-detent";
/** The height a drag holds the sheet at, in px, while `data-sheet-dragging` is stamped. */
const DRAG_HEIGHT = "--_sheet-drag-height";
const TITLE_ID = "sheet-title";

export interface BottomSheetOptions {
  /** The element the stamps, host-style privates and the detent event go on. */
  readonly host: HTMLElement;
  /** The panel: the handle becomes its first child and the backdrop its sibling. */
  readonly panel: HTMLElement;
  /** The header title, which labels the dialog. */
  readonly title: HTMLElement;
  readonly strings: Pick<UiStrings, "sheetHandle">;
  /** Ascending fractions of the full height; read live. */
  readonly detents: () => readonly number[];
  /** Whether a backdrop tap may close the sheet; read live. */
  readonly dismissible: () => boolean;
  /** Ask the owner to collapse; the owner then calls {@link BottomSheet.close}. */
  readonly requestClose: () => void;
  /** Aborting removes the listeners and deactivates the sheet. */
  readonly signal: AbortSignal;
}

/**
 * The phone panel as a bottom sheet: its handle, backdrop, detent and the
 * modality of the full detent. It reads no attributes; the owner passes the
 * detents and decides when the sheet is active, open and closed.
 */
export class BottomSheet {
  /** The grab handle, `part="sheet-handle"`; Arrow Up/Down step, a click cycles. */
  readonly handle: HTMLButtonElement;
  readonly #backdrop: HTMLDivElement;
  readonly #options: BottomSheetOptions;
  readonly #trap: FocusTrap;
  #active = false;
  #ownsTitleId = false;
  #detent: number | null = null;

  constructor(options: BottomSheetOptions) {
    this.#options = options;
    this.#trap = new FocusTrap(options.panel);
    const { signal } = options;

    const handle = document.createElement("button");
    handle.type = "button";
    handle.className = "sheet-handle";
    handle.setAttribute("part", "sheet-handle");
    handle.setAttribute("aria-label", options.strings.sheetHandle);
    // A button: Enter and Space arrive as this click, so keydown takes only the arrows.
    handle.addEventListener("click", () => this.cycle(), { signal });
    handle.addEventListener("keydown", (event) => this.#onHandleKey(event), { signal });
    this.handle = handle;

    const backdrop = document.createElement("div");
    backdrop.className = "sheet-backdrop";
    backdrop.setAttribute("part", "backdrop");
    backdrop.hidden = true;
    backdrop.addEventListener(
      "click",
      () => {
        if (options.dismissible()) {
          options.requestClose();
        }
      },
      { signal },
    );
    this.#backdrop = backdrop;

    options.panel.addEventListener(
      "keydown",
      (event) => {
        if (this.#detent === 1) {
          this.#trap.onKeydown(event);
        }
      },
      { signal },
    );
    signal.addEventListener("abort", () => this.deactivate(), { once: true });
  }

  /** The detent the open sheet rests at, or null while closed or inactive. */
  get detent(): number | null {
    return this.#detent;
  }

  /** Whether the panel is drawn as a sheet: the handle and the dialog role are in place. */
  get active(): boolean {
    return this.#active;
  }

  /** Draw the panel as a sheet: mount the handle and backdrop, make the panel a dialog. */
  activate(): void {
    if (this.#active) {
      return;
    }
    this.#active = true;
    const { panel, title } = this.#options;
    panel.prepend(this.handle);
    panel.after(this.#backdrop);
    if (title.id === "") {
      title.id = TITLE_ID;
      this.#ownsTitleId = true;
    }
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-labelledby", title.id);
  }

  /** Undo {@link activate}, open or not; focus stays where it is, since this is no close. */
  deactivate(): void {
    if (!this.#active) {
      return;
    }
    this.#active = false;
    this.#clear();
    const { panel, title } = this.#options;
    this.handle.remove();
    this.#backdrop.remove();
    panel.removeAttribute("role");
    panel.removeAttribute("aria-labelledby");
    if (this.#ownsTitleId) {
      title.removeAttribute("id");
      this.#ownsTitleId = false;
    }
  }

  /** The panel opened from collapsed: remember the opener, rest at the first detent. */
  open(): void {
    if (!this.#active || this.#detent !== null) {
      return;
    }
    // Before the owner moves focus into the panel, so the opener is the launcher.
    this.#trap.capture();
    this.#rest(this.#options.detents()[0] ?? 1, true);
  }

  /** The panel collapsed: drop the sheet state and give focus back to the opener. */
  close(): void {
    if (this.#detent === null) {
      return;
    }
    this.#clear();
    this.#trap.restore();
  }

  /** Rest at the next detent up (1) or down (-1); nothing past either end. */
  step(direction: 1 | -1): void {
    const current = this.#detent;
    if (current === null) {
      return;
    }
    const detents = this.#options.detents();
    const next =
      direction > 0
        ? detents.find((d) => d > current)
        : [...detents].reverse().find((d) => d < current);
    if (next !== undefined) {
      this.#rest(next);
    }
  }

  /** Rest at the next detent up, wrapping from the highest to the lowest. */
  cycle(): void {
    const current = this.#detent;
    if (current === null) {
      return;
    }
    const detents = this.#options.detents();
    this.#rest(detents.find((d) => d > current) ?? detents[0] ?? current);
  }

  /** Hold the sheet at `height` px while a drag is in progress. */
  drag(height: number): void {
    if (this.#detent === null) {
      return;
    }
    const { host } = this.#options;
    host.setAttribute("data-sheet-dragging", "");
    host.style.setProperty(DRAG_HEIGHT, `${height}px`);
  }

  /** End a drag at `detent`, which may be the one it started from. */
  settle(detent: number): void {
    if (this.#detent === null) {
      return;
    }
    this.#endDrag();
    this.#rest(detent);
  }

  /** The detents changed: an open sheet off the new list rests at the nearest one. */
  refresh(): void {
    const current = this.#detent;
    const detents = this.#options.detents();
    if (current === null || detents.length === 0 || detents.includes(current)) {
      return;
    }
    const nearest = detents.reduce((best, d) =>
      Math.abs(d - current) < Math.abs(best - current) ? d : best,
    );
    this.#rest(nearest);
  }

  #rest(detent: number, opening = false): void {
    const changed = detent !== this.#detent;
    this.#detent = detent;
    const { host, panel } = this.#options;
    const modal = detent === 1;
    host.setAttribute("data-sheet", modal ? "full" : "partial");
    host.style.setProperty(DETENT, String(detent));
    this.#backdrop.hidden = !modal;
    if (modal) {
      panel.setAttribute("aria-modal", "true");
      // A drag can reach full with focus on the page, where Tab would never wrap.
      if (!opening && !this.#focusInside()) {
        this.#trap.focusables()[0]?.focus();
      }
    } else {
      panel.removeAttribute("aria-modal");
    }
    if (changed) {
      host.dispatchEvent(
        new CustomEvent<SheetDetentDetail>(SHEET_DETENT_EVENT, {
          detail: { detent },
          bubbles: true,
          composed: true,
        }),
      );
    }
  }

  #clear(): void {
    const { host, panel } = this.#options;
    this.#detent = null;
    this.#endDrag();
    host.removeAttribute("data-sheet");
    host.style.removeProperty(DETENT);
    panel.removeAttribute("aria-modal");
    this.#backdrop.hidden = true;
  }

  #endDrag(): void {
    const { host } = this.#options;
    host.removeAttribute("data-sheet-dragging");
    host.style.removeProperty(DRAG_HEIGHT);
  }

  #focusInside(): boolean {
    const { panel } = this.#options;
    const root = panel.getRootNode() as Document | ShadowRoot;
    return panel.contains(root.activeElement);
  }

  #onHandleKey(event: KeyboardEvent): void {
    if (event.key === "ArrowUp") {
      event.preventDefault();
      this.step(1);
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      this.step(-1);
    }
  }
}
