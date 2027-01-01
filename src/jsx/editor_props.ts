import type {
  ROUTINES_CHANGE_EVENT,
  ROUTINES_OPEN_THREAD_EVENT,
  SKILL_COPY_EVENT,
  SKILL_DRAFT_EVENT,
  SKILLS_CHANGE_EVENT,
  SKILLS_LOADED_EVENT,
} from "../constants.js";
import type { RoutinesChangeDetail } from "../core/events/routines_change_detail.js";
import type { SkillCopyDetail } from "../core/events/skill_copy_detail.js";
import type { SkillsChangeDetail } from "../core/events/skills_change_detail.js";
import type { SkillsLoadedDetail } from "../core/events/skills_loaded_detail.js";
import type { EditorOpenThreadDetail } from "../ui/standalone/editor_element.js";
import type { Numeric } from "./attribute_values.js";

/** The attributes every editor element reads. */
interface EditorAttributes {
  agents: string;
  credentials: RequestCredentials;
  "data-csrf-cookie": string;
  "data-csrf-header": string;
  "data-csrf-token": string;
  for: string;
}

export interface ConnectorsAttributes extends EditorAttributes {
  "data-connector-presets": string;
  "data-connectors-url": string;
}

export interface RoutinesAttributes extends EditorAttributes {
  "data-routine-minute-step": Numeric;
  "data-routines-url": string;
}

export interface RoutinesEvents {
  [ROUTINES_CHANGE_EVENT]: RoutinesChangeDetail;
  [ROUTINES_OPEN_THREAD_EVENT]: EditorOpenThreadDetail;
}

export interface SkillsAttributes extends EditorAttributes {
  "data-skill-editor-url": string;
}

export interface SkillsEvents {
  [SKILL_COPY_EVENT]: SkillCopyDetail;
  [SKILL_DRAFT_EVENT]: null;
  [SKILLS_CHANGE_EVENT]: SkillsChangeDetail;
  [SKILLS_LOADED_EVENT]: SkillsLoadedDetail;
}
