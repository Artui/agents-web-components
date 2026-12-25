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
  /** The calls the person was last asked to approve, until the end of their run is reported. */
  #asked: readonly string[] = [];
  /** Those of them that had not run when a run cut off was reported as ended. */
  #leftOpen: readonly string[] = [];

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

  /** The person is asked to approve `callIds`. */
  asks(callIds: readonly string[]): void {
    this.#leftOpen = [];
    this.#asked = callIds;
  }

  /** The end of the run that made the last of `messages` is reported, `cut` off here or not. */
  ended(messages: readonly Message[], cut: boolean): void {
    const ran = new Set(ranIn(messages).map(({ id }) => id));
    this.#leftOpen = cut ? this.#asked.filter((id) => !ran.has(id)) : [];
    this.#asked = [];
  }

  /** Whether a run was reported as ended with its approval open, so that it may yet go on. */
  get leftOpen(): boolean {
    return this.#leftOpen.length > 0;
  }

  /** Whether the last turn of `messages` is of that run, now over; asked once, as it forgets it. */
  endReported(messages: readonly Message[]): boolean {
    const turn = messages.slice(withoutLastTurn(messages).length);
    const reported = turn.flatMap(callsOf).some(({ id }) => this.#leftOpen.includes(id));
    this.#leftOpen = [];
    return reported;
  }

  /** The ids of the calls `messages` made, run or not. */
  static idsIn(messages: readonly Message[]): readonly string[] {
    return messages.flatMap(callsOf).map(({ id }) => id);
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
    // Not checked: a call with no id has no answer that names it.
    const id = call?.id as string;
    const name = call?.function?.name;
    if (typeof name !== "string") {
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
