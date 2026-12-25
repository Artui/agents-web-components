/**
 * Add `state` to the part names of `element` while `on`, beside the names it has: `::part()`
 * takes no attribute selector, so a page's CSS reaches a state only by a name of its own.
 */
export function nameState(element: Element, state: string, on: boolean): void {
  const others = (element.getAttribute("part") ?? "")
    .split(" ")
    .filter((name) => name !== "" && name !== state);
  element.setAttribute("part", [...others, ...(on ? [state] : [])].join(" "));
}
