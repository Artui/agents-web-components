import { SHEET_DETENT_EVENT } from "../../constants.js";
import type { SheetDetentDetail } from "../../core/events/sheet_detent_detail.js";
import { FocusTrap } from "../shell/focus_trap.js";
import type { UiStrings } from "../ui_strings.js";

/** The detent the sheet rests at, unitless, for the sheet rules to multiply. */
const DETENT = "--_sheet-detent";
/** The height a drag holds the sheet at, in px, while `data-sheet-dragging` is stamped. */
const DRAG_HEIGHT = "--_sheet-drag-height";
const TITLE_ID = "sheet-title";
/** Stamped on the host while the closed sheet rests on its strip. */
const PEEK = "data-sheet-peek";
/** Stamped on the host while the open sheet is dimmed, which is modal. */
const DIMMED = "data-sheet-dimmed";
/** Stamped on the host while any of the dim shows, through its fade-out, for a host to stack by. */
const BACKDROP = "data-sheet-backdrop";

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
  /** The largest detent left undimmed, one of the detents, or null when every one dims. */
  readonly undimmed: () => number | null;
  /** The height of detent 1, in CSS px, to read a drag's height as a fraction. */
  readonly basis: () => number;
  /** The strip the closed sheet rests as, mounted under the handle; read live. */
  readonly strip: { readonly row: HTMLElement; readonly control: HTMLElement };
  /** Whether the closed sheet rests on its strip rather than leaving the screen. */
  readonly peek: () => boolean;
  /** Ask the owner to collapse; the owner then calls {@link BottomSheet.close}. */
  readonly requestClose: () => void;
  /** Ask the owner to expand from the strip; the owner then calls {@link BottomSheet.open}. */
  readonly requestOpen: () => void;
  /** Aborting removes the listeners and deactivates the sheet. */
  readonly signal: AbortSignal;
}

