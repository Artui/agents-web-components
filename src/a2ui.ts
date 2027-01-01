import { A2UI_CONTEXT_DESCRIPTION } from "./a2ui/a2ui_context_description.js";
import type { A2uiHost } from "./a2ui/a2ui_host.js";
import type { A2uiOptions } from "./a2ui/a2ui_options.js";
import { a2uiRenderer } from "./a2ui/a2ui_renderer.js";
import { actionRequest } from "./a2ui/action_request.js";
import { ChatGate } from "./a2ui/chat_gate.js";
import { idCounter } from "./a2ui/core/id_counter.js";
import { DEFAULT_NOTICES } from "./a2ui/core/notice_strings.js";
import { hostCatalog } from "./a2ui/host_catalog.js";
import { overContextCap } from "./a2ui/over_context_cap.js";
import { SaveControl, type WidgetSavedDetail } from "./a2ui/save_control.js";
import { RUN_FINISHED_EVENT, WIDGET_PINNED_EVENT, WIDGET_SAVED_EVENT } from "./constants.js";
import { randomRunId } from "./core/random_run_id.js";
import { readUrl } from "./core/read_url.js";
import type { WidgetPinnedDetail } from "./widget/types.js";

export type { A2uiComponentSchema } from "./a2ui/a2ui_component_schema.js";
export type { A2uiHost } from "./a2ui/a2ui_host.js";
export type { A2uiHostCatalog } from "./a2ui/a2ui_host_catalog.js";
export type { A2uiOptions, A2uiStrings } from "./a2ui/a2ui_options.js";
export type { A2uiComponent } from "./a2ui/core/a2ui_component.js";
export type { A2uiErrorMessage } from "./a2ui/core/a2ui_error_message.js";
export type { CheckFailure } from "./a2ui/core/check_failure.js";
export type { ComponentRenderer } from "./a2ui/core/component_renderer.js";
export type { OfferedColumn, OfferedData } from "./a2ui/core/offered_data.js";
export type { SurfaceScope } from "./a2ui/core/surface_scope.js";
export type { ChartComponentStrings } from "./a2ui/display/chart_component.js";
export { chartComponent } from "./a2ui/display/chart_component.js";
export type { WidgetSavedDetail } from "./a2ui/save_control.js";
export { WIDGET_PINNED_EVENT, WIDGET_SAVED_EVENT } from "./constants.js";
export type { WidgetPinnedDetail } from "./widget/types.js";

/** The optional members of {@link A2uiHost} that saving a surface takes, all of them. */
const SAVING_MEMBERS = [
  "addEventListener",
  "dispatchEvent",
  "getAttribute",
  "getCapabilities",
  "request",
  "running",
  "threadId",
] as const;

type SavingHost = A2uiHost & Required<Pick<A2uiHost, (typeof SAVING_MEMBERS)[number]>>;

/**
 * Draw A2UI 1.0 surfaces in `chat` and send their actions back.
 *
 * Registers the `a2ui-surface` activity renderer, posts this renderer's catalog,
 * with `options.catalog`'s components when the host adds some, as the context
 * entry the server reads its components from, and starts a run with
 * `forwardedProps.a2uiAction` for each action a live surface sends. While the
 * chat runs or waits for the person, the buttons that send one are disabled.
 * Returns the function that stops posting the catalog.
 *
 * Under a surface of a chat with `data-widgets-url` it offers to save the
 * surface as a widget, when the chat's capabilities document, if it names one,
 * lists `widgets`. A save fires `ag-ui-widget-saved` on the chat, and with
 * `options.pinOnSave` pins the widget too, which fires `ag-ui-widget-pinned` there.
 *
 * When the server's capabilities document states `maxContextChars` and the
 * catalog is longer, the console is warned once, at the first run; the catalog
 * is posted whole either way.
 */
