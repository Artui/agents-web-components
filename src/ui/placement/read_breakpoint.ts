/** The width, in CSS px, at and below which the small-viewport shape applies by default. */
export const DEFAULT_BREAKPOINT = 600;

/** The attribute that moves the phone cut. */
export const BREAKPOINT_ATTRIBUTE = "data-small-viewport-breakpoint";

/** A breakpoint attribute's value as CSS px, or null when it is not a positive whole number. */
function parseBreakpoint(raw: string): number | null {
  const value = raw.trim();
  return /^\d+$/.test(value) && Number(value) > 0 ? Number(value) : null;
}

/** The host's breakpoint, reporting a value that is not one (a typo would move the cut silently). */
export function readBreakpoint(host: Element, report = true): number {
  const raw = host.getAttribute("data-small-viewport-breakpoint");
  const parsed = raw === null ? DEFAULT_BREAKPOINT : parseBreakpoint(raw);
  if (parsed !== null) {
    return parsed;
  }
  if (report) {
    console.error(
      `<ag-ui-chat>: ${BREAKPOINT_ATTRIBUTE}="${raw}" is not a positive whole number of ` +
        `CSS px — using ${DEFAULT_BREAKPOINT}.`,
    );
  }
  return DEFAULT_BREAKPOINT;
}