/**
 * The phone panel as a bottom sheet: its handle, backdrop, detent, strip, and
 * which detents dim, which is modal. It reads no attributes; the owner passes
 * the detents and decides when the sheet is active, open and closed.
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
  #modal = false;
  #peeking = false;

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
    handle.addEventListener("click", () => (this.#peeking ? options.requestOpen() : this.cycle()), {
      signal,
    });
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
        if (this.#modal) {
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

  /** Whether the closed sheet rests on its strip. */
  get peeking(): boolean {
    return this.#peeking;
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
    panel.prepend(this.handle, this.#options.strip.row);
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
    this.#setPeek(false);
    const { panel, title } = this.#options;
    this.handle.remove();
    this.#options.strip.row.remove();
    this.#backdrop.remove();
    panel.removeAttribute("role");
    panel.removeAttribute("aria-labelledby");
    if (this.#ownsTitleId) {
      title.removeAttribute("id");
      this.#ownsTitleId = false;
    }
  }

  /**
   * The panel opened from collapsed: remember the opener, rest at the first
   * detent. From the strip, focus on it moves to the handle, never the
   * composer, so opening the strip never raises the on-screen keyboard.
   */
  open(): void {
    if (!this.#active || this.#detent !== null) {
      return;
    }
    const fromStrip = this.#peeking && this.#focusInside();
    // A height a drag-to-close kept for the slide out must not outlive it.
    this.#options.host.style.removeProperty(DRAG_HEIGHT);
    this.#setPeek(false);
    // Before the owner moves focus into the panel, so the opener is the launcher.
    if (!fromStrip) {
      this.#trap.capture();
    }
    this.#rest(this.#options.detents()[0] ?? 1, true);
    if (fromStrip) {
      this.handle.focus();
    }
  }

  /**
   * The panel collapsed: drop the sheet state, then rest on the strip with
   * focus on its control, or give focus back to the opener. Also run while
   * already closed, so a change of collapse target moves on or off the strip.
   * A drag's height is kept while the panel slides off, so it does not lift.
   */
  close(): void {
    const wasOpen = this.#detent !== null;
    const peek = this.#active && this.#options.peek();
    if (wasOpen) {
      this.#clear(!peek);
    }
    if (peek) {
      this.#options.host.style.removeProperty(DRAG_HEIGHT);
    }
    this.#setPeek(peek);
    if (wasOpen && peek) {
      this.#options.strip.control.focus();
    } else if (wasOpen) {
      this.#trap.restore();
    }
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

  /**
   * Hold the sheet at `height` px while a drag is in progress, the backdrop's
   * opacity following it from the largest undimmed stop (closed counts, at 0)
   * up to the next detent, so dimming fades in under the finger.
   */
  drag(height: number): void {
    if (this.#detent === null) {
      return;
    }
    const { host, detents, undimmed, basis } = this.#options;
    host.setAttribute("data-sheet-dragging", "");
    host.style.setProperty(DRAG_HEIGHT, `${height}px`);
    const low = undimmed() ?? 0;
    const high = detents().find((d) => d > low);
    const fraction = height / basis();
    const opacity =
      high === undefined ? 0 : Math.min(Math.max((fraction - low) / (high - low), 0), 1);
    this.#backdrop.style.opacity = String(opacity);
    this.#showBackdrop(opacity > 0);
  }

  /** End a drag at `detent`, which may be the one it started from. */
  settle(detent: number): void {
    if (this.#detent === null) {
      return;
    }
    this.#endDrag();
    this.#rest(detent);
  }

  /**
   * The detents or the undimmed one changed: an open sheet off the new list
   * rests at the nearest one, and one still on it re-reads whether it dims.
   */
  refresh(): void {
    const current = this.#detent;
    const detents = this.#options.detents();
    if (current === null || detents.length === 0) {
      return;
    }
    if (detents.includes(current)) {
      this.#rest(current);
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
    const { host, panel, undimmed } = this.#options;
    const floor = undimmed();
    const modal = floor === null || detent > floor;
    this.#modal = modal;
    host.setAttribute("data-sheet", detent === 1 ? "full" : "partial");
    host.toggleAttribute(DIMMED, modal);
    host.style.setProperty(DETENT, String(detent));
    this.#showBackdrop(modal);
    if (modal) {
      panel.setAttribute("aria-modal", "true");
      // A drag can reach a dimmed detent with focus on the page, where Tab would never wrap.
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

  #clear(keepHeight = false): void {
    const { host, panel } = this.#options;
    this.#detent = null;
    this.#modal = false;
    this.#endDrag(keepHeight);
    host.removeAttribute("data-sheet");
    host.removeAttribute(DIMMED);
    host.style.removeProperty(DETENT);
    panel.removeAttribute("aria-modal");
    this.#showBackdrop(false);
  }

  /** Show or hide the dim; the host keeps {@link BACKDROP} until a hidden dim's fade-out ends. */
  #showBackdrop(shown: boolean): void {
    this.#backdrop.hidden = !shown;
    if (shown) {
      this.#options.host.setAttribute(BACKDROP, "");
    } else {
      this.#fadedOut();
    }
  }

  #fadedOut(): void {
    if (!this.#backdrop.hidden) {
      return;
    }
    const fade = this.#backdrop
      .getAnimations?.()
      .find((animation) => (animation as CSSTransition).transitionProperty === "opacity");
    if (fade === undefined || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      this.#options.host.removeAttribute(BACKDROP);
      return;
    }
    // A cancel (a removed backdrop, or a reversed fade) also re-checks, so the stamp never sticks.
    const again = (): void => this.#fadedOut();
    fade.finished.then(again, again);
  }

  #endDrag(keepHeight = false): void {
    const { host } = this.#options;
    host.removeAttribute("data-sheet-dragging");
    if (!keepHeight) {
      host.style.removeProperty(DRAG_HEIGHT);
    }
    this.#backdrop.style.removeProperty("opacity");
  }

  #setPeek(peek: boolean): void {
    this.#peeking = peek;
    this.#options.host.toggleAttribute(PEEK, peek);
    if (peek) {
      this.handle.setAttribute("aria-expanded", "false");
    } else {
      this.handle.removeAttribute("aria-expanded");
    }
  }

  #focusInside(): boolean {
    const { panel } = this.#options;
    const root = panel.getRootNode() as Document | ShadowRoot;
    return panel.contains(root.activeElement);
  }

  #onHandleKey(event: KeyboardEvent): void {
    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (this.#peeking) {
        this.#options.requestOpen();
      } else {
        this.step(1);
      }
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      this.step(-1);
    }
  }
}
