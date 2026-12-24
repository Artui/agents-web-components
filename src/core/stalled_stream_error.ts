/** The error a run's stream ends with when it sent no event for its limit. */
export class StalledStreamError extends Error {
  constructor(readonly ms: number) {
    super(`the run's stream sent no event for ${ms} ms`);
    this.name = "StalledStreamError";
  }
}