export function registerA2ui(chat: A2uiHost, options: A2uiOptions = {}): () => void {
  const onError = options.onError ?? ((message) => console.warn("A2UI error", message));
  const blocked = Boolean(options.blockRemoteImages);
  const { posted, renderers } = hostCatalog(options.catalog, "registerA2ui", () => blocked);
  const catalog = JSON.stringify(posted);
  let reported = false;
  const compare = async (): Promise<void> => {
    const document = await chat.getCapabilities?.();
    const problem = overContextCap(catalog, document?.maxContextChars);
    if (problem !== null && !reported) {
      reported = true;
      console.warn(problem);
    }
  };
  const saves = canSave(chat) ? surfaceSaves(chat, options) : undefined;
  const surfaces = a2uiRenderer({
    catalogs: renderers,
    onAction: (action) => chat.run(actionRequest(action, randomRunId())),
    onError,
    locale: () => chat.locale,
    gate: new ChatGate(chat),
    strings: { ...DEFAULT_NOTICES, ...options.strings },
    controlFor: saves?.controlFor,
  });
  chat.registerActivityRenderer({
    type: "a2ui-surface",
    render: (content, context) => {
      const node = surfaces.render(content, context);
      saves?.drew(context.messageId, content);
      return node;
    },
    dispose: (node) => {
      surfaces.dispose(node);
      saves?.dispose(node);
    },
  });
  return chat.registerContext(() => {
    // Read at a run, not here: the host may set the URL or its headers after registering.
    // The comparison is advice: a host whose getCapabilities fails still posts the entry.
    compare().catch(() => {});
    return [{ description: A2UI_CONTEXT_DESCRIPTION, value: catalog }];
  });
}

function canSave(chat: A2uiHost): chat is SavingHost {
  return SAVING_MEMBERS.every((member) => member in chat);
}

/** The save controls of one chat, each kept while its message is drawn or its form is in use. */
function surfaceSaves(chat: SavingHost, { strings = {}, pinOnSave }: A2uiOptions) {
  const tell = <T>(type: string, detail: T): void => {
    chat.dispatchEvent(new CustomEvent<T>(type, { detail, bubbles: true, composed: true }));
  };
  const controls = new Map<string, SaveControl>();
  const nextId = idCounter();
  const declared = async (): Promise<boolean> => {
    // Only the attribute tells a chat with no document from one whose document could not be read.
    if (readUrl(chat, "data-capabilities-url") === null) {
      return true;
    }
    const surfaces: unknown = (await chat.getCapabilities())?.surfaces;
    return Array.isArray(surfaces) && surfaces.includes("widgets");
  };
  // Fires once the run is settled, for a run of another thread too, which `running` tells apart.
  chat.addEventListener(RUN_FINISHED_EVENT, () => {
    for (const control of controls.values()) {
      control.hold(chat.running);
    }
  });
  const keyOf = (messageId: string): string => JSON.stringify([chat.threadId, messageId]);
  return {
    drew: (messageId: string, content: unknown): void => {
      controls.get(keyOf(messageId))?.drew(content);
    },
    controlFor: (messageId: string): HTMLElement | null => {
      const url = readUrl(chat, "data-widgets-url");
      const threadId = chat.threadId;
      if (url === null || threadId === null) {
        return null;
      }
      const key = keyOf(messageId);
      let control = controls.get(key);
      if (control === undefined) {
        const made = new SaveControl({
          url,
          threadId,
          messageId,
          request: (to, init) => chat.request(to, init),
          strings,
          nextId,
          onSaved: (detail) => tell<WidgetSavedDetail>(WIDGET_SAVED_EVENT, detail),
          onPinned: pinOnSave
            ? (id) => tell<WidgetPinnedDetail>(WIDGET_PINNED_EVENT, { id, pinned: true })
            : undefined,
        });
        controls.set(key, made);
        declared().then(
          (yes) => {
            if (yes) {
              made.offer();
            }
          },
          () => {},
        );
        control = made;
      }
      control.hold(chat.running);
      return control.element;
    },
    dispose: (node: Node): void => {
      for (const [key, control] of controls) {
        if (node.contains(control.element) && !control.inUse) {
          controls.delete(key);
        }
      }
    },
  };
}
