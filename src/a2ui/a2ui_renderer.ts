import type { ActivityRenderer } from "../core/activity_renderer.js";
import { A2UI_STYLES } from "./a2ui_styles.js";
import type { A2uiErrorMessage } from "./core/a2ui_error_message.js";
import { applyOperations } from "./core/apply_operations.js";
import { drawSurfaces } from "./core/draw_surfaces.js";
import { idCounter } from "./core/id_counter.js";
import { isObject } from "./core/is_object.js";
import type { OperationsOptions } from "./core/operations_options.js";
import type { Surface } from "./core/surface.js";
import type { UserAction } from "./core/user_action.js";
import { BASIC_FUNCTIONS } from "./functions/basic_functions.js";

interface Drawn {
  readonly key: string;
  readonly surfaces: readonly Surface[];
}

/**
 * The `a2ui-surface` activity renderer: draws the surfaces an
 * `{a2ui_operations: [...]}` snapshot leaves with the renderers `catalogs` holds
 * for each one's catalog id, actions to `onAction` and, from a
 * live draw only, errors to `onError`.
 *
 * The same content drawn again returns the node already on screen, so a
 * surface being typed into keeps its values. `controlFor` is asked for what
 * stands under the message's surfaces once one of them drew; while it answers
 * with the element already there, a redraw replaces the surfaces around it.
 * `locale` is the language the catalog's functions write in.
 */
export function a2uiRenderer(
  catalogs: OperationsOptions["catalogs"],
  onAction: (action: UserAction) => void,
  onError: (message: A2uiErrorMessage) => void,
  locale: () => string | undefined,
  controlFor: (messageId: string) => HTMLElement | null = () => null,
): ActivityRenderer {
  const drawn = new WeakMap<Node, Drawn>();
  const nextId = idCounter();
  return (content, { messageId, previous, live }) => {
    const key = `${live}:${JSON.stringify(content)}`;
    const last = previous === null ? undefined : drawn.get(previous);
    if (previous !== null && last?.key === key) {
      return previous;
    }
    for (const surface of last?.surfaces ?? []) {
      surface.dispose();
    }
    const operations = isObject(content) ? content["a2ui_operations"] : undefined;
    if (!Array.isArray(operations)) {
      return null;
    }
    const set = applyOperations(structuredClone(operations), {
      catalogs,
      functions: BASIC_FUNCTIONS,
      live,
      locale,
      nextId,
      onAction,
      onError: (error) => {
        if (live) {
          onError({ version: "1.0", error });
        }
      },
    });
    const surfaces = [...set.values()].flatMap(({ surface }) =>
      surface === null ? [] : [surface],
    );
    const style = document.createElement("style");
    style.textContent = A2UI_STYLES;
    const parts = [style, ...drawSurfaces(set)];
    const control = parts.some(drewSomething) ? controlFor(messageId) : null;
    if (previous !== null && control !== null && control.parentNode === previous) {
      // Moving the control would take the focus out of its form, so it is drawn around.
      for (const child of [...previous.childNodes]) {
        if (child !== control) {
          child.remove();
        }
      }
      control.before(...parts);
      drawn.set(previous, { key, surfaces });
      return previous;
    }
    const node = document.createElement("div");
    node.append(...parts);
    if (control !== null) {
      node.append(control);
    }
    drawn.set(node, { key, surfaces });
    return node;
  };
}

/** Whether a surface's root is a component, not a notice or the place of one yet to come. */
function drewSomething(part: HTMLElement): boolean {
  return part.querySelector(":scope > [data-a2ui-id]") !== null;
}
