import type { NamedAgent } from "../../named_agents/types.js";

/** `detail` shape of the {@link NAMED_AGENT_ASK_EVENT} CustomEvent. */
export interface NamedAgentAskDetail {
  /** The agent the person wants to ask, with the server's own keys. */
  readonly agent: NamedAgent;
}
