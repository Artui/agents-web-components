import { keptNames } from "./kept_names.js";

/** What `data-print-page-header` can keep of the lines a browser prints around a page. */
const NAMES = ["page-number", "date"] as const;

const BOX = "font: 8pt sans-serif; color: #555555;";

/**
 * The page's styles, for as long as it prints, that take the browser's own lines off
 * the paper, all but what `value` names, a date in `locale`, else the browser's; none
 * where it says to print as ever.
 *
 * A browser leaves a line out where the page's margin has no room for it, so the space
 * there is the body's padding, on each page anew: where a browser cannot repeat that,
 * the print stays as it is. In what margin is left, a box of the page's own takes the
 * place of Chromium's whole line. Firefox draws no such box and keeps its line, which
 * has the page number and the date and no address.
 */
export function pageHeaderStyles(value: string | null, locale?: string): string {
  const kept = keptNames(value, NAMES);
  if (kept === null) {
    return "";
  }
  const today = new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(new Date());
  const number = kept.has("page-number")
    ? `@bottom-right { content: counter(page) " / " counter(pages); ${BOX} }`
    : "";
  // What escapes a name escapes a string too.
  const date = kept.has("date") ? `@bottom-left { content: "${CSS.escape(today)}"; ${BOX} }` : "";
  const [margin, padding] = kept.size === 0 ? ["0", "15mm"] : ["0 15mm 15mm", "15mm 0 0"];
  return `
@layer ag-ui-print {
  @supports (box-decoration-break: clone) {
    @page {
      margin: ${margin} !important;
      ${number}
      ${date}
    }
    @media print {
      body {
        padding: ${padding} !important;
        box-decoration-break: clone !important;
      }
    }
  }
}
`;
}
