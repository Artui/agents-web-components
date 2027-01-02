/** An agent as a conversation draws it. */
export interface DrawnAgent {
  /** What tells it from every other, `null` where only its configuration is known. */
  readonly handle: string | null;
  /** The name a person reads for it, `null` where it has none beyond its handle. */
  readonly name: string | null;
}

/**
 * What to call `agent` among `everyone` the conversation draws: its name, else its handle,
 * else `configuration()`. Where another handle reads the same, a name takes its own handle
 * beside it; a bare handle stands as it is.
 */
export function agentLabel(
  agent: DrawnAgent,
  everyone: readonly DrawnAgent[],
  configuration: () => string,
): string {
  const { handle, name } = agent;
  const label = name ?? handle ?? configuration();
  if (name === null || handle === null) {
    return label;
  }
  const shared = everyone.some(
    (other) =>
      other.handle !== null && other.handle !== handle && (other.name ?? other.handle) === label,
  );
  return shared ? `${name} (${handle})` : label;
}
