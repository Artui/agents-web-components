// The ./widget entry: one saved widget, drawn by id from a widgets mount with no chat on the page,
// and the list of the ones a viewer pinned or may see.

export type { A2uiComponentSchema } from "./a2ui/a2ui_component_schema.js";
export type { A2uiHostCatalog } from "./a2ui/a2ui_host_catalog.js";
export type { A2uiComponent } from "./a2ui/core/a2ui_component.js";
export type { CheckFailure } from "./a2ui/core/check_failure.js";
export type { ComponentRenderer } from "./a2ui/core/component_renderer.js";
export type { OfferedColumn, OfferedData } from "./a2ui/core/offered_data.js";
export type { SurfaceScope } from "./a2ui/core/surface_scope.js";
export type { ChartComponentStrings } from "./a2ui/display/chart_component.js";
export { chartComponent } from "./a2ui/display/chart_component.js";
export {
  CHAT_ABOUT_EVENT,
  WIDGET_ACTED_EVENT,
  WIDGET_DELETED_EVENT,
  WIDGET_ERROR_EVENT,
  WIDGET_LOADED_EVENT,
  WIDGET_PINNED_EVENT,
  WIDGET_REFRESHED_EVENT,
  WIDGET_SAVED_EVENT,
  WIDGET_SHARED_EVENT,
  WIDGET_TAG,
  WIDGETS_LOADED_EVENT,
  WIDGETS_TAG,
} from "./constants.js";
export type { LinkDetail } from "./core/events/link_detail.js";
export type { Managed, ManagedLink } from "./core/managed.js";
export type { ClientTool } from "./tools/client_tool_registry.js";
export type { ArgumentDisplay, ArgumentDisplays } from "./tools/parse_argument_displays.js";
export type { WidgetInclude, WidgetReference } from "./ui/place/widget_reference.js";
export type {
  ToolPayload,
  ToolPayloadFormatter,
  ToolPayloadSource,
} from "./ui/progress/tool_call_card.js";
export { AgUiWidget } from "./widget/ag_ui_widget.js";
export { AgUiWidgets } from "./widget/ag_ui_widgets.js";
export { defineWidget } from "./widget/define_widget.js";
export { defineWidgets } from "./widget/define_widgets.js";
export type {
  ListedWidget,
  WidgetActedDetail,
  WidgetDeletedDetail,
  WidgetErrorDetail,
  WidgetExport,
  WidgetExporter,
  WidgetLoadedDetail,
  WidgetPinnedDetail,
  WidgetRefreshedDetail,
  WidgetSharedDetail,
  WidgetStrings,
  WidgetStringsInput,
  WidgetsLoadedDetail,
} from "./widget/types.js";
