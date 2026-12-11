/** {@link MESSAGE_ACTION_EVENT} detail: which host action was pressed, on which answer. */
export interface MessageActionDetail {
  /** The {@link MessageAction} id the host gave the button. */
  readonly id: string;
  /** The AG-UI id of the answer the row belongs to. */
  readonly messageId: string;
  /** The conversation the answer belongs to: the element's thread when it was drawn. */
  readonly threadId: string;
  /** The answer's text as rendered, read at click time. */
  readonly content: string;
}
