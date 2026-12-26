import { CONTROL_STYLES } from "../shell/control_styles.js";
import { SKILL_EDITOR_STYLES } from "../skill_editor/skill_editor_styles.js";
import type { LazyStyles } from "../styles.js";
import { RoutinesClient, type RoutinesRequest } from "./routines_client.js";
import { ROUTINES_STYLES } from "./routines_styles.js";
import { RoutinesView, type RoutinesViewHost } from "./routines_view.js";

/** The chat's routines panel: its view, the sheet slots it fills, and its client. */
export interface RoutinesPanel {
  readonly view: RoutinesView;
  readonly styles: LazyStyles;
  readonly client: (url: string, request: RoutinesRequest) => RoutinesClient;
}

/**
 * The routines panel `<ag-ui-chat>` loads on first open: the one module its
 * chunk starts from, so the view, its client and its rules arrive together.
 */
export function routinesPanel(host: RoutinesViewHost): RoutinesPanel {
  return {
    view: new RoutinesView(host),
    // Its rows, fields and buttons are the skill editor's, so its rules come too.
    styles: {
      controls: CONTROL_STYLES,
      skillEditor: SKILL_EDITOR_STYLES,
      routines: ROUTINES_STYLES,
    },
    client: (url, request) => new RoutinesClient(url, request),
  };
}
