import { PAGE_MAP_HANDLE_ATTRIBUTE, PAGE_MAP_LIMITS } from "../constants.js";
import { collectPageItems, type Found } from "./collect_page_items.js";
import type { PageMap, PageMapKind } from "./page_map.js";

/** Options for {@link pageMapFrom}. */
export interface PageMapFromOptions {
  /** Per-kind caps replacing the defaults in `PAGE_MAP_LIMITS`. */
  readonly limits?: Partial<Record<PageMapKind, number>>;
}

const DIGITS = /^\d+$/;

/** On the document, so a number is not reissued, by this copy of the walker or another. */
const NEXT_HANDLE = Symbol.for("agents-web-components.page-map.next-handle");

/**
 * A page map read from the live DOM: headings, landmarks, tabs, form fields,
 * buttons, links, table headers, open dialogs and shown alerts, each with a
 * `handle` the default `resolvePageTarget` resolves back to the element.
 *
 * Opt in with `chat.getPageMap = () => pageMapFrom()`. It reads what the page
 * says about its controls (labels, names, types, states such as required or
 * selected) and never what the user put in them: no field value, no password
 * or hidden input, no slider position, no editable text, no selected option,
 * and no query string of a link. It walks open shadow roots and skips the
 * subtree of every element of this package, of any element marked
 * `data-agent-ignore`, and of anything hidden, `inert` or `aria-hidden`. Of
 * the SVG elements only `<a>` links are listed; the HTML in a
 * `<foreignObject>` is listed as anywhere else.
 *
 * Each listed element is stamped with `data-agent-handle`; a handle is kept
 * across reads while its element is listed, and its number is not given out
 * again while the document lives. Each kind is capped (see
 * `PAGE_MAP_LIMITS`, overridable per call), and `truncated` counts what a cap
 * left out.
 *
 * An `alerts` entry is the text of a shown `role="alert"` region, such as the
 * banner a page raises when it refuses an action, so the agent reads the
 * refusal rather than guessing it from positions. Its text is the page's own
 * and is kept up to `PAGE_MAP_ALERT_TEXT_LIMIT` characters.
 */
export function pageMapFrom(
  root: ParentNode = document,
  options: PageMapFromOptions = {},
): PageMap {
  const { found, left } = collectPageItems(root, { ...PAGE_MAP_LIMITS, ...options.limits });
  const map: Record<string, Record<string, unknown>[]> = {};
  for (const { item, handle } of stamp(found)) {
    const list = map[item.kind] ?? [];
    list.push({ handle, ...item.fields });
    map[item.kind] = list;
  }
  return Object.keys(left).length === 0 ? map : { ...map, truncated: left };
}

/**
 * Stamps each listed element, keeping a handle it already has unless the
 * handle would resolve to another element first (a clone carries the stamp).
 */
function stamp(found: readonly Found[]): { readonly item: Found; readonly handle: string }[] {
  const select = (value: string): string => `[${PAGE_MAP_HANDLE_ATTRIBUTE}="${value}"]`;
  let next = (Reflect.get(document, NEXT_HANDLE) as number | undefined) ?? 0;
  for (const el of [
    ...document.querySelectorAll(`[${PAGE_MAP_HANDLE_ATTRIBUTE}]`),
    ...found.map(({ element }) => element),
  ]) {
    const value = el.getAttribute(PAGE_MAP_HANDLE_ATTRIBUTE) ?? "";
    if (DIGITS.test(value)) {
      next = Math.max(next, Number(value) + 1);
    }
  }
  const stamped = found.map((item) => {
    const { element } = item;
    const value = element.getAttribute(PAGE_MAP_HANDLE_ATTRIBUTE) ?? "";
    const scope = element.getRootNode() as Document | ShadowRoot;
    const own =
      DIGITS.test(value) &&
      scope.querySelector(select(value)) === element &&
      (scope === document || document.querySelector(select(value)) === null);
    const kept = own ? value : String(next++);
    element.setAttribute(PAGE_MAP_HANDLE_ATTRIBUTE, kept);
    return { item, handle: select(kept) };
  });
  Reflect.set(document, NEXT_HANDLE, next);
  return stamped;
}
