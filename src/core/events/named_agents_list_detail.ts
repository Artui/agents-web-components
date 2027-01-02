import type { NamedAgent } from "../../named_agents/types.js";

/** `detail` shape of the {@link NAMED_AGENTS_LIST_EVENT} CustomEvent. */
export interface NamedAgentsListDetail {
  /** Every named agent the caller may see, in the server's order, each with the server's own keys. */
  readonly agents: readonly NamedAgent[];
}
