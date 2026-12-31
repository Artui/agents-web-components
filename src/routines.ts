// The ./routines entry: the caller's routines, placed away from the chat.

export {
  OPEN_EDITOR_EVENT,
  ROUTINES_CHANGE_EVENT,
  ROUTINES_OPEN_THREAD_EVENT,
  ROUTINES_TAG,
} from "./constants.js";
export type { OpenEditorDetail } from "./core/events/open_editor_detail.js";
export type { RoutinesChange, RoutinesChangeDetail } from "./core/events/routines_change_detail.js";
export { AgUiRoutines } from "./routines/ag_ui_routines.js";
export { defineRoutines } from "./routines/define_routines.js";
export type {
  AgUiRoutinesStrings,
  AgUiRoutinesStringsInput,
  RoutinesChat,
} from "./routines/types.js";
export type {
  EditorChat,
  EditorOpenThreadDetail,
  EditorProvider,
} from "./ui/standalone/editor_element.js";
