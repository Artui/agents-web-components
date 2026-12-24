/**
 * Say on `body`, a payload's region, whether something other than raw text is in it.
 *
 * `data-formatted` relaxes the preformatted whitespace in the shadow CSS. `::part()`
 * takes no attribute selector, so the region also names the state as a part beside
 * its own, `tool-card-args-formatted` or `tool-card-args-raw`.
 */
export function markPayload(body: HTMLElement, formatted: boolean): void {
  if (formatted) {
    body.setAttribute("data-formatted", "true");
  } else {
    body.removeAttribute("data-formatted");
  }
  const own = body.getAttribute("part")?.split(" ")[0];
  if (own !== undefined) {
    body.setAttribute("part", `${own} ${own}-${formatted ? "formatted" : "raw"}`);
  }
}
