import { CONTROL_STYLES } from "../ui/shell/control_styles.js";
import { SKILL_EDITOR_STYLES } from "../ui/skill_editor/skill_editor_styles.js";
import type { LazyStyles } from "../ui/styles.js";
import { CONNECTORS_STYLES } from "./connectors_styles.js";
import { ConnectorsView } from "./connectors_view.js";
import type { ConnectorsViewHost } from "./types.js";

/** The chat's connectors panel: its view and the sheet slots it fills. */
export interface ConnectorsPanel {
  readonly view: ConnectorsView;
  readonly styles: LazyStyles;
}

/**
 * The connectors panel `<ag-ui-chat>` loads on first open or on a first
 * Always allow: the one module its chunk starts from.
 */
export function connectorsPanel(host: ConnectorsViewHost): ConnectorsPanel {
  return {
    view: new ConnectorsView(host),
    // Its rows, fields and switches are the skill editor's, so its rules come too.
    styles: {
      controls: CONTROL_STYLES,
      skillEditor: SKILL_EDITOR_STYLES,
      connectors: CONNECTORS_STYLES,
    },
  };
}
