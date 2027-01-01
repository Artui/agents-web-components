import type {
  AgentChangeDetail,
  AgentsChangeDetail,
  AgentsErrorDetail,
  InboxChangeDetail,
  InboxTransport,
} from "../agents/types.js";
import type {
  AGENT_CHANGE_EVENT,
  AGENTS_CHANGE_EVENT,
  AGENTS_ERROR_EVENT,
  INBOX_ANSWER_EVENT,
  INBOX_CHANGE_EVENT,
  INBOX_SELECT_EVENT,
  THREADS_SELECT_EVENT,
} from "../constants.js";
import type { InboxAnswerDetail, InboxSelectDetail, InboxVariant } from "../inbox/types.js";
import type { ThreadsSelectDetail, ThreadsVariant } from "../threads/types.js";
import type { Flag, Present } from "./attribute_values.js";

/** The attributes of `<ag-ui-agents>`, but for `credentials`, which a ref sets. */
export interface AgentsAttributes {
  agent: string;
  "data-agents-url": string;
  "data-inbox-transport": InboxTransport;
  "data-inbox-url": string;
  "data-retry-unauthorized": Flag;
}

export interface AgentsEvents {
  [AGENT_CHANGE_EVENT]: AgentChangeDetail;
  [AGENTS_CHANGE_EVENT]: AgentsChangeDetail;
  [AGENTS_ERROR_EVENT]: AgentsErrorDetail;
  [INBOX_CHANGE_EVENT]: InboxChangeDetail;
}

export interface ThreadsAttributes {
  agents: string;
  "data-rename": Present;
  "data-row-detail": Present;
  for: string;
  variant: ThreadsVariant;
}

export interface ThreadsEvents {
  [THREADS_SELECT_EVENT]: ThreadsSelectDetail;
}

export interface InboxAttributes {
  agents: string;
  "data-row-detail": Present;
  variant: InboxVariant;
}

export interface InboxEvents {
  [INBOX_ANSWER_EVENT]: InboxAnswerDetail;
  [INBOX_SELECT_EVENT]: InboxSelectDetail;
}
