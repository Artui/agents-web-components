import type { AbstractAgent } from "@ag-ui/client";
import type { Message } from "@ag-ui/core";
import { MESSAGE_ROLE } from "../../constants.js";

const isTurn = (message: Message): boolean => message.role === MESSAGE_ROLE.USER;

/**
 * Make `agent`, whose `endpoint` is a run's fork, post the user's turns alone.
 *
 * The fork's endpoint takes a thread the server does not hold, so any answer in
 * a repeated request is one it never stored. A server seeding the run would take
 * it for the end of what was asked before (django-ag-ui keeps only what follows
 * the last one), and a page tool's result alone would answer a call nobody made.
 * So the call goes with its result, and an approval's answer with both.
 *
 * They leave the history too, once the run has started: a refused request may
 * mean the server does hold the thread, its answers included.
 *
 * With no `endpoint` to ask, the run fails with `unreachable` and nothing is
 * sent: the ordinary endpoint would store the thread without its earlier turns.
 */
export function postToFork(agent: AbstractAgent, endpoint: string, unreachable: string): void {
  let posted = "";
  agent.use((input, next) => {
    if (endpoint === "") {
      throw new Error(unreachable);
    }
    posted = input.runId;
    const { resume: _, ...rest } = input;
    return next.run({ ...rest, messages: input.messages.filter(isTurn) });
  });
  agent.subscribe({
    // Not of a run joined rather than posted, whose replay says what is stored.
    onRunStartedEvent: ({ input, messages }) =>
      input.runId === posted ? { messages: messages.filter(isTurn) } : undefined,
  });
}
