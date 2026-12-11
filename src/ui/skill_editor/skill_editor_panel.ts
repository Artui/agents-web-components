import { SkillEditorClient, type SkillEditorRequest } from "../../skills/skill_editor_client.js";
import { SkillEditor, type SkillEditorHost } from "./skill_editor.js";
import { SKILL_EDITOR_STYLES } from "./skill_editor_styles.js";

/** The chat's skill editor panel: its view, the rules it draws with, and its client. */
export interface SkillEditorPanel {
  readonly view: SkillEditor;
  readonly styles: string;
  readonly client: (url: string, request: SkillEditorRequest) => SkillEditorClient;
}

/**
 * The skill editor panel `<ag-ui-chat>` loads on first open: the one module
 * its chunk starts from, so the view, its client and its rules arrive together.
 */
export function skillEditorPanel(host: SkillEditorHost): SkillEditorPanel {
  return {
    view: new SkillEditor(host),
    styles: SKILL_EDITOR_STYLES,
    client: (url, request) => new SkillEditorClient(url, request),
  };
}
