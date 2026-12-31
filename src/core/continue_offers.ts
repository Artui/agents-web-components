import type { Message, ToolMessage } from "@ag-ui/core";
import type { ContinueRecord } from "./conversation_store.js";
import { toolCallIds } from "./utils.js";

/**
 * What one client's runs leave to go on from, kept for a reload as the chat offers Continue and
 * forgotten once a run starts after it, or one is stopped.
 */
export class ContinueOffers {
  readonly #messages: () => readonly Message[];
  readonly #save: (record: ContinueRecord | null) => void;
  /** The calls answered before the round the last request answered, or `null` before a request. */
  #before: ReadonlySet<string> | null = null;

  constructor(messages: () => readonly Message[], save: (record: ContinueRecord | null) => void) {
    this.#messages = messages;
    this.#save = save;
  }

  /** A request is about to go out, with everything there is so far. */
  requested(): void {
    this.#before = answeredBefore(this.#own());
  }

  /**
   * A run has started at the server, so what was kept is gone on from, or behind. Not before: a
   * request refused, or a page loaded again before an answer, leaves the server as it was.
   */
  started(): void {
    this.#save(null);
  }

  /** Nothing is offered any more. */
  dropped(): void {
    this.#save(null);
  }

  /**
   * A run ended so. What a failed one was sent is kept too, beside what it added: the server may
   * have stored none of it.
   */
  left(ending: ContinueRecord["ending"]): void {
    const held = this.#own();
    const before = "error" in ending ? this.#before : null;
    const old = before ?? answeredBefore(held);
    const results = held.filter(isResult).filter(({ toolCallId }) => !old.has(toolCallId));
    const answered = new Set(results.map(({ toolCallId }) => toolCallId));
    const from = held.findIndex(
      (message) =>
        message.role === "assistant" &&
        toolCallIds(message.toolCalls).some((id) => answered.has(id)),
    );
    const turn = held.slice(from).filter((message) => !isResult(message));
    this.#save({ ending, turn: turn.map(({ id }) => id), results });
  }

  /** The conversation's own messages, without a sub-agent's. */
  #own(): readonly Message[] {
    return this.#messages().filter(({ subagentRunId }) => subagentRunId === undefined);
  }
}

function isResult(message: Message): message is ToolMessage {
  return message.role === "tool";
}

/** The calls answered before the last round's, whose results the client puts together. */
function answeredBefore(messages: readonly Message[]): ReadonlySet<string> {
  const before = new Set<string>();
  let round: string[] = [];
  let together = false;
  for (const message of messages) {
    if (isResult(message)) {
      if (!together) {
        for (const id of round) {
          before.add(id);
        }
        round = [];
      }
      round.push(message.toolCallId);
    }
    together = isResult(message);
  }
  return before;
}
