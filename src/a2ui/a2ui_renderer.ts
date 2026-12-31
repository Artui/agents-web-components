import type { ActivityRegistration } from "../core/activity_registration.js";
import { nameState } from "../ui/name_state.js";
import { A2UI_STYLES } from "./a2ui_styles.js";
import type { ChatGate } from "./chat_gate.js";
import type { A2uiErrorMessage } from "./core/a2ui_error_message.js";
import { applyOperations } from "./core/apply_operations.js";
import { drawSurfaces } from "./core/draw_surfaces.js";
import { idCounter } from "./core/id_counter.js";
import { isObject } from "./core/is_object.js";
import { notice } from "./core/notice.js";
import type { NoticeStrings } from "./core/notice_strings.js";
import type { OperationsOptions } from "./core/operations_options.js";
import type { Surface } from "./core/surface.js";
import type { UserAction } from "./core/user_action.js";
import { BASIC_FUNCTIONS } from "./functions/basic_functions.js";

interface Drawn {
  readonly key: string;
  readonly surfaces: readonly Surface[];
}

/** What {@link a2uiRenderer} draws with. */
export interface A2uiRendererOptions {
  /** The renderers of each catalog id a surface may be created under. */
  readonly catalogs: OperationsOptions["catalogs"];
  /** Send an action, answering whether it was sent. */
  readonly onAction: (action: UserAction) => Promise<boolean>;
  /** Hears the errors of a live draw. */
  readonly onError: (message: A2uiErrorMessage) => void;
  /** The language the catalog's functions write in. */
  readonly locale: () => string | undefined;
  /** Holds the surfaces' events back while the chat takes none. */
  readonly gate: ChatGate;
  /** Words for the notices. */
  readonly strings: NoticeStrings;
  /** What stands under the message's surfaces, asked once one of them drew. */
  readonly controlFor?: ((messageId: string) => HTMLElement | null) | undefined;
}

/**
 * The `a2ui-surface` activity renderer: draws the surfaces an
 * `{a2ui_operations: [...]}` snapshot leaves, and its `dispose` lets go of a
 * node's surfaces.
 *
 * The same content drawn again returns the node already on screen, so a
 * surface being typed into keeps its values. While `controlFor` answers with the
 * element already there, a redraw replaces the surfaces around it. A press that
 * was not sent is said under its surface until the next one.
 */
export function a2uiRenderer({
  catalogs,
  onAction,
  onError,
  locale,
  gate,
  strings,
  controlFor = () => null,
}: A2uiRendererOptions): Required<Pick<ActivityRegistration, "render" | "dispose">> {
  const drawn = new WeakMap<Node, Drawn>();
  const nextId = idCounter();
  const letGo = (last: Drawn | undefined): void => {
    for (const surface of last?.surfaces ?? []) {
      surface.dispose();
    }
  };
  const render: ActivityRegistration["render"] = (content, context) => {
    const { live, previous } = context;
    const key = `${live}:${JSON.stringify(content)}`;
    const last = previous === null ? undefined : drawn.get(previous);
    if (previous !== null && last?.key === key) {
      return previous;
    }
    try {
      return draw(content, context, key);
    } finally {
      // After the new ones follow the gate, which forgets a press once nothing follows it.
      letGo(last);
    }
  };
  const draw = (
    content: unknown,
    { messageId, previous, live }: Parameters<ActivityRegistration["render"]>[1],
    key: string,
  ): Node | null => {
    const operations = isObject(content) ? content["a2ui_operations"] : undefined;
    if (!Array.isArray(operations)) {
      return null;
    }
    const unsent = notice(strings.noticeUnsent);
    unsent.setAttribute("role", "alert");
    nameState(unsent, "a2ui-notice-unsent", true);
    const sayUnsent = (surfaceId: string): void =>
      (parts.find((part) => part.dataset["a2uiSurface"] === surfaceId) as HTMLElement).after(
        unsent,
      );
    const set = applyOperations(structuredClone(operations), {
      catalogs,
      gate,
      strings,
      functions: BASIC_FUNCTIONS,
      live,
      locale,
      nextId,
      onAction: (action) => {
        unsent.remove();
        void gate
          .press(() => onAction(action))
          .then((sent) => {
            if (!sent) {
              sayUnsent(action.surfaceId);
            }
          });
      },
      onHeld: sayUnsent,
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
    const parts: HTMLElement[] = [style, ...drawSurfaces(set, strings)];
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
  return { render, dispose: (node) => letGo(drawn.get(node)) };
}

/** Whether a surface's root is a component, not a notice or the place of one yet to come. */
function drewSomething(part: HTMLElement): boolean {
  return part.querySelector(":scope > [data-a2ui-id]") !== null;
}
