import type { Message } from "@ag-ui/core";

/**
 * What differs between the clients one conversation builds -- its own, a forked
 * thread's first, and one per resumed run. Everything else about a client comes from the
 * element's single construction, so an option added for one reaches the other.
 */
export interface ClientSeed {
  /** Where the client's first run is sent, and every run without {@link earlier}. */
  readonly endpoint: string;
  /** The history the agent starts from, and sends with its first run. */
  readonly initialMessages: readonly Message[];
  /**
   * The conversation this client's own history continues, which every save
   * writes ahead of it.
   *
   * Empty for the conversation's own client, whose history is the whole
   * conversation. A resumed run's history is only the turn it adds and its
   * answer -- the endpoint supplies the rest from its snapshot -- and a store
   * keeps one list per thread, so a save of that history alone would replace
   * the conversation with its last exchange, and not saving it lost the
   * exchange on the next reload.
   */
  readonly follows: readonly Message[];
  /** Handed the whole conversation each time the client saves it, as written. */
  readonly onSaved?: (conversation: readonly Message[]) => void;
  /**
   * The turns that come before `own`, this client's own messages, for a client
   * whose `endpoint` supplies them from a snapshot.
   *
   * That endpoint answers one request. The next one, a frontend tool's result or
   * an approval's answer included, goes to the conversation's ordinary endpoint
   * with these ahead of it. `started` is whether the first run began; `null`
   * keeps the client on `endpoint`, for a run the server never took.
   */
  readonly earlier?: (
    own: readonly Message[],
    started: boolean,
  ) => Promise<readonly Message[] | null>;
  /**
   * Whether `endpoint` was already asked for this conversation by an earlier page, so the
   * client's first request is a repeat: a `409` to it means the server holds the conversation
   * and could not read it, as it does for a later one.
   */
  readonly restored?: boolean;
}
