import type { ClientToolRegistry } from "../tools/client_tool_registry.js";
import { isDestructive } from "../tools/is_destructive.js";
import type { ClientCall } from "./types.js";

/** The longest a handler may take; its result is then missing, and the server answers for it. */
const CALL_TIMEOUT_SECONDS = 10;

/** What a handler that is still running by then stands as, which no result can be. */
const LATE = Symbol("late");

/**
 * Run the calls a refresh leaves to the browser, together, and return each
 * result under its call's id.
 *
 * Nobody is asked, so only a tool whose host said `refreshable: true`, and
 * whose schema is not destructive, is run. A call that is not run, throws,
 * takes too long or returns what JSON cannot carry has no entry, and the
 * console is told why: once for each tool and reason, which `told` keeps for
 * the element. Neither the arguments nor the result is ever printed.
 */
export async function runClientCalls(
  calls: readonly ClientCall[],
  tools: ClientToolRegistry,
  told: Set<string>,
): Promise<Record<string, unknown>> {
  const results = await Promise.all(
    calls.map((call) =>
      resultOf(call, tools, (reason, ...error) => {
        const line = `ag-ui-widget: the browser tool "${call.tool}" gave no data: ${reason}`;
        if (!told.has(line)) {
          told.add(line);
          console.warn(line, ...error);
        }
      }),
    ),
  );
  return Object.fromEntries(results.flat());
}

/** The call's one entry, or none once `tell` was given the reason. */
async function resultOf(
  { id, tool: name, args }: ClientCall,
  tools: ClientToolRegistry,
  tell: (reason: string, ...error: unknown[]) => void,
): Promise<[string, unknown][]> {
  if (!tools.has(name)) {
    tell("it is not registered on this widget, or on the list that holds it");
    return [];
  }
  const tool = tools.get(name);
  if (isDestructive(tool.parameters)) {
    tell("its parameters carry x-destructive, so a refresh never runs it");
    return [];
  }
  if (tool.refreshable !== true) {
    tell("it does not say refreshable: true");
    return [];
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  let result: unknown;
  try {
    const late = new Promise((resolve) => {
      timer = setTimeout(() => resolve(LATE), CALL_TIMEOUT_SECONDS * 1000);
    });
    result = await Promise.race([tool.handler(args, id), late]);
  } catch (error) {
    tell("its handler threw", error);
    return [];
  } finally {
    clearTimeout(timer);
  }
  if (result === LATE) {
    tell(`its handler took over ${CALL_TIMEOUT_SECONDS} seconds`);
    return [];
  }
  const text = asJson(result);
  if (text === undefined) {
    tell("its result cannot be sent as JSON");
    return [];
  }
  return [[id, JSON.parse(text)]];
}

/** `value` as JSON, or none. The error is dropped: it can name what is in the value. */
function asJson(value: unknown): string | undefined {
  try {
    return JSON.stringify(value);
  } catch {
    return undefined;
  }
}
