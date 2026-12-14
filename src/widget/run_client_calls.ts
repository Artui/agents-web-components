import type { ClientToolRegistry } from "../tools/client_tool_registry.js";
import { isDestructive } from "../tools/is_destructive.js";
import type { ClientCall } from "./types.js";

/** The longest a handler may take; its result is then missing, and the server answers for it. */
const CALL_TIMEOUT_MS = 10_000;

/**
 * Run the calls a refresh leaves to the browser, together, and return each
 * result under its call's id.
 *
 * Nobody is asked, so only a tool whose host said `refreshable: true`, and
 * whose schema is not destructive, is run. A call that is not run, throws,
 * takes too long or returns what JSON cannot carry has no entry.
 */
export async function runClientCalls(
  calls: readonly ClientCall[],
  tools: ClientToolRegistry,
): Promise<Record<string, unknown>> {
  const results = await Promise.all(calls.map((call) => resultOf(call, tools)));
  return Object.fromEntries(results.flat());
}

/** The call's one entry, or none. */
async function resultOf(
  { id, tool: name, args }: ClientCall,
  tools: ClientToolRegistry,
): Promise<[string, unknown][]> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const tool = tools.get(name);
    if (tool.refreshable !== true || isDestructive(tool.parameters)) {
      return [];
    }
    const late = new Promise<undefined>((resolve) => {
      timer = setTimeout(() => resolve(undefined), CALL_TIMEOUT_MS);
    });
    const text = JSON.stringify(await Promise.race([tool.handler(args, id), late]));
    return text === undefined ? [] : [[id, JSON.parse(text)]];
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}
