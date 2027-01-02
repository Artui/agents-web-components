import { ICON_BACK } from "../../constants.js";
import { BusyButton } from "../busy/busy_button.js";
import { showLate } from "../busy/show_late.js";
import { headerButton } from "./header_button.js";
import { textButton } from "./text_button.js";

/** One screen of a {@link PanelView}: its bar, its body and its footer. */
export interface PanelScreen {
  readonly title: string;
  /** A short line beside the title (a count, a `/token`). */
  readonly sub?: string;
  /** Controls at the end of the bar, after the title. */
  readonly actions?: readonly HTMLElement[];
  readonly body: readonly Node[];
  readonly footer?: readonly Node[];
}

/** What a {@link PanelView} says when what it was to show did not come. */
export interface PanelFailure {
  readonly title: string;
  readonly text: string;
  /** The style hook of the line that says it. */
  readonly part: string;
  /** The label of the button that tries again. */
  readonly tryAgain: string;
}

/** A failure on screen: its line, its button, and what a press asks for. */
interface ShownFailure {
  line: HTMLElement;
  readonly retry: BusyButton;
  again: () => void;
}

/**
 * A full-panel view below the chat's header, in place of the transcript and
 * the composer: a bar with a back arrow, a scrolling body and a footer.
 *
 * Generic on purpose: it knows nothing of what it shows. The element hides the
 * transcript while it is open rather than detaching it, so live views in the
 * conversation (an MCP App's iframe) are not reloaded by a visit here.
 */
export class PanelView {
  readonly element: HTMLDivElement;
  readonly #back: HTMLButtonElement;
  readonly #title: HTMLHeadingElement;
  readonly #sub: HTMLSpanElement;
  readonly #actions: HTMLDivElement;
  readonly #body: HTMLDivElement;
  readonly #footer: HTMLDivElement;
  readonly #status: HTMLDivElement;
  readonly #backLabel: () => string;
  readonly #atRoot: (() => boolean) | null;
  /** Takes the loading line away, while the view waits for what it is to show. */
  #loaded: (() => void) | null = null;
  #failure: ShownFailure | null = null;

  /**
   * `backLabel` is read on each {@link show}, so a later strings override reaches it.
   *
   * `atRoot` makes the view inline, for an element that stands on the page
   * rather than in place of a conversation: its first screen has no back arrow
   * (there is nothing to go back to), and a screen moves focus only when focus
   * was already inside the view, so a list arriving never pulls the page's focus.
   */
  constructor(
    backLabel: () => string,
    onBack: () => void,
    options: { readonly atRoot?: () => boolean } = {},
  ) {
    this.#backLabel = backLabel;
    this.#atRoot = options.atRoot ?? null;
    this.element = document.createElement("div");
    this.element.className = "panel-view";
    this.element.setAttribute("part", "panel-view");
    this.element.setAttribute("role", "region");
    this.element.hidden = true;

    const bar = document.createElement("div");
    bar.className = "panel-view-bar";
    bar.setAttribute("part", "panel-view-bar");
    this.#back = headerButton("back", backLabel(), ICON_BACK);
    this.#back.addEventListener("click", onBack);
    const heading = document.createElement("div");
    heading.className = "panel-view-heading";
    this.#title = document.createElement("h2");
    this.#title.className = "panel-view-title";
    this.#title.setAttribute("part", "panel-view-title");
    if (this.#atRoot !== null) {
      this.#title.tabIndex = -1;
    }
    this.#sub = document.createElement("span");
    this.#sub.className = "panel-view-sub";
    this.#sub.setAttribute("part", "panel-view-sub");
    heading.append(this.#title, this.#sub);
    this.#actions = document.createElement("div");
    this.#actions.className = "panel-view-actions";
    this.#actions.setAttribute("part", "panel-view-actions");
    bar.append(this.#back, heading, this.#actions);

    this.#body = document.createElement("div");
    this.#body.className = "panel-view-body";
    this.#body.setAttribute("part", "panel-view-body");
    this.#footer = document.createElement("div");
    this.#footer.className = "panel-view-footer";
    this.#footer.setAttribute("part", "panel-view-footer");
    this.#status = document.createElement("div");
    this.#status.className = "panel-view-status";
    this.#status.setAttribute("part", "panel-view-status");
    this.#status.setAttribute("role", "status");
    this.element.append(bar, this.#body, this.#footer, this.#status);

    this.element.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onBack();
      }
    });
  }

  /** Whether the view is showing. */
  get isOpen(): boolean {
    return !this.element.hidden;
  }

  /** Show `screen`, replacing whatever the view held, and put focus on its back arrow. */
  show(screen: PanelScreen): void {
    const within = this.#focused() !== null;
    this.#draw(screen);
    this.#body.scrollTop = 0;
    this.#status.textContent = "";
    this.element.hidden = false;
    if (this.#atRoot === null) {
      this.#back.focus();
    } else if (within) {
      this.#focusBar();
    }
  }

  /**
   * Show the bar at once, with `text` under it once the wait is worth saying, until the next
   * screen. Whoever waits next for the same screen calls it again, which leaves the line, or a
   * pressed Try again, as it stands.
   */
  load(title: string, text: string): void {
    if (this.#loaded !== null || this.#failure?.retry.busy === true) {
      return;
    }
    const place = document.createElement("div");
    place.className = "panel-view-loading";
    place.setAttribute("part", "editor-loading");
    place.setAttribute("role", "status");
    this.show({ title, body: [place] });
    this.#loaded = showLate(place, text);
  }

