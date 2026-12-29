import { LINK_EVENT } from "../../constants.js";
import type { LinkDetail } from "../../core/events/link_detail.js";

/**
 * Fire a cancelable {@link LINK_EVENT} from `origin`, and say whether the link
 * is still to be opened: `false` once a listener cancelled it.
 */
export function offerLink(origin: Element, detail: LinkDetail): boolean {
  return origin.dispatchEvent(
    new CustomEvent<LinkDetail>(LINK_EVENT, {
      detail,
      bubbles: true,
      composed: true,
      cancelable: true,
    }),
  );
}
