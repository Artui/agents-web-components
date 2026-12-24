/**
 * Whether the user has asked the OS/browser to minimise motion.
 *
 * Honoured by every primitive that moves something, except `typeInto` and
 * `highlightThenClick`, which keep their explicit durations. The flash drops its fade
 * but still holds the ring: reduced motion asks for no animation, not no feedback.
 */
export function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
