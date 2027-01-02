import { ICON_MORE } from "../../constants.js";
import { headerButton } from "./header_button.js";

/** The most controls the row shows beside the More button once any have moved into it. */
const INLINE_CAP = 4;

/** Narrower than this and the title has lost the row to the controls. */
const TITLE_MIN_PX = 64;

/** What {@link HeaderOverflow} arranges: the row, and the controls it may move. */
export interface HeaderOverflowOptions {
  readonly header: HTMLElement;
  readonly title: HTMLElement;
  readonly controls: HTMLElement;
  /** Every control the row can hold, in row order; the ones not in `movable` never move. */
  readonly row: readonly HTMLButtonElement[];
  /** The controls that may move into More, the first to go first. */
  readonly movable: readonly HTMLButtonElement[];
  /** Controls that live only in the menu, in menu order, after the ones that moved into it. */
  readonly menuOnly?: readonly HTMLButtonElement[];
  /** Controls the header starts without; {@link HeaderOverflow.offer} brings each in. */
  readonly unoffered?: readonly HTMLButtonElement[];
  readonly label: string;
  readonly signal: AbortSignal;
}

/**
 * The header's More button and its menu: the movable controls the row has no
 * room for (or that would take it past {@link INLINE_CAP}) move into
 * the menu as the same nodes, so their classes, parts, slots and listeners,
 * and a host clicking one by its class, are unchanged by where they sit.
 */
export class HeaderOverflow {
  /** The More trigger, in the row only while the menu holds something. */
  readonly trigger: HTMLButtonElement;
  /** The menu, a sibling of the header so a press on it never drags the panel. */
  readonly menu: HTMLElement;
  readonly #options: HeaderOverflowOptions;
  /** The controls the element has no use for now, as Maximize on a placement without it. */
  readonly #unoffered: Set<HTMLButtonElement>;
  /** The controls the host left out. */
  #leftOut: ReadonlySet<HTMLButtonElement> = new Set();
  /** The controls a style hid as of the last fit: in the row, where they take no room. */
  #undrawn: ReadonlySet<Element> = new Set();

