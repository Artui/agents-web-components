import type { NamedAgent } from "../../named_agents/types.js";

/** What a person did to a named agent that the server kept. */
export type NamedAgentsChange = "created" | "edited" | "enabled" | "disabled" | "limited";

/** `detail` shape of the {@link NAMED_AGENTS_CHANGE_EVENT} CustomEvent. */
export interface NamedAgentsChangeDetail {
  /** The agent that was written. */
  readonly id: string;
  /** What was done to it. Later versions may add one, so ignore a word you do not know. */
  readonly change: NamedAgentsChange;
  /** The agent as the server answered it, with the server's own keys. */
  readonly agent: NamedAgent;
}
