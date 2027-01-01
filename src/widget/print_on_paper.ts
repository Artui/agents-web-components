import { pageHeaderStyles } from "./page_header_styles.js";
import { PAPER_STYLES } from "./paper_styles.js";
import type { Printable } from "./types.js";
import { WIDGET_STYLES } from "./widget_styles.js";

/** The element a widget is printed on: in the body only while it is, which says that a print is under way. */
const PAPER_TAG = "ag-ui-print";

/**
 * The longest a print waits, for widgets and their images together. Browsers forget the
 * press that asked for it after about 5 seconds.
 */
const READY_MS = 3000;

/** How soon a print that was let through has begun. */
const REFUSED_MS = 1000;

/** How long after that a dialog may still open, where the browser asks the viewer first. */
const LATE_MS = 30_000;

/** Fired on the document by a print that wants to start: one that no dialog opened for makes way. */
const NEXT_PRINT = "ag-ui-print-next";

/** The tokens that keep the page's colour, in a shade that shows on white. */
const KEPT_COLORS = /^--ag-ui-(accent|chart-\d)$/;

/**
 * What the page gives up while it prints. In a layer, where important beats every
 * important rule outside one; an element that says otherwise in its own style
 * attribute still takes no room and shows nothing.
 */
const PAGE_STYLES = `
@layer ag-ui-print {
  @media print {
    html {
      display: block !important;
      position: static !important;
      width: auto !important;
      min-width: 0 !important;
      max-width: none !important;
      height: auto !important;
      min-height: 0 !important;
      max-height: none !important;
      margin: 0 !important;
      padding: 0 !important;
      border: 0 !important;
      overflow: visible !important;
      contain: none !important;
      columns: auto !important;
      transform: none !important;
      filter: none !important;
      opacity: 1 !important;
      color-scheme: light !important;
      background: #ffffff !important;
    }
    body {
      all: initial !important;
      display: block !important;
      visibility: hidden !important;
      font-size: 0 !important;
    }
    :is(html, body)::before,
    :is(html, body)::after {
      content: none !important;
    }
    body > :not(${PAPER_TAG}) {
      display: none !important;
      position: absolute !important;
      height: 0 !important;
      overflow: hidden !important;
      clip-path: inset(100%) !important;
      opacity: 0 !important;
    }
    /* One after another: a new page starts only where there is no room. */
    ${PAPER_TAG}[data-laid] ~ ${PAPER_TAG}[data-laid] {
      --_gap: 32px !important;
    }
  }
}
`;

/** An item on its paper. */
interface Laid {
  /** Whether it is worth a print with nothing beside it, as a heading is not. */
  readonly alone: boolean;
  /** Take it off the paper, and put what was lent back in its place. */
  readonly back: () => void;
}

/** Put an item on its paper, or nothing where it has nothing to show; `dropped` is called once it lets go of that. */
type Sheet = (dropped: () => void) => Laid | null;

/**
 * Print `items`, one after another, and nothing else of the page. It
 * resolves once all is back in its place, whether it was printed or not.
 *
 * What a page cuts off cannot be repaired where it stands, so each surface is
 * moved into an element at the end of the body, itself and not a copy, since a
 * copy of a component that was given its data through a property is blank. One
 * print at a time: it does nothing while another is under way, unless no dialog
 * opened for that one. An item dropped meanwhile goes back and the others stay;
 * once none is left, the print is over. `header` is the `data-print-page-header` of
 * the element that prints, and `locale` the language it is in. `waits` is told when the
 * print starts to wait for what is on its way, and that it no longer does, before
 * anything is laid out.
 */
export async function printOnPaper(
  title: string,
  items: readonly Printable[],
  header: string | null,
  locale: string,
  waits: (on: boolean) => void,
): Promise<void> {
  document.dispatchEvent(new Event(NEXT_PRINT));
  if (document.querySelector(PAPER_TAG) !== null) {
    return;
  }
  const papers = items.map(() => document.createElement(PAPER_TAG));
  document.body.append(...papers);
  // With nothing on its way, the dialog opens in the task of the press, as some browsers want it to.
  if (items.some((item) => item.pending() !== null || imagesOf(item).length > 0)) {
    waits(true);
    await ready(items);
    waits(false);
  }
  const clear = (): void => {
    for (const paper of papers) {
      paper.remove();
    }
  };
  const styles = [sheetOf(WIDGET_STYLES), sheetOf(PAPER_STYLES)];
  const sheets = items.map((item, at) => paperOf(item, papers[at] as HTMLElement, styles));
  await dialog(title, sheets, sheetOf(PAGE_STYLES + pageHeaderStyles(header, locale)), clear);
}

