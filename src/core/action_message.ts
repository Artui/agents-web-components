/** The finished answer a {@link MessageActionsProvider} is asked about. */
export interface ActionMessage {
  /** The answer's message id: only an answer with one gets host actions. */
  readonly id: string;
  /** The answer's text as rendered, the same text Copy puts on the clipboard. */
  readonly content: string;
}
