import { nameState } from "../../ui/name_state.js";
import type { ComponentRenderer } from "../core/component_renderer.js";

const VARIANTS: readonly unknown[] = ["default", "primary", "borderless"];

/**
 * The basic catalog's `Button`: its child inside a native button that runs
 * `action` through the surface on a click. Any failing `@checks` rule disables
 * it at once, as the spec says, and its message shows under the button so the
 * user can see why. An action the surface's gate holds back disables it too.
 */
export const button: ComponentRenderer = (component, scope) => {
  const root = document.createElement("div");
  const variant = VARIANTS.includes(component["variant"])
    ? String(component["variant"])
    : "default";
  root.dataset["variant"] = variant;
  const control = document.createElement("button");
  control.setAttribute("part", "a2ui-button-control");
  nameState(control, "a2ui-button-control-primary", variant === "primary");
  nameState(control, "a2ui-button-control-borderless", variant === "borderless");
  control.setAttribute("data-a2ui-control", "");
  control.type = "button";
  control.append(scope.child(component["child"]));

  const message = document.createElement("div");
  message.setAttribute("part", "a2ui-button-message");
  message.id = scope.nextId("a2ui-check");
  message.hidden = true;
  root.append(control, message);

  let allowed = true;
  let failing = false;
  const enable = (): void => {
    control.disabled = !scope.live || failing || !allowed;
  };
  scope.gate(component["action"], (next) => {
    allowed = next;
    enable();
  });
  scope.checks(component, (failures) => {
    failing = failures.length > 0;
    enable();
    message.textContent = failures
      .map((failure) => failure.message)
      .filter((text) => text !== "")
      .join("\n");
    message.hidden = message.textContent === "";
    if (message.hidden) {
      control.removeAttribute("aria-describedby");
    } else {
      control.setAttribute("aria-describedby", message.id);
    }
  });
  control.addEventListener("click", () => scope.act(component["action"], component));
  return root;
};
