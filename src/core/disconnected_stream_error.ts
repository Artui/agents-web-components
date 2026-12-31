/**
 * The error a run's stream ends with when its connection was lost before the body was read to
 * the end. A `TypeError` still, with the browser's own message, which differs from engine to engine.
 */
export class DisconnectedStreamError extends TypeError {}
