/**
 * Move focus off a sub-agent panel's Stop that is about to be hidden, which
 * would drop it to nothing: to the panel's row, its toggle, or to the panel
 * itself while that toggle is disabled because the child has called no tool.
 * Focus that is anywhere else stays there.
 */
export function leaveSubagentStop(panel: Element): void {
  const focused = (panel.getRootNode() as Document | ShadowRoot).activeElement;
  if (focused === null || focused !== panel.querySelector(".subagent-stop")) {
    return;
  }
  const row = panel.querySelector(".subagent-row") as HTMLButtonElement;
  if (row.disabled) {
    panel.setAttribute("tabindex", "-1");
    (panel as HTMLElement).focus({ preventScroll: true });
    return;
  }
  row.focus({ preventScroll: true });
}