  constructor(options: HeaderOverflowOptions) {
    this.#options = options;
    this.#unoffered = new Set(options.unoffered);
    this.trigger = headerButton("more", options.label, ICON_MORE);
    this.trigger.setAttribute("aria-haspopup", "menu");
    this.trigger.setAttribute("aria-expanded", "false");
    this.trigger.setAttribute("aria-controls", "ag-ui-header-menu");
    this.menu = document.createElement("div");
    this.menu.className = "header-menu";
    this.menu.id = "ag-ui-header-menu";
    this.menu.setAttribute("part", "header-menu");
    this.menu.setAttribute("role", "menu");
    this.menu.setAttribute("aria-label", options.label);
    this.menu.hidden = true;

    const { signal } = options;
    // A click with no pointer behind it is Enter or Space, which lands on the first item.
    this.trigger.addEventListener("click", (event) => this.toggle(event.detail === 0), { signal });
    this.trigger.addEventListener("keydown", (event) => this.#onTriggerKey(event), { signal });
    this.menu.addEventListener("keydown", (event) => this.#onMenuKey(event), { signal });
    // An item's own listener has run by now; the menu has done its job. An item that moved the
    // focus nowhere, as Theme, would take it along out of sight.
    this.menu.addEventListener("click", () => this.close(this.menu.contains(this.#active())), {
      signal,
    });
    this.menu.addEventListener("focusout", (event) => this.#onFocusOut(event), { signal });
    document.addEventListener("pointerdown", (event) => this.#onOutside(event), { signal });
    const observer = new ResizeObserver(() => this.fit());
    observer.observe(options.header);
    // A style that hides or shows a control may leave the header's own size as it was. A frame
    // later, because a refit resizes the other controls while their sizes are being reported.
    const drawn = new ResizeObserver(() => {
      // A control a style has just hidden hands its focus on here, where sizes are reported,
      // because the browser drops it before the next frame.
      this.#restore(this.#held());
      requestAnimationFrame(() => this.#refitIfRestyled());
    });
    for (const b of this.#all()) {
      drawn.observe(b);
    }
    signal.addEventListener("abort", () => {
      observer.disconnect();
      drawn.disconnect();
    });
  }

  /** Whether the menu is showing. */
  get open(): boolean {
    return !this.menu.hidden;
  }

  /** Put every control back in the row, then move them out until the row fits. */
  fit(): void {
    const { controls, row, movable, header, title } = this.#options;
    const was = this.open;
    const held = this.#held();
    this.close();
    const inHeader = (b: HTMLButtonElement): boolean =>
      !this.#unoffered.has(b) && !this.#leftOut.has(b);
    const menuOnly = (this.#options.menuOnly ?? []).filter(inHeader);
    const inRow = row.filter(inHeader);
    for (const b of this.#all()) {
      b.removeAttribute("role");
      b.removeAttribute("tabindex");
    }
    this.menu.replaceChildren();
    // All in the row first, where a style's effect on each can be read; one it hides stays here,
    // drawn nowhere, so the menu never holds an item nobody sees.
    controls.replaceChildren(...menuOnly, ...inRow);
    this.#undrawn = new Set([...controls.children].filter((b) => !isDrawn(b)));
    for (const b of menuOnly) {
      if (!this.#undrawn.has(b)) {
        this.#move(b);
      }
    }
    const laidOut = header.clientWidth > 0;
    const crowded = (): boolean =>
      laidOut && (header.scrollWidth > header.clientWidth + 1 || title.clientWidth < TITLE_MIN_PX);
    // A menu of one is a button behind a click, so one control over the cap stays. The cap is
    // the one beside More when the menu holds something anyway.
    let inline = inRow.filter((b) => !this.#undrawn.has(b)).length;
    const overCap = (): boolean =>
      inline > INLINE_CAP + 1 || (this.#moved() && inline > INLINE_CAP);
    for (const b of movable) {
      if (!inRow.includes(b) || this.#undrawn.has(b)) {
        continue;
      }
      if (!overCap() && !crowded()) {
        break;
      }
      this.#move(b);
      inline -= 1;
    }
    if (was && this.#moved()) {
      this.#open(false);
    }
    this.#restore(held);
  }

  /** Bring a control into the header, or take it out, as the element has a use for it. */
  offer(button: HTMLButtonElement, offered: boolean): void {
    if (this.#unoffered.has(button) === offered) {
      if (offered) {
        this.#unoffered.delete(button);
      } else {
        this.#unoffered.add(button);
      }
      this.fit();
    }
  }

  /** Leave these controls out of the row and the menu, and put back any left out before. */
  leaveOut(buttons: readonly HTMLButtonElement[]): void {
    this.#leftOut = new Set(buttons);
    this.fit();
  }

  /** Every control, in the order the row and then the menu shows them. */
  #all(): HTMLButtonElement[] {
    return [...this.#options.row, ...(this.#options.menuOnly ?? [])];
  }

  /**
   * Refit when a style has hidden or shown a control since the last fit, unless
   * the connection ended: the theme toggle is then in the next header's row.
   */
  #refitIfRestyled(): void {
    const restyled = (b: HTMLButtonElement): boolean => isDrawn(b) === this.#undrawn.has(b);
    if (!this.#options.signal.aborted && this.#all().some(restyled)) {
      this.fit();
    }
  }

  /** The focused control of the row or the menu, if either holds the focus. */
  #held(): Element | null {
    // Before the header is attached its root is a plain element, which holds no focus.
    const active = this.#active();
    const { controls } = this.#options;
    return active !== null && (controls.contains(active) || this.menu.contains(active))
      ? active
      : null;
  }

  /** The focused node in this tree; happy-dom throws when focus is in another shadow tree. */
  #active(): Element | null {
    try {
      return (this.#options.controls.getRootNode() as ShadowRoot).activeElement ?? null;
    } catch {
      return null;
    }
  }

  /**
   * Refocus the header control the reshuffle blurred, or More once it is in the
   * closed menu. Where a style has hidden it, or More has left the row, the
   * first control still there takes the focus.
   */
  #restore(held: Element | null): void {
    if (held === null) {
      return;
    }
    const kept = this.menu.contains(held) && !this.open ? [] : [held];
    const next = [...kept, this.trigger, ...this.#options.controls.children].find(
      (b) => b.isConnected && isDrawn(b),
    );
    (next as HTMLElement | undefined)?.focus();
  }

  /** Open the menu, or close it if it is open; `focus` moves focus to its first item. */
  toggle(focus = false): void {
    if (this.open) {
      this.close();
    } else {
      this.show(focus);
    }
  }

  /** Open the menu; `focus` moves focus to its first item, or its last when `"last"`. */
  show(focus: boolean | "last"): void {
    // A style may have hidden an item too lately for the observer's frame to have run.
    this.#refitIfRestyled();
    this.#open(focus);
  }

  #open(focus: boolean | "last"): void {
    const items = this.#items();
    if (items.length === 0) {
      return;
    }
    const { header } = this.#options;
    this.menu.style.insetBlockStart = `${header.offsetTop + header.offsetHeight + 4}px`;
    this.menu.hidden = false;
    this.trigger.setAttribute("aria-expanded", "true");
    if (focus !== false) {
      this.#showNow(items);
      (focus === "last" ? items[items.length - 1] : items[0])?.focus();
    }
  }

  /** End a host's transition of the menu's visibility, since a hidden item takes no focus. */
  #showNow(items: HTMLButtonElement[]): void {
    // The menu first: its items inherit from it, and may start a transition of their own.
    for (const el of [this.menu, ...items]) {
      for (const animation of el.getAnimations?.() ?? []) {
        if ((animation as CSSTransition).transitionProperty === "visibility") {
          animation.finish();
        }
      }
    }
  }

  /** Close the menu; `refocus` hands focus back to the More button. */
  close(refocus = false): void {
    if (!this.open) {
      return;
    }
    this.menu.hidden = true;
    this.trigger.setAttribute("aria-expanded", "false");
    if (refocus) {
      this.trigger.focus();
    }
  }

  #moved(): boolean {
    return this.menu.childElementCount > 0;
  }

  #move(button: HTMLButtonElement): void {
    const order = this.#all();
    this.#seat();
    button.setAttribute("role", "menuitem");
    button.tabIndex = -1;
    // The menu keeps the row's order, whichever went first.
    const after = this.#items().find((item) => order.indexOf(item) > order.indexOf(button));
    this.menu.insertBefore(button, after ?? null);
  }

  /** Put the More button in the row, ahead of the window controls, which close it. */
  #seat(): void {
    const { controls } = this.#options;
    if (this.trigger.parentElement !== controls) {
      const tail = controls.querySelector(".header-btn--maximize, .header-btn--collapse");
      controls.insertBefore(this.trigger, tail);
    }
  }

  #items(): HTMLButtonElement[] {
    return [...this.menu.children] as HTMLButtonElement[];
  }

  #onTriggerKey(event: KeyboardEvent): void {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      this.show(event.key === "ArrowUp" ? "last" : true);
    }
  }

  #onMenuKey(event: KeyboardEvent): void {
    const items = this.#items();
    const at = items.indexOf(event.target as HTMLButtonElement);
    const to: Record<string, number> = {
      ArrowDown: (at + 1) % items.length,
      ArrowUp: (at - 1 + items.length) % items.length,
      Home: 0,
      End: items.length - 1,
    };
    const index = to[event.key];
    if (index !== undefined) {
      event.preventDefault();
      items[index]?.focus();
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      this.close(true);
    }
  }

  #onFocusOut(event: FocusEvent): void {
    const next = event.relatedTarget as Node | null;
    if (next !== null && !this.menu.contains(next) && next !== this.trigger) {
      this.close();
    }
  }

  #onOutside(event: PointerEvent): void {
    const path = event.composedPath();
    if (this.open && !path.includes(this.menu) && !path.includes(this.trigger)) {
      this.close();
    }
  }
}

/** Whether a style draws it. Read from the control alone, so a closed menu or panel hides none. */
function isDrawn(button: Element): boolean {
  return getComputedStyle(button).display !== "none";
}
