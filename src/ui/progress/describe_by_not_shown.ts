/**
 * Describe `control`, a button that lets a call run, by the line `within` holds about arguments
 * that are not shown, or by nothing where it holds none. Somebody who tabs to the button hears
 * the line, which the tab order passes over.
 */
export function describeByNotShown(control: Element, within: ParentNode): void {
  const line = within.querySelector(".arguments-not-shown");
  if (line === null) {
    control.removeAttribute("aria-describedby");
  } else {
    control.setAttribute("aria-describedby", line.id);
  }
}
