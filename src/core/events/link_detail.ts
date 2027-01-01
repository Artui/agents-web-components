/** {@link LINK_EVENT} detail: which link was clicked, and in which answer if it was in one. */
export interface LinkDetail {
  /** The link's target, resolved against the page: what the browser would open, or `openUrl`'s checked URL. */
  readonly href: string;
  /**
   * The AG-UI id of the answer the link is in, or `null` while it is still
   * streaming, for an answer the stream or the store named no id for, and for
   * a link or an `openUrl` in a saved widget or in a surface in the chat, and
   * for the one to the saved widgets in How this works.
   */
  readonly messageId: string | null;
}
