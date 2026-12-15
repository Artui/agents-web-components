/** What of a widget a conversation is about: the surface as it is built, the data on it, or both. */
export type WidgetInclude = "widget" | "data" | "both";

/**
 * The saved widget a conversation is about. It names the widget and never
 * holds its data: an agent reads that on the server, as the person asking.
 */
export interface WidgetReference {
  readonly id: string;
  readonly title: string;
  readonly include: WidgetInclude;
}
