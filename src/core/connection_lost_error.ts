/**
 * Raised when a run's stream closes cleanly at the transport level but never
 * emits a terminal AG-UI event, so the run neither finished nor errored. Routed
 * to {@link AgUiClientHandlers.onError} (it is not an abort), turning a silent
 * "stuck pending" into a visible "connection lost".
 */
export class ConnectionLostError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConnectionLostError";
  }
}
