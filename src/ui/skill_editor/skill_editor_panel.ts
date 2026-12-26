import { SkillEditorClient, type SkillEditorRequest } from "../../skills/skill_editor_client.js";
import { CONTROL_STYLES } from "../shell/control_styles.js";
import type { LazyStyles } from "../styles.js";
import { SkillEditor, type SkillEditorHost } from "./skill_editor.js";
import { SKILL_EDITOR_STYLES } from "./skill_editor_styles.js";
import { SKILL_ONLY_STYLES } from "./skill_only_styles.js";

/** The chat's skill editor panel: its view, the sheet slot it fills, and its client. */
export interface SkillEditorPanel {
  readonly view: SkillEditor;
  readonly styles: LazyStyles;
  readonly client: (url: string, request: SkillEditorRequest) => SkillEditorClient;
}

/**
 * The skill editor panel `<ag-ui-chat>` loads on first open: the one module
 * its chunk starts from, so the view, its client and its rules arrive together.
 */
export function skillEditorPanel(host: SkillEditorHost): SkillEditorPanel {
  return {
    view: new SkillEditor(host),
    styles: {
      controls: CONTROL_STYLES,
      skillEditor: SKILL_EDITOR_STYLES,
      skillOnly: SKILL_ONLY_STYLES,
    },
    client: (url, request) => new SkillEditorClient(url, request),
  };
}
