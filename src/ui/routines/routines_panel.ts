import { RoutinesClient, type RoutinesRequest } from "./routines_client.js";
import { ROUTINES_STYLES } from "./routines_styles.js";
import { RoutinesView, type RoutinesViewHost } from "./routines_view.js";

/** The chat's routines panel: its view, the rules it draws with, and its client. */
export interface RoutinesPanel {
  readonly view: RoutinesView;
  readonly styles: string;
  readonly client: (url: string, request: RoutinesRequest) => RoutinesClient;
}

/**
 * The routines panel `<ag-ui-chat>` loads on first open: the one module its
 * chunk starts from, so the view, its client and its rules arrive together.
 */
export function routinesPanel(host: RoutinesViewHost): RoutinesPanel {
  return {
    view: new RoutinesView(host),
    styles: ROUTINES_STYLES,
    client: (url, request) => new RoutinesClient(url, request),
  };
}
