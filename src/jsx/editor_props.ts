import type {
  NAMED_AGENT_ASK_EVENT,
  NAMED_AGENTS_CHANGE_EVENT,
  NAMED_AGENTS_LIST_EVENT,
  ROUTINES_CHANGE_EVENT,
  ROUTINES_OPEN_THREAD_EVENT,
  SKILL_COPY_EVENT,
  SKILL_DRAFT_EVENT,
  SKILLS_CHANGE_EVENT,
} from "../constants.js";
import type { NamedAgentAskDetail } from "../core/events/named_agent_ask_detail.js";
import type { NamedAgentsChangeDetail } from "../core/events/named_agents_change_detail.js";
import type { NamedAgentsListDetail } from "../core/events/named_agents_list_detail.js";
import type { RoutinesChangeDetail } from "../core/events/routines_change_detail.js";
import type { SkillCopyDetail } from "../core/events/skill_copy_detail.js";
import type { SkillsChangeDetail } from "../core/events/skills_change_detail.js";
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

export interface NamedAgentsAttributes extends EditorAttributes {
  "data-named-agents-url": string;
  "data-routines-url": string;
}

export interface NamedAgentsEvents {
  [NAMED_AGENT_ASK_EVENT]: NamedAgentAskDetail;
  [NAMED_AGENTS_CHANGE_EVENT]: NamedAgentsChangeDetail;
  [NAMED_AGENTS_LIST_EVENT]: NamedAgentsListDetail;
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
}
