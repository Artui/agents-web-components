import type { SurfaceAction } from "../../core/surface_action_turn.js";

/**
 * The label of the component an action came from, or `""` when none is drawn or
 * they differ: a button in a list is drawn once per item, all under one id, and
 * nothing in the action says which was pressed.
 */
export function pressedLabel(
  { surfaceId, sourceComponentId }: SurfaceAction,
  drawn: ParentNode,
): string {
  const labels = new Set<string>();
  // Compared rather than selected by: both ids are the agent's.
  for (const control of drawn.querySelectorAll("[data-a2ui-surface] [data-a2ui-control]")) {
    // The nearest, since a container's own action is not the button inside it.
    const component = control.closest<HTMLElement>("[data-a2ui-id]");
    const surface = control.closest<HTMLElement>("[data-a2ui-surface]");
    if (
      component?.dataset["a2uiId"] === sourceComponentId &&
      surface?.dataset["a2uiSurface"] === surfaceId
    ) {
      const label = control.getAttribute("aria-label") ?? String(control.textContent);
      labels.add(label.replace(/\s+/g, " ").trim());
    }
  }
  const [label = ""] = labels;
  return labels.size === 1 ? label : "";
}
