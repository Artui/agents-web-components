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
  /** Shown when the answer could not be read or written. */
  readonly failed: string;
}

/** A partial {@link AnswerStrings}, for a host that overrides some of the text. */
export type AnswerStringsInput = Partial<AnswerStrings>;

/** Where the element stands: nothing shown, asking, writing, an answer shown, or a failure. */
export type AnswerState = "idle" | "loading" | "generating" | "done" | "failed";