/**
 * Open the dialog with everything on paper and `page` as the page's styles, take it
 * back when it closes, whatever becomes of it, and then `clear` the paper away.
 */
function dialog(
  title: string,
  sheets: readonly Sheet[],
  page: CSSStyleSheet,
  clear: () => void,
): Promise<void> {
  return new Promise((resolve) => {
    const over = new AbortController();
    const heard = { signal: over.signal, capture: true };
    let undo: (() => void) | null = null;
    const takeBack = (): void => {
      undo?.();
      undo = null;
    };
    const end = (): void => {
      over.abort();
      takeBack();
      clear();
      resolve();
    };
    const lay = (): void => {
      if (undo !== null) {
        return;
      }
      const laid = new Map<Sheet, Laid | null>();
      const put = (sheet: Sheet): void => {
        laid.get(sheet)?.back();
        const dropped = (): void =>
          // Once the widget has come to what it says instead.
          queueMicrotask(() => {
            if (undo === mine) {
              put(sheet);
              endIfNone();
            }
          });
        laid.set(sheet, sheet(dropped));
      };
      const endIfNone = (): void => {
        if (![...laid.values()].some((each) => each?.alone)) {
          end();
        }
      };
      const before = document.title;
      // A browser proposes it as the file's name.
      document.title = title || before;
      const printed = document.title;
      const mine = (): void => {
        document.adoptedStyleSheets = document.adoptedStyleSheets.filter((sheet) => sheet !== page);
        if (document.title === printed) {
          document.title = before;
        }
        for (const each of laid.values()) {
          each?.back();
        }
      };
      undo = mine;
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, page];
      sheets.forEach(put);
      endIfNone();
    };
    let begun = false;
    let refused = false;
    window.addEventListener("afterprint", end, heard);
    window.addEventListener(
      "beforeprint",
      () => {
        begun = true;
        lay();
      },
      heard,
    );
    lay();
    if (over.signal.aborted) {
      return;
    }
    try {
      window.print();
    } catch (error) {
      console.warn("ag-ui-widget: the browser did not print", error);
      end();
    }
    if (over.signal.aborted) {
      return;
    }
    // Not every browser waits in print(), nor is sure to say that it is done: a viewer who is back
    // on the page is done too. Only from here on, since the press that asked for this is one of these.
    document.addEventListener("pointerdown", end, heard);
    document.addEventListener("keydown", (event) => !event.repeat && end(), heard);
    const unlessBegun = (then: () => void) => () => begun || then();
    document.addEventListener(
      NEXT_PRINT,
      unlessBegun(() => refused && end()),
      heard,
    );
    // A frame that may open no dialog says nothing. One that opens late is laid out again as it
    // begins, but not for ever, or the page's own print would be this one.
    let timer = setTimeout(
      unlessBegun(() => {
        refused = true;
        takeBack();
        resolve();
        timer = setTimeout(unlessBegun(end), LATE_MS);
      }),
      REFUSED_MS,
    );
    over.signal.addEventListener("abort", () => clearTimeout(timer));
  });
}

/** Make `paper` ready for `item`: what that returns puts it there. */
function paperOf(item: Printable, paper: HTMLElement, styles: CSSStyleSheet[]): Sheet {
  const root = paper.attachShadow({ mode: "open" });
  root.adoptedStyleSheets = styles;
  // The paper stands in the body, out of reach of what is set on an element around the widget.
  const look = getComputedStyle(item.element);
  paper.style.setProperty("direction", look.direction);
  for (const [name] of WIDGET_STYLES.matchAll(/--ag-ui-[\w-]+/g)) {
    const value = look.getPropertyValue(name);
    if (value !== "") {
      paper.style.setProperty(name, KEPT_COLORS.test(name) ? onWhite(value) : value);
    }
  }
  paper.style.setProperty("--ag-ui-font", look.fontFamily);
  return (dropped) => {
    const surface = item.surface();
    const lines = item.lines();
    if (surface === null && lines.length === 0) {
      return null;
    }
    const signal = item.signal();
    signal?.addEventListener("abort", dropped, { once: true });
    root.replaceChildren(...lines);
    paper.toggleAttribute("data-laid", true);
    const back = surface && putOn(root, surface);
    return {
      alone: signal !== null,
      back: () => {
        signal?.removeEventListener("abort", dropped);
        back?.();
        root.replaceChildren();
        paper.removeAttribute("data-laid");
      },
    };
  };
}

