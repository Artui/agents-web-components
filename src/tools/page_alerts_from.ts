import { PAGE_MAP_LIMITS } from "../constants.js";
import { collectPageItems } from "./collect_page_items.js";
import type { PageMapKind } from "./page_map.js";

/** An alert the page shows, as {@link pageAlertsFrom} lists it. */
export interface PageAlert {
  readonly text: string;
}

/**
 * The alerts {@link pageMapFrom} would list under `root`, without handles and
 * without stamping the page: the entry a host that builds its own page map
 * adds, as `getPageMap = () => ({ ...mine, alerts: pageAlertsFrom() })`.
 */
export function pageAlertsFrom(root: ParentNode = document): PageAlert[] {
  const limits = Object.fromEntries(
    Object.keys(PAGE_MAP_LIMITS).map((kind) => [
      kind,
      kind === "alerts" ? PAGE_MAP_LIMITS.alerts : 0,
    ]),
  ) as Record<PageMapKind, number>;
  return collectPageItems(root, limits).found.map(({ fields }) => ({
    text: fields["text"] as string,
  }));
}
