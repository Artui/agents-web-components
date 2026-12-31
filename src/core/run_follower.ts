import type { Interrupt } from "@ag-ui/core";
import type { ThreadMeta } from "./conversation_store.js";
import type { DetachedRuns, RunProbe } from "./detached_runs.js";
import type { PollWait } from "./poll_clock.js";

/**
 * What a chat follows of a run: one going, one the server parked on a person, and one that is
 * over, `failed` when the server says so. Its log says `idle` of one cancelled or timed out too.
 */
export type FollowedStatus = "running" | "waiting" | "ended" | "failed";

/**
 * What the page has heard of a run found parked or over: nothing, so its end is `news`; its
 * end, when the chat joined it and `lost` it; or nothing that is owed, since it may have ended
 * `before` the thread was opened.
 */
export type Heard = "news" | "lost" | "before";

/** What a {@link RunFollower} needs from the element it follows runs for. */
export interface RunFollowerHost {
  /** The thread on screen, or `null` while it is one nothing was sent in. */
  readonly threadId: () => string | null;
  /** The run routes while `data-detach-runs` asks for them, else `null`. */
  readonly runs: () => DetachedRuns | null;
  /** Whether the chat is free to join a run: on the page, with nothing of its own in flight. */
  readonly idle: () => boolean;
  /** Whether what keeps the chat from being idle is only an approval the person has not answered. */
  readonly offering: () => boolean;
  /**
   * Whether the server says `threadId` no longer waits on the approval offered: `false` while
   * it does, and when it could not be asked. `listed` is what a list that says the thread waits
   * names, empty when it names nothing: one that names the approval offered is not asked about.
   */
  readonly answeredElsewhere: (threadId: string, listed?: readonly Interrupt[]) => Promise<boolean>;
  /**
   * Whether the chat reported the end of a run whose approval it left open, by a Stop say. A run
   * found going then may be that one, answered elsewhere, so it is drawn once it is over.
   */
  readonly leftOpen: () => boolean;
  /**
   * Join the run on the thread on screen: follow one going, offer one parked, or draw one over.
   * `forget` is for a join that drew nothing: see {@link RunFollower}. `ranSince` says the
   * chat started a run of its own meanwhile, whose marks stay.
   */
  readonly join: (
    status: FollowedStatus,
    forget: (ranSince?: boolean) => void,
    heard: Heard,
  ) => void;
}

/**
 * Joins a run the server started on the thread a chat shows, such as a parent
 * thread a child's report woke: when the thread watch lists that thread
 * ({@link listed}), on a poll of its run log ({@link start}), or when the page
 * asks ({@link check}). A run that
 * started and ended between two looks is over by the time it is found, and is
 * drawn if this chat has not drawn it: its page still names it, so the id tells.
 *
 * Never a run this chat drove or already joined. The list row names no run,
 * so the run log's page is asked which run it is, and compared with the run
 * the chat's own stream last declared, or a restore found parked ({@link ran}): a server lets go of a run
 * a moment after its stream ends, and a list read in that moment still says
 * `running`. A thread holds one run at a time, so the id is the guard. A list
 * that arrives while the chat is busy is asked again once it is idle
 * ({@link idled}), since a watch hands on a list only when it changes. Every
 * probe goes through one chain, so a list never outruns that record.
 *
 * A join that drew nothing forgets what was marked for it, so the next poll, or
 * the next list the watch hands on, asks and draws. So does a restore that could
 * not learn what a run waits on ({@link approvalsUnknown}), run routes or not:
 * a list says by itself that a thread waits or no longer does.
 *
 * An approval the chat offers does not hold the checks off, since it may be answered
 * elsewhere. Another run on the thread, or a list that no longer says it waits, is a reason
 * to ask what the thread waits on; only an answer without that approval takes it away.
 */
