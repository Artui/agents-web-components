import { LINK_EVENT } from "../../constants.js";
import type { LinkDetail } from "../../core/events/link_detail.js";

/**
 * Offer every plain click on a link under `root` to the host, as a cancelable
 * {@link LINK_EVENT} fired from `owner`, and keep the browser off the link when
 * the host cancels it.
 *
 * Delegated, so it holds for links drawn after it was set up and for a body
 * redrawn wholesale. `messageIdOf` names the answer a link is in, or returns
 * `undefined` for a link the element did not draw from an answer, which is
 * left alone. A click with a modifier key or a button other than the main one
 * is the browser's: it opens a tab, a window or a download the user chose.
 */
export function interceptLinks(
  root: HTMLElement,
  owner: HTMLElement,
  messageIdOf: (anchor: HTMLAnchorElement) => string | null | undefined,
): void {
  root.addEventListener("click", (event) => {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
      return;
    }
    const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
    if (!(anchor instanceof HTMLAnchorElement)) {
      return;
    }
    const messageId = messageIdOf(anchor);
    if (messageId === undefined) {
      return;
    }
    const followed = owner.dispatchEvent(
      new CustomEvent<LinkDetail>(LINK_EVENT, {
        detail: { href: anchor.href, messageId },
        bubbles: true,
        composed: true,
        cancelable: true,
      }),
    );
    if (!followed) {
      event.preventDefault();
    }
  });
}
