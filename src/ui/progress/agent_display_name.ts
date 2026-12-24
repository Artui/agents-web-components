/**
 * A host's name for an agent.
 *
 * Takes the agent id a server sent, which names the configuration the agent runs on,
 * and returns the name a person knows it by. It is set as text, never as markup.
 */
export type AgentNameFormatter = (agentId: string) => string;

/**
 * The name to show for `agentId`: the host's, or the id where the host sets no hook.
 *
 * A hook that throws, or gives a blank or anything but a string, costs only the name:
 * the id stands, so that a link never reads as opening nothing.
 */
export function agentDisplayName(agentId: string, format: AgentNameFormatter | null): string {
  if (format === null) {
    return agentId;
  }
  try {
    const name: unknown = format(agentId);
    return typeof name === "string" && name.trim() !== "" ? name : agentId;
  } catch (error) {
    console.warn("ag-ui-chat: formatAgentName threw", error);
    return agentId;
  }
}
