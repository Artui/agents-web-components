import { LazyFeature } from "../../core/lazy_feature.js";
import type { LazyStyles } from "../styles.js";
import type { SubAgentFeed } from "./subagent_feed.js";
import type { SubAgentProgress, SubAgentProgressHost } from "./subagent_progress.js";
import type { ToolCallCard } from "./tool_call_card.js";

/** What the deferred progress needs beyond the tracker's own host: where its rules go. */
export interface DeferredSubAgentsHost extends SubAgentProgressHost {
  /** Splice the loaded tracker's rules into the built-in sheet. */
  readonly loaded: (styles: LazyStyles) => void;
}

/**
 * A delegated sub-agent's progress, loaded on the first event that reports
 * one. The stream does not wait, so each call made before the chunk lands is
 * held, in order, with the card it names as it stood then (a run that ends
 * first forgets its live cards), and replayed into the tracker when it does:
 * no event is lost, and the panels come out as an eager tracker would have
 * drawn them. A load that fails warns and keeps the held calls; the next event
 * tries again.
 *
 * Owned one-to-one by an `<ag-ui-chat>`, and holding no state outside the
 * instance.
 */
export class DeferredSubAgents {
  readonly #host: DeferredSubAgentsHost;
  readonly #feed: LazyFeature<SubAgentFeed>;
  /** The tracker, once loaded and every held call replayed into it. */
  #ready: SubAgentProgress | null = null;
  /** The calls made while the chunk loads, in arrival order. */
  #held: ((progress: SubAgentProgress) => void)[] = [];
  #loading = false;
  /** The card each held call names, by delegation, as it stood when the call was made. */
  readonly #cards = new Map<string, ToolCallCard>();

  constructor(host: DeferredSubAgentsHost) {
    this.#host = host;
    const tracker: SubAgentProgressHost = {
      ...host,
      card: (callId) => this.#cards.get(callId) ?? host.card(callId),
    };
    this.#feed = new LazyFeature(async () =>
      (await import("./subagent_feed.js")).subAgentFeed(tracker),
    );
  }

  /** See {@link SubAgentProgress.report}. */
  report(value: unknown): void {
    const delegationId = (value as { delegationId?: unknown } | null)?.delegationId;
    this.#remember(typeof delegationId === "string" ? delegationId : null);
    this.#call((progress) => progress.report(value));
  }

  /** See {@link SubAgentProgress.start}. */
  start(subagentRunId: string, agent: string, parentToolCallId: string | null): void {
    this.#remember(parentToolCallId);
    this.#call((progress) => progress.start(subagentRunId, agent, parentToolCallId));
  }

  /** See {@link SubAgentProgress.finish}. */
  finish(subagentRunId: string): void {
    this.#call((progress) => progress.finish(subagentRunId));
  }

  /** See {@link SubAgentProgress.fail}. */
  fail(subagentRunId: string, message: string, code: string | null = null): void {
    this.#call((progress) => progress.fail(subagentRunId, message, code));
  }

  /** See {@link SubAgentProgress.clear}; held in order like the rest while the chunk loads. */
  clear(): void {
    if (this.#ready !== null) {
      this.#ready.clear();
    } else if (this.#held.length > 0) {
      this.#held.push((progress) => progress.clear());
    }
  }

  /** Keep the card a call about to be held names, while the tracker is not here to look it up. */
  #remember(callId: string | null): void {
    const card = this.#ready === null && callId !== null ? this.#host.card(callId) : undefined;
    if (card !== undefined) {
      this.#cards.set(callId as string, card);
    }
  }

  #call(apply: (progress: SubAgentProgress) => void): void {
    if (this.#ready !== null) {
      apply(this.#ready);
      return;
    }
    this.#held.push(apply);
    if (this.#loading) {
      return;
    }
    this.#loading = true;
    this.#feed.get().then(
      ({ progress, styles }) => {
        this.#loading = false;
        this.#host.loaded(styles);
        this.#ready = progress;
        const held = this.#held;
        this.#held = [];
        for (const call of held) {
          call(progress);
        }
        this.#cards.clear();
      },
      (error: unknown) => {
        this.#loading = false;
        console.warn("<ag-ui-chat>: loading the sub-agent progress failed", error);
      },
    );
  }
}
