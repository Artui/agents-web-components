import { PAPER_STYLES } from "./paper_styles.js";
import type { Printable } from "./types.js";
import { WIDGET_STYLES } from "./widget_styles.js";

/** The element a widget is printed on: in the body only while it is, which says that a print is under way. */
const PAPER_TAG = "ag-ui-print";

/** The longest a print waits for images. Browsers forget the press that asked for it after about 5 seconds. */
const IMAGES_MS = 3000;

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
  }
}
`;

/**
 * Print `items`, each on paper of its own, and nothing else of the page. It
 * resolves once all is back in its place, whether it was printed or not.
 *
 * What a page cuts off cannot be repaired where it stands, so each surface is
 * moved into an element at the end of the body, itself and not a copy, since a
 * copy of a component that was given its data through a property is blank. One
 * print at a time: it does nothing while another is under way, unless no dialog
 * opened for that one, or once `signal` is aborted, which also ends it.
 */
export async function printOnPaper(
  title: string,
  items: readonly Printable[],
  signal: AbortSignal,
): Promise<void> {
  document.dispatchEvent(new Event(NEXT_PRINT));
  if (document.querySelector(PAPER_TAG) !== null) {
    return;
  }
  const papers = items.map(() => document.createElement(PAPER_TAG));
  document.body.append(...papers);
  const loading = items.flatMap(({ surface }) => [...within(surface)].filter(isLoading));
  // With none, the dialog opens in the task of the press, as some browsers want it to.
  if (loading.length > 0) {
    await loaded(loading, signal);
  }
  const clear = (): void => {
    for (const paper of papers) {
      paper.remove();
    }
  };
  if (signal.aborted) {
    clear();
    return;
  }
  const sheets = items.map((item, at) => paperOf(item, papers[at] as HTMLElement));
  await dialog(title, sheets, signal, clear);
}

/**
 * Open the dialog with everything on paper, take it back when it closes, whatever
 * becomes of it, and then `clear` the paper away.
 */
function dialog(
  title: string,
  sheets: readonly (() => () => void)[],
  signal: AbortSignal,
  clear: () => void,
): Promise<void> {
  const page = sheetOf(PAGE_STYLES);
  let undo: (() => void) | null = null;
  const takeBack = (): void => {
    undo?.();
    undo = null;
  };
  const lay = (): void => {
    if (undo !== null) {
      return;
    }
    const before = document.title;
    // A browser proposes it as the file's name.
    document.title = title || before;
    const printed = document.title;
    const back = sheets.map((put) => put());
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, page];
    undo = () => {
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter((sheet) => sheet !== page);
      if (document.title === printed) {
        document.title = before;
      }
      for (const each of back) {
        each();
      }
    };
  };
  return new Promise((resolve) => {
    const over = new AbortController();
    const heard = { signal: over.signal, capture: true };
    const end = (): void => {
      over.abort();
      takeBack();
      clear();
      resolve();
    };
    let begun = false;
    let refused = false;
    signal.addEventListener("abort", end, heard);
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

/** Make `paper` ready for `item`: what that returns puts it there, and what this one returns takes it back. */
function paperOf({ element, surface, lines }: Printable, paper: HTMLElement): () => () => void {
  const root = paper.attachShadow({ mode: "open" });
  root.adoptedStyleSheets = [sheetOf(WIDGET_STYLES), sheetOf(PAPER_STYLES)];
  // The paper stands in the body, out of reach of what is set on an element around the widget.
  const look = getComputedStyle(element);
  paper.style.setProperty("direction", look.direction);
  for (const [name] of WIDGET_STYLES.matchAll(/--ag-ui-[\w-]+/g)) {
    const value = look.getPropertyValue(name);
    if (value !== "") {
      paper.style.setProperty(name, KEPT_COLORS.test(name) ? onWhite(value) : value);
    }
  }
  paper.style.setProperty("--ag-ui-font", look.fontFamily);
  return () => {
    const back = lend(surface);
    root.replaceChildren(...lines(), surface);
    const written = writeOut(surface);
    return () => {
      for (const each of written) {
        each.remove();
      }
      back();
      root.replaceChildren();
    };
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

/** Wait until each image is there or has failed, for a while at most; one below the fold is asked for now. */
async function loaded(images: readonly HTMLImageElement[], signal: AbortSignal): Promise<void> {
  for (const image of images) {
    image.loading = "eager";
  }
  const over = new AbortController();
  const late = new Promise((resolve) => {
    const timer = setTimeout(resolve, IMAGES_MS);
    signal.addEventListener("abort", resolve, { signal: over.signal });
    over.signal.addEventListener("abort", () => clearTimeout(timer));
  });
  await Promise.race([Promise.allSettled(images.map((image) => image.decode())), late]);
  over.abort();
}
