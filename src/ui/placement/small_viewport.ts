/** The width, in CSS px, at and below which the small-viewport shape applies by default. */
export const DEFAULT_BREAKPOINT = 600;

/** The attribute that moves the phone cut. */
export const BREAKPOINT_ATTRIBUTE = "data-small-viewport-breakpoint";

/** The state attribute stamped on the host while its width is at or below the breakpoint. */
export const NARROW_ATTRIBUTE = "data-narrow";

/** A breakpoint attribute's value as CSS px, or null when it is not a positive whole number. */
function parseBreakpoint(raw: string): number | null {
  const value = raw.trim();
  return /^\d+$/.test(value) && Number(value) > 0 ? Number(value) : null;
}

/** The host's breakpoint, reporting a value that is not one (a typo would move the cut silently). */
export function readBreakpoint(host: Element, report = true): number {
  const raw = host.getAttribute("data-small-viewport-breakpoint");
  const parsed = raw === null ? DEFAULT_BREAKPOINT : parseBreakpoint(raw);
  if (parsed !== null) {
    return parsed;
  }
  if (report) {
    console.error(
      `<ag-ui-chat>: ${BREAKPOINT_ATTRIBUTE}="${raw}" is not a positive whole number of ` +
        `CSS px — using ${DEFAULT_BREAKPOINT}.`,
    );
  }
  return DEFAULT_BREAKPOINT;
}

/** The media query for the host's breakpoint. */
function queryFor(host: Element, report: boolean): MediaQueryList {
  return window.matchMedia(`(max-width: ${readBreakpoint(host, report)}px)`);
}

/**
 * Whether the host is at phone width, as a stamped attribute every stylesheet
 * reader keys on and a query every script reader asks.
 *
 * A custom property cannot be read in a media query, so the breakpoint lives
 * in a `matchMedia` here and reaches the CSS as `data-narrow`. Width only: each
 * reader keeps its own terms (the `off` opt-out, the placement it skips).
 */
export class SmallViewport {
  readonly #host: HTMLElement;
  readonly #onChange: () => void;
  #query: MediaQueryList | null = null;
  #signal: AbortSignal | null = null;
  #listening: AbortController | null = null;

  constructor(host: HTMLElement, onChange: () => void) {
    this.#host = host;
    this.#onChange = onChange;
  }

  /** Build the query and stamp the host in this task, so the first paint is already right. */
  connect(signal: AbortSignal): void {
    this.#signal = signal;
    signal.addEventListener("abort", () => this.#disconnect(), { once: true });
    this.#build();
    this.#stamp();
  }

  /** Follow a changed breakpoint attribute; a no-op until connected. */
  refresh(): void {
    if (this.#signal === null) {
      return;
    }
    this.#build();
    if (this.#stamp()) {
      this.#onChange();
    }
  }

  /** Whether the width is at or below the breakpoint now; asked afresh before connect. */
  matches(): boolean {
    return (this.#query ?? queryFor(this.#host, false)).matches;
  }

  #build(): void {
    this.#listening?.abort();
    const listening = new AbortController();
    this.#listening = listening;
    this.#query = queryFor(this.#host, true);
    this.#query.addEventListener(
      "change",
      () => {
        if (this.#stamp()) {
          this.#onChange();
        }
      },
      { signal: listening.signal },
    );
  }

  /** Write the attribute to match the query; true when it changed. */
  #stamp(): boolean {
    const narrow = this.matches();
    if (narrow === this.#host.hasAttribute("data-narrow")) {
      return false;
    }
    this.#host.toggleAttribute("data-narrow", narrow);
    return true;
  }

  #disconnect(): void {
    this.#listening?.abort();
    this.#listening = null;
    this.#query = null;
    this.#signal = null;
  }
}
