/** A stored answer drawn from a JSON body, or an open from code that found none (status `empty`). */
export const ANSWER_LOADED_EVENT = "ag-ui-answer-loaded";
/** A run's stream opened: a new answer, a regenerated one, or a running one followed. */
export const ANSWER_STREAMING_EVENT = "ag-ui-answer-streaming";
/** A streamed answer finished and is drawn. */
export const ANSWER_DONE_EVENT = "ag-ui-answer-done";
/** The answer could not be read or written. */
export const ANSWER_ERROR_EVENT = "ag-ui-answer-error";
/** A regenerated answer finished and is drawn, in place of done. */
export const ANSWER_REGENERATED_EVENT = "ag-ui-answer-regenerated";
