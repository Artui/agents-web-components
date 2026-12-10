/**
 * The finished answer a {@link MessageFooterRenderer} draws a footer for.
 *
 * A shape both `<ag-ui-chat>` and `<ag-ui-answer>` can fill, so one renderer
 * serves either element.
 */
export interface FooterMessage {
  /** The message id, when the stream or the store named one. */
  readonly id: string | undefined;
  /** The answer's text, as the model wrote it (markdown, not the rendered HTML). */
  readonly content: string;
  /** The message's metadata as it arrived, unread: narrow it before use. */
  readonly metadata: unknown;
  /** Whether the answer was redrawn from history rather than streamed just now. */
  readonly restored: boolean;
}