/** Move `surface` to the end of `root`, and what that returns takes it back. */
function putOn(root: ShadowRoot, surface: HTMLElement): () => void {
  const back = lend(surface);
  root.append(surface);
  const written = writeOut(surface);
  return () => {
    for (const each of written) {
      each.remove();
    }
    back();
  };
}

function sheetOf(styles: string): CSSStyleSheet {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(styles);
  return sheet;
}

/** A colour of the page's in a shade that shows on white, where the browser can tell how light it is. */
function onWhite(color: string): string {
  return CSS.supports("color", "oklch(from red l c h)")
    ? `oklch(from ${color} min(l, 0.7) c h)`
    : color;
}

/**
 * Take `surface` out of its place, and what that returns puts it back. A move
 * loses the focus and how far a box was scrolled, so those are set again; what
 * stands in for it keeps the page from closing up and scrolling meanwhile.
 */
function lend(surface: HTMLElement): () => void {
  const scrolled = [...within(surface)]
    .map((box) => ({ box, left: box.scrollLeft, top: box.scrollTop }))
    .filter(({ left, top }) => left !== 0 || top !== 0);
  const focused = focusedIn(surface);
  const place = document.createElement("div");
  place.style.setProperty("height", `${surface.offsetHeight}px`);
  surface.replaceWith(place);
  return () => {
    place.replaceWith(surface);
    for (const { box, left, top } of scrolled) {
      box.scrollTo({ left, top, behavior: "instant" });
    }
    if (document.activeElement === document.body) {
      focused?.focus({ preventScroll: true });
    }
  };
}

/** What has the focus in `surface`, inside a component's own tree too. */
function focusedIn(surface: HTMLElement): HTMLElement | null {
  let focused = (surface.getRootNode() as ShadowRoot).activeElement;
  if (!surface.contains(focused)) {
    return null;
  }
  while (focused?.shadowRoot?.activeElement) {
    focused = focused.shadowRoot.activeElement;
  }
  return focused as HTMLElement | null;
}

/** `node` and every element in it, those of open shadow trees included. */
function* within(node: Element): Generator<Element> {
  yield node;
  for (const child of [...(node.shadowRoot?.children ?? []), ...node.children]) {
    yield* within(child);
  }
}

/** Write out what each text field holds, since a field shows only what fits its box. */
function writeOut(surface: HTMLElement): Element[] {
  const fields = surface.querySelectorAll<HTMLInputElement>(
    '[part~="a2ui-text-field-input"]:not([type="password"])',
  );
  return [...fields].map((field) => {
    const written = document.createElement("div");
    written.className = "written";
    written.textContent = field.value;
    field.after(written);
    return written;
  });
}

function isLoading(element: Element): element is HTMLImageElement {
  return element instanceof HTMLImageElement && !element.complete;
}

/** The images of an item that are still on their way. */
function imagesOf(item: Printable): HTMLImageElement[] {
  const surface = item.surface();
  return surface === null ? [] : [...within(surface)].filter(isLoading);
}

/**
 * Wait until each item is there, and then each of its images, or has failed, for a
 * while at most; an image below the fold is asked for now.
 */
async function ready(items: readonly Printable[]): Promise<void> {
  const over = new AbortController();
  const late = new Promise((resolve) => {
    const timer = setTimeout(resolve, READY_MS);
    over.signal.addEventListener("abort", () => clearTimeout(timer));
  });
  const whole = async (item: Printable): Promise<void> => {
    await item.pending();
    const images = imagesOf(item).map((image) => {
      image.loading = "eager";
      return image.decode();
    });
    const dropped = new Promise((resolve) =>
      item.signal()?.addEventListener("abort", resolve, { signal: over.signal }),
    );
    await Promise.race([Promise.allSettled(images), dropped]);
  };
  await Promise.race([Promise.allSettled(items.map(whole)), late]);
  over.abort();
}
