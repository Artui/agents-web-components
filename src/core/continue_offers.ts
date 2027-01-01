import type { Message, ToolMessage } from "@ag-ui/core";
import { TOOL_OUTCOME } from "../constants.js";
import type { ContinueRecord } from "./conversation_store.js";
import type { RoundStop } from "./remote_conversation_store.js";
import { metadataOrTopLevel, toolCallIds } from "./utils.js";

/**
 * What one client's runs leave to go on from, kept for a reload as the chat offers Continue and
 * forgotten once a run starts after it, or one is stopped. A run at the round limit is told to the
 * server too, by the id the server gave it.
 */
export class ContinueOffers {
  readonly #messages: () => readonly Message[];
  readonly #save: (record: ContinueRecord | null) => void;
  /** The calls answered before the round the last request answered, or `null` before a request. */
  #before: ReadonlySet<string> | null = null;
  readonly #tell: (stop: RoundStop) => Promise<boolean>;
  /** The last run the server started, or `null` where its start was not heard. */
  #runId: string | null = null;
  /** The stop the server has not answered, while no run has started since. */
  #untold: RoundStop | null = null;

  /** `tell` sends the server a stop, and answers whether the server said what it makes of it. */
  constructor(
    messages: () => readonly Message[],
    save: (record: ContinueRecord | null) => void,
    tell: (stop: RoundStop) => Promise<boolean>,
  ) {
    this.#messages = messages;
    this.#save = save;
    this.#tell = tell;
  }

  /** A request is about to go out, with everything there is so far. */
  requested(): void {
    this.#before = answeredBefore(this.#own());
  }

  /**
   * A run has started at the server, so what was kept is gone on from, or behind. Not before: a
   * request refused, or a page loaded again before an answer, leaves the server as it was.
   */
  started(runId: string | null = null): void {
    this.#runId = runId;
    this.#untold = null;
    this.#save(null);
  }

  /** Nothing is offered any more. */
  dropped(): void {
    this.#save(null);
  }

  /**
   * A run ended so. What a failed one was sent is kept too, beside what it added: the server may
   * have stored none of it. `settled` are the calls the server answered itself.
   *
   * A failure is no reason the server takes. One before any run started leaves the limit as why
   * the thread stands still, so that is told again if it went unanswered.
   */
  left(ending: ContinueRecord["ending"], settled: ReadonlySet<string> = new Set()): void {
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
    if ("limit" in ending && this.#runId !== null) {
      const own = results.filter(({ toolCallId }) => !settled.has(toolCallId));
      this.#untold = { runId: this.#runId, limit: ending.limit, results: own.map(withError) };
    }
    const stop = this.#untold;
    if (stop !== null) {
      void this.#tell(stop).then((answered) => {
        if (answered && this.#untold === stop) {
          this.#untold = null;
        }
      });
    }
  }

  /** The conversation's own messages, without a sub-agent's. */
  #own(): readonly Message[] {
    return this.#messages().filter(({ subagentRunId }) => subagentRunId === undefined);
  }
}

function isResult(message: Message): message is ToolMessage {
  return message.role === "tool";
}

/** `result` as the server takes it: its metadata is dropped there, so an outcome but success is its `error`. */
function withError(result: ToolMessage): ToolMessage {
  const { id, role, toolCallId, content } = result;
  const outcome = metadataOrTopLevel(result, "outcome");
  const failed = typeof outcome === "string" && outcome !== TOOL_OUTCOME.SUCCESS;
  return { id, role, toolCallId, content, ...(failed ? { error: outcome } : {}) };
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