export class RunFollower {
  readonly #host: RunFollowerHost;
  #own: { readonly threadId: string; readonly runId: string } | null = null;
  /** The thread a list named while the chat was busy, to ask again once it is idle. */
  #pending: string | null = null;
  /** The ended runs not to draw again: on screen already, or asked for by this chat. */
  readonly #drawn = new Set<string>();
  /** The idle row last asked about: a list changed by another thread asks nothing more. */
  #asked: { readonly threadId: string; readonly updatedAt: number } | null = null;
  /** The thread on screen, once its last run is known: any other found on it is a later one. */
  #known: string | null = null;
  /** The run last found going, and the one the chat connected to, whose end that stream reports. */
  #going: string | null = null;
  #goingOn: string | null = null;
  #connected: string | null = null;
  /** The run whose stream the chat reads, until that stream says it is over. */
  #streamed: string | null = null;
  /** What the run log answered the latest restore; `undefined` for no answer. */
  #page: RunProbe | null | undefined;
  /** The thread restored without knowing what its run waits on, until a check or a send. */
  #unknown: string | null = null;
  /**
   * What a list said while the chat was busy, with no run routes to ask later: a restore may yet
   * end without its approvals, and the watch hands that list on only once.
   */
  #heard: { readonly threadId: string; readonly status: FollowedStatus } | null = null;
  /** The thread drawn while its answered run went on, with no run routes to follow it by. */
  #goesOn: string | null = null;
  #chain: Promise<void> = Promise.resolve();
  /** The check asked for last, until it is over. */
  #checking: { readonly threadId: string; readonly over: Promise<void> } | null = null;
  /** The thread whose list rows may still echo a run this chat drove, until a list drops them. */
  #echo: string | null = null;
  #warnedRoutes = false;
  #warnedList = false;

  constructor(host: RunFollowerHost) {
    this.#host = host;
  }

  /** A list from the thread watch: ask which run the thread on screen is on, or ended on. */
  listed(threads: readonly ThreadMeta[]): void {
    const threadId = this.#host.threadId();
    const row = threads.find((thread) => thread.threadId === threadId);
    if (this.#echo !== threadId) {
      this.#echo = null;
    }
    const status = followed(row?.status);
    if (threadId !== null && this.#host.runs() === null && this.#host.offering()) {
      this.#listedWhileOffering(threadId, status, row?.interrupts);
      return;
    }
    if (
      threadId !== null &&
      this.#unknown === threadId &&
      this.#host.runs() === null &&
      status !== "running"
    ) {
      this.#again(threadId, status ?? "ended");
      return;
    }
    if (threadId !== null && this.#host.runs() === null && !this.#host.idle()) {
      this.#heard = status === "running" ? null : { threadId, status: status ?? "ended" };
    }
    if (row === undefined || status === null) {
      this.#echo = null;
      return;
    }
    const { updatedAt } = row;
    if (over(status)) {
      this.#echo = null;
      const asked = this.#asked;
      if (
        this.#host.runs() === null ||
        (asked?.threadId === row.threadId && asked.updatedAt === updatedAt)
      ) {
        return;
      }
    }
    if (this.#host.runs() === null) {
      this.#unjoinable(row.threadId);
    } else if (this.#free()) {
      this.#ask(row.threadId, updatedAt);
    } else {
      this.#pending = row.threadId;
    }
  }

