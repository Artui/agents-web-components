// The ./widget entry: one saved widget, drawn by id from a widgets mount with no chat on the page.

export type { A2uiComponentSchema } from "./a2ui/a2ui_component_schema.js";
export type { A2uiHostCatalog } from "./a2ui/a2ui_host_catalog.js";
export type { A2uiComponent } from "./a2ui/core/a2ui_component.js";
export type { CheckFailure } from "./a2ui/core/check_failure.js";
export type { ComponentRenderer } from "./a2ui/core/component_renderer.js";
export type { SurfaceScope } from "./a2ui/core/surface_scope.js";
export {
  WIDGET_ACTED_EVENT,
  WIDGET_ERROR_EVENT,
  WIDGET_LOADED_EVENT,
  WIDGET_PINNED_EVENT,
  WIDGET_REFRESHED_EVENT,
  WIDGET_SAVED_EVENT,
  WIDGET_TAG,
} from "./constants.js";
export type { ClientTool } from "./tools/client_tool_registry.js";
export { AgUiWidget } from "./widget/ag_ui_widget.js";
export { defineWidget } from "./widget/define_widget.js";
export type {
  WidgetActedDetail,
  WidgetErrorDetail,
  WidgetLoadedDetail,
  WidgetPinnedDetail,
  WidgetRefreshedDetail,
  WidgetStrings,
  WidgetStringsInput,
} from "./widget/types.js";
