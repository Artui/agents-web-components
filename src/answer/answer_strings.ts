import type { AnswerStrings } from "./types.js";

/** The answer's English text; a host's `strings` is merged over it. */
export const DEFAULT_ANSWER_STRINGS: AnswerStrings = {
  open: "Explain",
  loading: "Loading the answer...",
  generating: "Writing the answer...",
  regenerate: "Regenerate",
  failed: "Could not load the answer.",
  empty: "No answer yet.",
  generate: "Write the answer",
  answerNote: "",
};
