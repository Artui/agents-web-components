/**
 * The error a request ends with when `fetch` got no answer: offline, refused, or blocked. A
 * `TypeError` still, with the browser's own message, which differs from engine to engine.
 */
export class UnreachableServerError extends TypeError {}
