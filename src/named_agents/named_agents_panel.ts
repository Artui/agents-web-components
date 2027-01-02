import { CONTROL_STYLES } from "../ui/shell/control_styles.js";
import { SKILL_EDITOR_STYLES } from "../ui/skill_editor/skill_editor_styles.js";
import type { LazyStyles } from "../ui/styles.js";
import { NAMED_AGENTS_STYLES } from "./named_agents_styles.js";
import { NamedAgentsView } from "./named_agents_view.js";
import type { NamedAgentsViewHost } from "./types.js";

/** The chat's named agents panel: its view and the sheet slots it fills. */
export interface NamedAgentsPanel {
  readonly view: NamedAgentsView;
  readonly styles: LazyStyles;
}

/** The named agents panel `<ag-ui-chat>` loads on first open: the one module its chunk starts from. */
export function namedAgentsPanel(host: NamedAgentsViewHost): NamedAgentsPanel {
  return {
    view: new NamedAgentsView(host),
    styles: {
      controls: CONTROL_STYLES,
      skillEditor: SKILL_EDITOR_STYLES,
      namedAgents: NAMED_AGENTS_STYLES,
    },
  };
}
