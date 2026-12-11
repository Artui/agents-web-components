import { CONNECTORS_STYLES } from "./connectors_styles.js";
import { ConnectorsView } from "./connectors_view.js";
import type { ConnectorsViewHost } from "./types.js";

/** The chat's connectors panel: its view and the rules it draws with. */
export interface ConnectorsPanel {
  readonly view: ConnectorsView;
  readonly styles: string;
}

/**
 * The connectors panel `<ag-ui-chat>` loads on first open or on a first
 * Always allow: the one module its chunk starts from.
 */
export function connectorsPanel(host: ConnectorsViewHost): ConnectorsPanel {
  return { view: new ConnectorsView(host), styles: CONNECTORS_STYLES };
}
