// The ./named-agents entry: the agents people know by name, placed away from the chat.

export {
  NAMED_AGENT_ASK_EVENT,
  NAMED_AGENTS_CHANGE_EVENT,
  NAMED_AGENTS_LIST_EVENT,
  NAMED_AGENTS_TAG,
  OPEN_EDITOR_EVENT,
} from "./constants.js";
export type { NamedAgentAskDetail } from "./core/events/named_agent_ask_detail.js";
export type {
  NamedAgentsChange,
  NamedAgentsChangeDetail,
} from "./core/events/named_agents_change_detail.js";
export type { NamedAgentsListDetail } from "./core/events/named_agents_list_detail.js";
export type { OpenEditorDetail } from "./core/events/open_editor_detail.js";
export { AgUiNamedAgents } from "./named_agents/ag_ui_named_agents.js";
export { defineNamedAgents } from "./named_agents/define_named_agents.js";
export type {
  AgUiNamedAgentsStrings,
  AgUiNamedAgentsStringsInput,
  NamedAgent,
  NamedAgentLimits,
  NamedAgentsChat,
  NamedAgentsStrings,
} from "./named_agents/types.js";
export type { EditorChat, EditorProvider } from "./ui/standalone/editor_element.js";