  /**
   * A list while the chat offers an approval and has no run routes. One that says `running` may
   * still echo the run that parked, until a list says the thread waits.
   */
  #listedWhileOffering(
    threadId: string,
    status: FollowedStatus | null,
    interrupts: readonly Interrupt[] = [],
  ): void {
    if (status === "waiting") {
      this.#echo = null;
    }
    if (status === null || (status === "running" && this.#echo === threadId)) {
      return;
    }
    this.#chain = this.#chain.then(async () => {
      if (
        (await this.#host.answeredElsewhere(
          threadId,
          status === "waiting" ? interrupts : undefined,
        )) &&
        this.#host.threadId() === threadId &&
        this.#host.offering()
      ) {
        this.#host.join(status, () => undefined, "news");
      }
    });
  }

  /** A restore is asking the run log: until it answers, a run found over may have ended before. */
  restoring(): void {
    this.#heard = null;
    this.#known = null;
    this.#page = undefined;
    this.#unknown = null;
    this.#goesOn = null;
  }

  /** How the latest restore, of `threadId`, found its run, or `null` when it did not learn. */
  found(threadId: string): FollowedStatus | null {
    return this.#host.threadId() === threadId ? followed(this.#page?.status) : null;
  }

  /**
   * The latest restore, of `threadId`, could not ask which approvals its run waits on. Whether
   * the run may be waiting, so that the next check restores the thread again whatever is marked
   * of it: not when the run log said that it goes on or is over, or that there is none.
   */
  approvalsUnknown(threadId: string): boolean {
    const status = this.#page === null ? "ended" : followed(this.#page?.status);
    if (status !== null && status !== "waiting") {
      return false;
    }
    this.#unknown = threadId;
    this.#asked = null;
    return true;
  }

  /**
   * A restore of `threadId` asked its run log, which answered `page`: `null` for no run, or
   * `undefined` for no answer. One found parked is drawn and offered by the restore, so it is
   * the chat's own.
   */
  restored(threadId: string, page: RunProbe | null | undefined): void {
    if (this.#host.threadId() !== threadId) {
      return;
    }
    this.#page = page;
    if (page?.status === "waiting") {
      this.ran(threadId, page.runId);
    } else if (page?.status === "running") {
      this.#found(threadId, page.runId);
    } else if (page) {
      this.drew(threadId, page.runId);
    }
    this.#known = page === undefined ? null : threadId;
  }

  /** The run last found going, when that was on `threadId`. */
  going(threadId: string): string | null {
    return this.#goingOn === threadId ? this.#going : null;
  }

  /** The chat is connecting to the run last found going, and says itself how that came out. */
  connecting(): void {
    this.#connected = this.#going;
  }

  /**
   * What a join drew of `threadId` is on screen, up to the run it was for. One that `goesOn`
   * with no run routes to follow it by is drawn again by the list that says it is over.
   */
  joined(threadId: string, goesOn: boolean): void {
    this.#known = threadId;
    if (goesOn && this.#host.runs() === null) {
      this.#unknown = threadId;
      this.#goesOn = threadId;
    }
  }

  /** `runId` on `threadId` is the chat's own (its stream declared it, or a restore drew it): never joined. */
  ran(threadId: string, runId: string): void {
    this.#own = { threadId, runId };
    this.#echo = threadId;
    this.#known = threadId;
    this.drew(threadId, runId);
  }

  /** The chat's stream declared `runId` on `threadId`: its own, and unfinished until {@link ended}. */
  streams(threadId: string, runId: string): void {
    this.ran(threadId, runId);
    this.#streamed = runId;
  }

  /** The stream the chat reads said how its run ended. */
  ended(): void {
    this.#streamed = null;
  }

  /**
   * The chat's run on `threadId` failed here. One whose stream had not ended it may go on at the
   * server, so once it is over it is drawn, for what it did after the chat lost it.
   */
  lost(threadId: string): void {
    const own = this.#own;
    if (own?.threadId === threadId && own.runId === this.#streamed) {
      this.#drawn.delete(JSON.stringify([threadId, own.runId]));
      this.#connected = own.runId;
      this.#streamed = null;
    }
  }

  /**
   * `runId` on `threadId`, once over, is not to be drawn again: a restore drew it, or the chat
   * asked for it, and a redraw would take the notice of one that failed unstarted. So
   * approvals still unknown by then are not looked for again either.
   */
  drew(threadId: string, runId: string): void {
    this.#unknown = null;
    this.#drawn.add(JSON.stringify([threadId, runId]));
  }

  /** The chat has nothing of its own in flight again: ask again of a list it was busy for. */
  idled(): void {
    const threadId = this.#pending;
    this.#pending = null;
    const heard = this.#heard;
    this.#heard = null;
    if (heard !== null && this.#unknown === heard.threadId) {
      this.#again(heard.threadId, heard.status);
    }
    if (threadId !== null) {
      this.#ask(threadId);
    }
  }

  /** Poll the thread on screen's run log, `wait` apart, until the function returned is called. */
  start(wait: PollWait): () => void {
    if (this.#host.runs() === null) {
      this.#noRoutes("data-poll-runs");
    }
    const next = (): (() => void) =>
      wait(() => {
        const threadId = this.#host.threadId();
        if (threadId !== null && this.#free()) {
          this.#askOnce(threadId);
        }
        cancel = next();
      });
    let cancel = next();
    return () => cancel();
  }

  /**
   * Make the check a poll makes, now. Resolves once the run log has answered, or failed to:
   * `true` when it was asked, by this call or by a check already under way, and `false` when
   * the chat is busy with more than an approval it offers, has no run routes or shows a
   * thread nothing was sent in.
   */
  async check(): Promise<boolean> {
    if (!this.#free()) {
      return false;
    }
    if (this.#host.runs() === null) {
      this.#noRoutes("checkRuns()");
      return false;
    }
    const threadId = this.#host.threadId();
    if (threadId === null) {
      return false;
    }
    await this.#askOnce(threadId);
    return true;
  }

  #found(threadId: string, runId: string): void {
    this.#going = runId;
    this.#goingOn = threadId;
  }

  #free(): boolean {
    return this.#host.idle() || this.#host.offering();
  }

  /** What `asker` needs is not there: warn once, whichever of the two is used first. */
  #noRoutes(asker: string): void {
    if (this.#warnedRoutes) {
      return;
    }
    this.#warnedRoutes = true;
    console.warn(
      `<ag-ui-chat>: ${asker} does nothing without data-detach-runs and data-threads-url, which give the chat the run routes it asks.`,
    );
  }

  /** A list says the thread runs and the chat has no run routes: warn once, unless the chat ran it. */
  #unjoinable(threadId: string): void {
    if (!this.#host.idle()) {
      this.#echo = threadId;
    }
    if (this.#echo === threadId || this.#warnedList) {
      return;
    }
    this.#warnedList = true;
    console.warn(
      "<ag-ui-chat>: the open thread is running a run this chat did not start, and data-detach-runs is off, so the chat cannot join it.",
    );
  }

  /** Restore `threadId` once more, now that the server says how it stands without naming a run. */
  #again(threadId: string, status: FollowedStatus): void {
    if (this.#host.threadId() !== threadId || !this.#host.idle()) {
      return;
    }
    const goesOn = this.#goesOn;
    this.#unknown = null;
    this.#host.join(
      status,
      (ranSince = false) => {
        if (!ranSince) {
          this.#unknown = threadId;
          // A list heard during a restore that drew nothing waits for the next one, or restores
          // that keep failing would follow each other with a queued message held behind them.
          this.#heard = null;
          this.#goesOn = goesOn;
        }
      },
      goesOn === threadId ? "news" : "before",
    );
  }

  /** Check `threadId` after any check before it. */
  #ask(threadId: string, updatedAt?: number): Promise<void> {
    const over = this.#chain.then(() => this.#check(threadId, updatedAt));
    const checking = { threadId, over };
    this.#checking = checking;
    this.#chain = over.then(() => {
      if (this.#checking === checking) {
        this.#checking = null;
      }
    });
    return over;
  }

  /** Check `threadId`, unless a check of it is under way: then that one. */
  #askOnce(threadId: string): Promise<void> {
    const checking = this.#checking;
    return checking?.threadId === threadId ? checking.over : this.#ask(threadId);
  }

  async #check(threadId: string, updatedAt?: number): Promise<void> {
    const runs = this.#host.runs();
    if (runs === null) {
      return;
    }
    const page = await runs.probe(threadId);
    // No answer is no reason to wait for a list that may never change: the restore asks again.
    if (!page && this.#unknown === threadId) {
      this.#again(threadId, "ended");
      return;
    }
    const status = followed(page?.status);
    if (!page || status === null) {
      return;
    }
    const { runId } = page;
    const own = this.#own;
    const marked = over(status)
      ? this.#drawn.has(JSON.stringify([threadId, runId]))
      : own?.threadId === threadId && own.runId === runId;
    const known = marked && this.#unknown !== threadId;
    if (status === "running" && this.#host.leftOpen()) {
      return;
    }
    if (!known && this.#host.offering() && !(await this.#host.answeredElsewhere(threadId))) {
      return;
    }
    const heard = this.#heardOf(threadId, runId);
    const forget = this.#remember(threadId, runId);
    if (over(status) && updatedAt !== undefined) {
      this.#asked = { threadId, updatedAt };
    }
    // The thread is asked again after the probe: the person may have moved on, or sent.
    if (known || this.#host.threadId() !== threadId) {
      return;
    }
    if (!this.#free()) {
      this.#pending = threadId;
      return;
    }
    this.#unknown = null;
    this.#own = { threadId, runId };
    // One going is drawn once its stream declares it, which an agent that cannot connect never sees.
    if (status === "running") {
      this.#found(threadId, runId);
    } else {
      this.drew(threadId, runId);
    }
    this.#host.join(status, forget, heard);
  }

  #heardOf(threadId: string, runId: string): Heard {
    if (this.#connected === runId) {
      return "lost";
    }
    return this.#known === threadId ? "news" : "before";
  }

  /**
   * What puts the marks back as they are before the join of `runId`, keeping none added since, a
   * restore's own included. After a run of the chat's own, only the joined run's marks go.
   */
  #remember(threadId: string, runId: string): (ranSince?: boolean) => void {
    const joined = JSON.stringify([threadId, runId]);
    const own = this.#own;
    const asked = this.#asked;
    const known = this.#known;
    const unknown = this.#unknown;
    const drawn = new Set(this.#drawn);
    return (ranSince = false) => {
      if (!ranSince || this.#own?.runId === runId) {
        this.#own = own;
      }
      if (!ranSince) {
        this.#known = known;
        this.#unknown = unknown;
      }
      this.#asked = asked;
      for (const run of this.#drawn) {
        if (!drawn.has(run) && (!ranSince || run === joined)) {
          this.#drawn.delete(run);
        }
      }
    };
  }
}

function over(status: FollowedStatus): boolean {
  return status === "ended" || status === "failed";
}

/** What to do about a run status; `null` for one this version does not know. */
function followed(status: string | undefined): FollowedStatus | null {
  switch (status) {
    case "running":
    case "waiting":
    case "failed":
      return status;
    case "idle":
      return "ended";
    default:
      return null;
  }
}
