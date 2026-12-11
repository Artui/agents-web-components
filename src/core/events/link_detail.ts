/** {@link LINK_EVENT} detail: which link was clicked, in which answer. */
export interface LinkDetail {
  /** The link's target, resolved against the page: what the browser would open. */
  readonly href: string;
  /**
   * The AG-UI id of the answer the link is in, or `null` while it is still
   * streaming, and for an answer the stream or the store named no id for.
   */
  readonly messageId: string | null;
}
