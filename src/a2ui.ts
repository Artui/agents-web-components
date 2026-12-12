import { A2UI_CONTEXT_DESCRIPTION } from "./a2ui/a2ui_context_description.js";
import type { A2uiHost } from "./a2ui/a2ui_host.js";
import type { A2uiOptions } from "./a2ui/a2ui_options.js";
import { a2uiRenderer } from "./a2ui/a2ui_renderer.js";
import { actionRequest } from "./a2ui/action_request.js";
import { hostCatalog } from "./a2ui/host_catalog.js";
import { overContextCap } from "./a2ui/over_context_cap.js";
import { randomRunId } from "./core/random_run_id.js";

export type { A2uiComponentSchema } from "./a2ui/a2ui_component_schema.js";
export type { A2uiHost } from "./a2ui/a2ui_host.js";
export type { A2uiHostCatalog } from "./a2ui/a2ui_host_catalog.js";
export type { A2uiOptions } from "./a2ui/a2ui_options.js";
export type { A2uiComponent } from "./a2ui/core/a2ui_component.js";
export type { A2uiErrorMessage } from "./a2ui/core/a2ui_error_message.js";
export type { CheckFailure } from "./a2ui/core/check_failure.js";
export type { ComponentRenderer } from "./a2ui/core/component_renderer.js";
export type { SurfaceScope } from "./a2ui/core/surface_scope.js";

/**
 * Draw A2UI 1.0 surfaces in `chat` and send their actions back.
 *
 * Registers the `a2ui-surface` activity renderer, posts this renderer's catalog,
 * with `options.catalog`'s components when the host adds some, as the context
 * entry the server reads its components from, and starts a run with
 * `forwardedProps.a2uiAction` for each action a live surface sends.
 * Returns the function that stops posting the catalog.
 *
 * When the server's capabilities document states `maxContextChars` and the
 * catalog is longer, the console is warned once, at the first run; the catalog
 * is posted whole either way.
 */
export function registerA2ui(chat: A2uiHost, options: A2uiOptions = {}): () => void {
  const onError = options.onError ?? ((message) => console.warn("A2UI error", message));
  const { posted, renderers } = hostCatalog(options.catalog);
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
  chat.registerActivityRenderer({
    type: "a2ui-surface",
    render: a2uiRenderer(
      renderers,
      (action) => {
        void chat.run(actionRequest(action, randomRunId()));
      },
      onError,
    ),
  });
  return chat.registerContext(() => {
    // Read at a run, not here: the host may set the URL or its headers after registering.
    // The comparison is advice: a host whose getCapabilities fails still posts the entry.
    compare().catch(() => {});
    return [{ description: A2UI_CONTEXT_DESCRIPTION, value: catalog }];
  });
}
