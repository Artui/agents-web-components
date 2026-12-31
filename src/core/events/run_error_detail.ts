/**
 * Why a run failed: the `error` of a failed {@link RunFinishedDetail}, and what
 * a host's `formatRunError` is handed. Keys the failure did not carry are absent.
 */
export interface RunErrorDetail {
  /**
   * The failure's own words: a `RUN_ERROR`'s message, a refused POST's `error`
   * body field, or the thrown error's message. Server text, never markup; the
   * bubble shows the chat's own string for a known code instead.
   */
  readonly message: string;
  /**
   * A `RUN_ERROR`'s code, or a refused POST's JSON `code`; else one of the chat's own: `stalled`,
   * `unreachable` (no answer to the request) or `disconnected` (lost before the run ended).
   */
  readonly code?: string;
  /** The HTTP status of a run POST the server refused (non-2xx). */
  readonly status?: number;
}
