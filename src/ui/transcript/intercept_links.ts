import { offerLink } from "./offer_link.js";

/**
 * Offer every plain click on a link under `root` to the host, as a cancelable
 * `ag-ui-link` fired from `owner`, and keep the browser off the link when
 * the host cancels it.
 *
 * Delegated, so it holds for links drawn after it was set up and for a body
 * redrawn wholesale. `messageIdOf` names the answer a link is in, `null` for
 * one in no answer, or returns `undefined` for a link the host is not offered,
 * which is left alone. A click with a modifier key or a button other than the
 * main one is the browser's: it opens a tab, a window or a download the user
 * chose. So is a link with a `download` attribute, which goes to no page. A
 * click cancelled on its way here already has a handler, a host component's own.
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
    if (event.defaultPrevented) {
      return;
    }
    const anchor =
      event.target instanceof Element ? event.target.closest("a[href]:not([download])") : null;
    if (!(anchor instanceof HTMLAnchorElement)) {
      return;
    }
    const messageId = messageIdOf(anchor);
    if (messageId === undefined) {
      return;
    }
    if (!offerLink(owner, { href: anchor.href, messageId })) {
      event.preventDefault();
    }
  });
}
