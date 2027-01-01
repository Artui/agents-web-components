/** The text `<ag-ui-answer>` draws; a host's `strings` is merged over the English default. */
export interface AnswerStrings {
  /** The trigger's text when the element has no slotted label. */
  readonly open: string;
  /** Shown while the stored answer is asked for. */
  readonly loading: string;
  /** Shown while a new answer is written. */
  readonly generating: string;
  /** The control that asks for a new answer. */
  readonly regenerate: string;
  /** The control that stops an answer while it is written. */
  readonly stop: string;
  /** Shown under an answer stopped while it was written. */
  readonly stopped: string;
  /** Shown when the answer could not be read or written. */
  readonly failed: string;
  /** The control that asks again for an answer that failed. */
  readonly retry: string;
  /** Shown under the answer a server kept when a regenerate failed. */
  readonly regenerateFailed: string;
  /** Shown when an open from code found no stored answer. */
  readonly empty: string;
  /** The control that writes an answer where none is stored. */
  readonly generate: string;
  /**
   * The note under a finished answer, replacing `data-answer-note`'s text when
   * not empty. Empty by default: the attribute's own text is the note.
   */
  readonly answerNote: string;
  /** The action row's accessible name, under `data-message-actions`. */
  readonly messageActions: string;
  /** The copy action's label. */
  readonly copy: string;
  /** The copy action's label for a moment after a copy. */
  readonly copied: string;
  /** The copy action's label for a moment after a refused copy. */
  readonly copyFailed: string;
  /** The rate-up action's label. */
  readonly feedbackUp: string;
  /** The rate-down action's label. */
  readonly feedbackDown: string;
}

/** A partial {@link AnswerStrings}, for a host that overrides some of the text. */
export type AnswerStringsInput = Partial<AnswerStrings>;

/**
 * Where the element stands: nothing shown, asking, writing, an answer shown, a
 * failure, no stored answer (an open from code, which never writes one), or an
 * answer stopped while written, its partial text kept.
 */
export type AnswerState =
  "idle" | "loading" | "generating" | "done" | "failed" | "empty" | "stopped";

/** What every answer lifecycle event carries: the element's state and the latest body's fields. */
export interface AnswerEventDetail {
  /** The answer's thread, from the latest body or the stream's run; null before either. */
  readonly threadId: string | null;
  /** The element's {@link AnswerState} when the event fires. */
  readonly status: AnswerState;
  /** When the shown answer was written, as the body sent it; null after a stream until `ag-ui-answer-stored`. */
  readonly generatedAt: string | null;
  /** Whether a tool call of the run that wrote it failed. */
  readonly degraded: boolean;
  /** Whether this reader may regenerate. */
  readonly canRegenerate: boolean;
}
