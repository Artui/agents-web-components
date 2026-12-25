import type { Message } from "@ag-ui/core";
import { MESSAGE_ROLE, TOOL_OUTCOME } from "../constants.js";
import { skillNameFrom } from "../skills/skill_name_from.js";
import type { ToldCalls } from "./told_calls.js";
import { metadataOrTopLevel } from "./utils.js";

/** A call that ran, as a thread's messages hold it. */
interface RanCall {
  readonly id: string;
  readonly name: string;
}

/**
 * Which calls of the thread on screen no event has listed yet, told by id from its messages.
 *
 * A call counts once it has run: once the thread holds its answer, unless that says it was
 * declined or never finished. So one a stopped run listed while still open is listed again
 * when it turns out to have run. A capability load is left out, as it is of a run's end.
 */
export class MissedCalls {
  readonly #told: ToldCalls;
  /** The calls that ran before the thread was opened, in a run already over; `null` until known. */
  #before: Set<string> | null = null;
  /** The calls a run streamed to this chat, so after the thread was opened. */
  readonly #streamed = new Set<string>();

  constructor(told: ToldCalls) {
    this.#told = told;
  }

  /**
   * The thread was opened holding `messages`, which only the first call for it says. The
   * last turn's calls still count when its run `goesOn`, going or waiting. An empty list says
   * nothing: it may not have loaded.
   */
  opened(messages: readonly Message[], goesOn: boolean): void {
    if (this.#before === null && messages.length > 0) {
      this.knew(goesOn ? withoutLastTurn(messages) : messages);
    }
  }

  /**
   * The calls of `messages` ran before the thread was opened, so no event is owed for them.
   * Not one a run streamed here, as on a thread that was empty when it was opened.
   */
  knew(messages: readonly Message[]): void {
    this.#before ??= new Set();
    for (const { id } of ranIn(messages)) {
      if (!this.#streamed.has(id)) {
        this.#before.add(id);
      }
    }
  }

  /** A run streamed the call to this chat. */
  streams(callId: string): void {
    this.#streamed.add(callId);
  }

  /** An event listed `listed`: those that `messages` say have run are not listed again. */
  tell(threadId: string, messages: readonly Message[], listed: ReadonlySet<string>): void {
    const ran = ranIn(messages).map(({ id }) => id);
    this.#told.add(
      threadId,
      ran.filter((id) => listed.has(id)),
    );
  }

  /** The calls of `messages` no event has listed, which the caller's event now does. */
  take(threadId: string, messages: readonly Message[]): readonly RanCall[] {
    const missed = ranIn(messages).filter(
      ({ id }) => this.#before?.has(id) !== true && !this.#told.has(threadId, id),
    );
    this.#told.add(
      threadId,
      missed.map(({ id }) => id),
    );
    return missed;
  }

  /** Which of `callIds` have not run, as `messages` tell. */
  static open(messages: readonly Message[], callIds: readonly string[]): readonly string[] {
    const ran = new Set(ranIn(messages).map(({ id }) => id));
    return callIds.filter((id) => !ran.has(id));
  }

  /** The ids of the calls `messages` made, run or not. */
  static idsIn(messages: readonly Message[]): readonly string[] {
    return messages.flatMap(callsOf).map(({ id }) => id);
  }

  /** Whether the last turn of `messages` made one of `callIds`. */
  static lastTurnMade(messages: readonly Message[], callIds: readonly string[]): boolean {
    const turn = messages.slice(withoutLastTurn(messages).length);
    return turn.flatMap(callsOf).some(({ id }) => callIds.includes(id));
  }
}

function withoutLastTurn(messages: readonly Message[]): readonly Message[] {
  return messages.slice(0, messages.map(({ role }) => role).lastIndexOf(MESSAGE_ROLE.USER) + 1);
}

function ranIn(messages: readonly Message[]): readonly RanCall[] {
  const ran = new Set<string>();
  for (const message of messages) {
    if (message.role === "tool" && !notRun(message)) {
      ran.add(message.toolCallId);
    }
  }
  return messages.flatMap(callsOf).filter(({ id }) => ran.has(id));
}

/** Whether a tool message says its call was declined or not finished. */
function notRun(message: Message): boolean {
  const outcome = metadataOrTopLevel(message, "outcome");
  return outcome === TOOL_OUTCOME.DENIED || outcome === TOOL_OUTCOME.INTERRUPTED;
}

/** The calls a message made. A host's store holds any JSON, so nothing of a call is taken as given. */
function callsOf(message: Message): readonly RanCall[] {
  const { toolCalls } = message as { toolCalls?: unknown };
  if (!Array.isArray(toolCalls)) {
    return [];
  }
  return toolCalls.flatMap((call: StoredCall | null) => {
    const id = call?.id;
    const name = call?.function?.name;
    if (typeof id !== "string" || typeof name !== "string") {
      return [];
    }
    const args = argsOf(call?.function?.arguments);
    return skillNameFrom({ id, name, args }) === null ? [{ id, name }] : [];
  });
}

interface StoredCall {
  readonly id?: unknown;
  readonly function?: { readonly name?: unknown; readonly arguments?: unknown };
}

function argsOf(raw: unknown): Record<string, unknown> {
  try {
    return JSON.parse(String(raw)) as Record<string, unknown>;
  } catch {
    return {};
  }
}
