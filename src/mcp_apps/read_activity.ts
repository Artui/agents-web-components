import type { McpAppActivity, McpAppConnector } from "./types.js";

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The stamp's connector, or `null` when it is not `{id, name, host}` strings. */
function readConnector(value: unknown): McpAppConnector | null {
  if (!isRecord(value)) {
    return null;
  }
  const { id, name, host, editable } = value;
  if (typeof id !== "string" || typeof name !== "string" || typeof host !== "string") {
    return null;
  }
  return { id, name, host, editable: editable === true };
}

/**
 * The activity content as {@link McpAppActivity}, or `null` when it is not one.
 * A stamped connector view keeps its connector and `connectDomains` (strings
 * only); a stamp missing either is no stamp.
 */
export function readActivity(content: unknown): McpAppActivity | null {
  if (!isRecord(content) || typeof content["resourceUri"] !== "string") {
    return null;
  }
  const { resourceUri, toolInput, result, serverId, serverHash, connectDomains } = content;
  if (!isRecord(toolInput) || !isRecord(result)) {
    return null;
  }
  const connector = readConnector(content["connector"]);
  const stamp =
    connector !== null && Array.isArray(connectDomains)
      ? {
          connector,
          connectDomains: connectDomains.filter(
            (domain): domain is string => typeof domain === "string",
          ),
        }
      : {};
  return {
    resourceUri,
    toolInput,
    result,
    ...(typeof serverId === "string" && serverId !== "" ? { serverId } : {}),
    ...(typeof serverHash === "string" ? { serverHash } : {}),
    ...stamp,
  };
}
