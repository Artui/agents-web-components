import type { RunErrorDetail } from "./events/run_error_detail.js";

/**
 * A host's words for a failed run, drawn in the failed bubble after its icon.
 * A string renders as the bubble's text does, as sanitised markdown; a node is
 * inserted as it is, the host's own DOM; `null` keeps the chat's default words.
 */
export type RunErrorFormatter = (info: RunErrorDetail) => Node | string | null;