  /**
   * Say that what the view waited for did not come, over a button that calls `again` and is busy
   * until the next screen or failure. One that fails again keeps the button, and the focus on it.
   */
  fail({ title, text, part, tryAgain }: PanelFailure, again: () => void): void {
    const line = document.createElement("p");
    line.className = "panel-view-unavailable";
    line.setAttribute("part", part);
    line.setAttribute("role", "alert");
    line.textContent = text;
    const shown = this.#failure;
    if (shown !== null) {
      // Only an answer to a press is said again, and a new line is read out again.
      if (shown.retry.busy) {
        shown.line.replaceWith(line);
        shown.retry.busy = false;
        shown.line = line;
        shown.again = again;
      }
      return;
    }
    const button = textButton("editor-retry", "editor-retry", tryAgain);
    const failure: ShownFailure = { line, retry: new BusyButton(button), again };
    button.addEventListener("click", () => {
      failure.retry.busy = true;
      failure.again();
    });
    const screen = { title, body: [line, button] };
    if (this.#loaded === null) {
      this.show(screen);
    } else {
      this.redraw(screen);
    }
    this.#failure = failure;
  }

  /**
   * Show newer contents of the screen on view: the place it is scrolled to and the status line
   * stay, and focus stays on the control it was on (see {@link keepFocus}).
   */
  redraw(screen: PanelScreen): void {
    const at = this.#body.scrollTop;
    this.keepFocus(() => this.#draw(screen));
    this.#body.scrollTop = at;
  }

  /**
   * Run `draw`, which puts new elements in place of old ones. Where that takes the focused control
   * away, focus goes to the same control of the same row (`data-row`), else to that row's first
   * button, else to the bar.
   */
  keepFocus(draw: () => void): void {
    const active = this.#focused();
    const place = active === null ? null : placeOf(active);
    const row = active === null ? "" : rowOf(active);
    draw();
    if (place === null) {
      return;
    }
    if (active?.isConnected === true) {
      // Drawn again around the same control: a browser takes focus from an element that is moved.
      if ((this.element.getRootNode() as Document | ShadowRoot).activeElement === null) {
        (active as HTMLElement).focus({ preventScroll: true });
      }
      return;
    }
    const drawn = [...this.element.querySelectorAll<HTMLElement>("[part]")];
    const same =
      drawn.find((one) => placeOf(one) === place) ??
      drawn.find((one) => row !== "" && one.tagName === "BUTTON" && rowOf(one) === row);
    same?.focus({ preventScroll: true });
    if (this.#focused() === null) {
      this.#focusBar();
    }
  }

  /** The control of this view that has focus. */
  #focused(): Element | null {
    const active = (this.element.getRootNode() as Document | ShadowRoot).activeElement;
    return this.element.contains(active) ? active : null;
  }

  /** Focus the back arrow, or the heading on a screen without one. */
  #focusBar(): void {
    (this.#back.hidden ? this.#title : this.#back).focus();
  }

  /** The wait is over, or its failure answered. */
  #settle(): void {
    this.#loaded?.();
    this.#loaded = null;
    this.#failure = null;
  }

  #draw(screen: PanelScreen): void {
    this.#settle();
    this.#back.hidden = this.#atRoot?.() ?? false;
    const back = this.#backLabel();
    this.#back.title = back;
    this.#back.setAttribute("aria-label", back);
    this.#title.textContent = screen.title;
    this.#sub.textContent = screen.sub ?? "";
    this.#sub.hidden = screen.sub === undefined;
    this.#actions.replaceChildren(...(screen.actions ?? []));
    const held = this.#body.childNodes;
    const isHeld =
      held.length === screen.body.length && screen.body.every((node, at) => node === held[at]);
    // Taking a node out to put it back scrolls a textarea inside it to its top.
    if (!isHeld) {
      this.#body.replaceChildren(...screen.body);
    }
    this.#footer.replaceChildren(...(screen.footer ?? []));
    this.#footer.hidden = screen.footer === undefined || screen.footer.length === 0;
    this.element.setAttribute("aria-label", screen.title);
  }

  /** Put focus on the view's heading, so a screen shown next moves it on as from inside. */
  focusHeading(): void {
    this.#title.focus();
  }

  /** Say `text` in the view's status line (read out, and shown until the next screen). */
  announce(text: string): void {
    this.#status.textContent = text;
  }

  /** What the status line says now, or the empty string. */
  get said(): string {
    return this.#status.textContent;
  }

  /** Hide the view and drop what it showed, its status line included. */
  close(): void {
    this.#settle();
    this.element.hidden = true;
    this.#actions.replaceChildren();
    this.#body.replaceChildren();
    this.#footer.replaceChildren();
    this.#status.textContent = "";
  }
}

/** The row of a list `control` is in, or `""` outside one. */
function rowOf(control: Element): string {
  return control.closest<HTMLElement>("[data-row]")?.dataset["row"] ?? "";
}

/** Which control of which row `control` is, the same in every drawing of a list. */
function placeOf(control: Element): string {
  return `${control.getAttribute("part")} ${rowOf(control)}`;
}
