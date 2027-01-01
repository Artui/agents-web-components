import {
  ANSWER_DONE_EVENT,
  ANSWER_ERROR_EVENT,
  ANSWER_LOADED_EVENT,
  ANSWER_REGENERATED_EVENT,
  ANSWER_STOPPED_EVENT,
  ANSWER_STORED_EVENT,
  ANSWER_STREAMING_EVENT,
  FEEDBACK_EVENT,
} from "../constants.js";
import { earlyProperties } from "../core/early_properties.js";
import type { FeedbackDetail } from "../core/events/feedback_detail.js";
import type { MessageFooterRenderer } from "../core/message_footer_renderer.js";
import { readFlag } from "../core/read_flag.js";
import { readStallMs } from "../core/read_stall_ms.js";
import { inTime, warnOnCrossOriginCredentials, withCredentials } from "../core/utils.js";
import type { MaybeAsync } from "../core/when_ready.js";
import { StatusLine } from "../ui/busy/status_line.js";
import { copyPayload } from "../ui/excerpts/copy_payload.js";
import { interceptLinks } from "../ui/transcript/intercept_links.js";
import { attachMessageActions } from "../ui/transcript/message_actions.js";
import { messageAvatar } from "../ui/transcript/message_avatar.js";
import { renderMarkdown } from "../ui/transcript/render_markdown.js";
import type { UiStrings } from "../ui/ui_strings.js";
import { DEFAULT_ANSWER_STRINGS } from "./answer_strings.js";
import { ANSWER_STYLES } from "./answer_styles.js";
import { readAnswerStream } from "./read_answer_stream.js";
import type { AnswerEventDetail, AnswerState, AnswerStrings, AnswerStringsInput } from "./types.js";

/** The chat strings the shared action row reads; the answer carries its own, not the chat's table. */
type ActionStrings = Pick<
  UiStrings,
  "messageActions" | "copyMessage" | "copied" | "copyFailed" | "feedbackUp" | "feedbackDown"
>;

/** One fetch of an answer: its place in line, the signal that cancels it, and whether it regenerates. */
interface Attempt {
  readonly id: number;
  readonly signal: AbortSignal;
  readonly regenerate: boolean;
}

/** The JSON a django-ag-ui answers mount answers with: a stored answer, a running one, or a 409. */
interface AnswerBody {
  readonly status?: unknown;
  readonly text?: unknown;
  readonly thread_id?: unknown;
  /** Whether this reader may regenerate; a 409 carries none, read as allowed. */
  readonly can_regenerate?: unknown;
  /** Whether a run's tool call failed; read by a page that cares, never drawn here. */
  readonly degraded?: unknown;
  readonly generated_at?: unknown;
  /** The run that wrote the answer and its message; read when the server sends them. */
  readonly run_id?: unknown;
  readonly message_id?: unknown;
}

/** A stored answer's body, its text read. */
type StoredAnswer = AnswerBody & { readonly text: string };

function stringOrNull(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

/**
 * `<ag-ui-answer src skill subject version>`: a one-click answer about one
 * subject, from a django-ag-ui answers mount (0.95.0+) at `src`.
 *
 * It opens on a click or a keyboard activation of its button, never on hover,
 * since a miss starts a paid run. Opening asks `answers/<skill>/?subject=`
 * for the stored answer; a `404` POSTs `{subject}` and draws the run's AG-UI
 * stream as it arrives; a running answer, per-principal or shared, is followed
 * through `answers/<skill>/events/?subject=&after=0`. Regenerate POSTs
 * `{subject, regenerate: true}`, and hides when a body says `can_regenerate: false`.
 *
 * An open from code (the `open` property or attribute) only ever GETs: a `404`
 * shows the `empty` state and its generate control. {@link generate} is the
 * one way code writes an answer. Each transition fires an `ag-ui-answer-*`
 * event, bubbling and composed, whose detail is an {@link AnswerEventDetail}.
 * A failure offers Try again, which sends the request that failed once more.
 *
 * It sends no tools, messages or context, and never `version`: the server
 * resolves the version itself. A change of `version`, `src`, `skill` or
 * `subject` discards the answer shown and keeps `open`: an open element GETs
 * the new answer (never a POST), a closed one sends nothing. The answer is
 * drawn by the chat's sanitising markdown renderer.
 *
 * The host's content hooks are `<ag-ui-chat>`'s: a `subtitle` slot at the top
 * of the panel, an `assistant-avatar` slot copied beside the answer,
 * `data-answer-note` and {@link renderMessageFooter} under a finished answer.
 *
 * {@link stop} or the Stop control ends an answer while it is written: the
 * partial text stays drawn, the state is `stopped`, and Regenerate is offered.
 * `data-cancel-on-stop` also asks the server to cancel the run, for a mount
 * whose runs outlive their request.
 * `data-message-actions="copy,feedback"` gives a finished or stopped answer the
 * chat's copy and rating row; a rating fires `ag-ui-feedback`.
 */
export class AgUiAnswer extends HTMLElement {
  static readonly observedAttributes: string[] = ["src", "skill", "subject", "version", "open"];

  /** What the page set before the class was defined. First, ahead of the defaults of the other fields. */
  readonly #early = earlyProperties(this);
  /** Static request headers, sent with every request. */
  headers: Record<string, string> = {};
  /** Live request headers, read per request and laid over {@link headers} (CSRF, a rotating token). */
  getHeaders: (() => MaybeAsync<Record<string, string>>) | null = null;
  /** The cookie policy, as `fetch`'s own `credentials`; unset keeps the browser default. */
  credentials: RequestCredentials | null = null;
  /** Origins besides the page's that may receive the headers without a console notice. */
  trustedOrigins: readonly string[] = [];

  /**
   * Draw a footer under the finished answer, from that answer, as on
   * `<ag-ui-chat>`: pure, since a reconnect draws it again; `null` (the
   * default) draws none. See {@link MessageFooterRenderer}.
   */
  renderMessageFooter: MessageFooterRenderer | null = null;

  /**
   * Undo what {@link renderMessageFooter} mounted into `node`, called once for
   * each footer node that leaves: a new answer asked for, an identity change,
   * or the element leaving the document.
   */
  disposeMessageFooter: ((node: Node) => void) | null = null;

  readonly #trigger: HTMLButtonElement;
  readonly #label: HTMLSpanElement;
  readonly #slot: HTMLSlotElement;
  readonly #panel: HTMLDivElement;
  readonly #subtitle: HTMLDivElement;
  readonly #row: HTMLDivElement;
  readonly #body: HTMLDivElement;
  readonly #status: HTMLParagraphElement;
  readonly #line: StatusLine;
  readonly #regenerate: HTMLButtonElement;
  readonly #generate: HTMLButtonElement;
  readonly #retry: HTMLButtonElement;
  readonly #stop: HTMLButtonElement;
  /** The copy and rating row under the answer, while `data-message-actions` asks for one. */
  #actions: HTMLElement | null = null;
  readonly #warned = new Set<string>();
  #strings: AnswerStrings = DEFAULT_ANSWER_STRINGS;
  #state: AnswerState = "idle";
  #threadId: string | null = null;
  #runId: string | null = null;
  #messageId: string | null = null;
  /** The id the stream announced for its latest assistant message, until a body names one. */
  #streamedId: string | null = null;
  #generatedAt: string | null = null;
  #degraded = false;
  #canRegenerate = true;
  /** Set while a failed regenerate shows the answer the server kept. */
  #kept = false;
  /** Set while a failed regenerate re-reads the kept answer, so no load error shows meanwhile. */
  #rereading = false;
  /** The shown answer's markdown, which a reconnect draws the footer from again. */
  #text: string | null = null;
  #footer: HTMLDivElement | null = null;
  /** What {@link renderMessageFooter} drew into {@link #footer}, handed to the dispose hook. */
  #drawn: Node | null = null;
  /** Asks again what was asked last: the GET, or the POST once there was one. */
  #again!: () => void;
  #attempt = 0;
  #abort: AbortController | null = null;
  /** The cancels not yet answered, by {@link #storedUrl}: a POST for the same answer waits for its own. */
  readonly #cancels = new Map<string, Promise<void>>();
  /** The answers, by {@link #storedUrl}, whose run this asked to cancel: it follows one only to what is stored. */
  readonly #cut = new Set<string>();
  /** Set between connect and disconnect: before it, the open attribute is only an intent. */
  #ready = false;

  constructor() {
    super();
    const root = this.attachShadow({ mode: "open" });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(ANSWER_STYLES);
    root.adoptedStyleSheets = [sheet];
    this.#trigger = document.createElement("button");
    this.#trigger.type = "button";
    this.#trigger.className = "trigger";
    this.#trigger.setAttribute("part", "trigger");
    this.#trigger.setAttribute("aria-expanded", "false");
    this.#trigger.setAttribute("aria-controls", "panel");
    this.#slot = document.createElement("slot");
    this.#slot.addEventListener("slotchange", () => this.#syncLabel());
    this.#label = document.createElement("span");
    this.#label.className = "label";
    this.#trigger.append(this.#slot, this.#label);
    this.#trigger.addEventListener("click", () => this.#setOpen(!this.open, true));
    this.#panel = document.createElement("div");
    this.#panel.className = "panel";
    this.#panel.id = "panel";
    this.#panel.setAttribute("part", "panel");
    this.#panel.hidden = true;
    // Holds the focus while the button that had it is gone.
    this.#panel.tabIndex = -1;
    this.#subtitle = document.createElement("div");
    this.#subtitle.className = "subtitle";
    this.#subtitle.setAttribute("part", "subtitle");
    const subtitleSlot = document.createElement("slot");
    subtitleSlot.name = "subtitle";
    subtitleSlot.addEventListener("slotchange", () => this.#syncSubtitle());
    this.#subtitle.append(subtitleSlot);
    this.#subtitle.hidden = true;
    this.#body = document.createElement("div");
    this.#body.className = "body";
    this.#body.setAttribute("part", "body");
    interceptLinks(this.#body, this, () => this.messageId);
    this.#status = document.createElement("p");
    this.#status.className = "status";
    this.#status.setAttribute("part", "status");
    this.#status.setAttribute("role", "status");
    this.#line = new StatusLine(this.#status);
    this.#regenerate = document.createElement("button");
    this.#regenerate.type = "button";
    this.#regenerate.className = "regenerate";
    this.#regenerate.setAttribute("part", "regenerate");
    this.#regenerate.addEventListener("click", () => this.generate());
    this.#generate = document.createElement("button");
    this.#generate.type = "button";
    this.#generate.className = "generate";
    this.#generate.setAttribute("part", "generate");
    this.#generate.addEventListener("click", () => this.generate());
    this.#retry = document.createElement("button");
    this.#retry.type = "button";
    this.#retry.className = "retry";
    this.#retry.setAttribute("part", "retry");
    this.#retry.addEventListener("click", () => this.#askAgain());
    this.#stop = document.createElement("button");
    this.#stop.type = "button";
    this.#stop.className = "stop";
    this.#stop.setAttribute("part", "stop");
    this.#stop.addEventListener("click", () => this.stop());
    // Lays out as nothing until an avatar stands in it, so a host that slots none sees no change.
    this.#row = document.createElement("div");
    this.#row.className = "answer-row";
    this.#row.append(this.#body);
    this.#panel.append(
      this.#subtitle,
      this.#row,
      this.#status,
      this.#stop,
      this.#regenerate,
      this.#generate,
      this.#retry,
    );
    root.append(this.#trigger, this.#panel);
    this.#draw();
    this.#early.putBack();
  }

  /** Where the answer stands. */
  get state(): AnswerState {
    return this.#state;
  }

  /** Whether the answer's panel is showing, reflected to the `open` attribute. */
  get open(): boolean {
    return this.hasAttribute("open");
  }

  /** Show or hide the panel. Showing GETs the stored answer and never POSTs: see {@link generate}. */
  set open(value: boolean) {
    this.toggleAttribute("open", Boolean(value));
  }

  /** The answer's thread, from the latest body or the stream's run; null before either. */
  get threadId(): string | null {
    return this.#threadId;
  }

  /** The body's `run_id`, when it sends one; once a stream opens, its `RUN_STARTED` run, or null. */
  get runId(): string | null {
    return this.#runId;
  }

  /** The answer's message: a body's `message_id`, or the one a stream is writing or wrote; null before either. */
  get messageId(): string | null {
    return this.#messageId ?? this.#streamedId;
  }

  /** When the shown answer was written, as the latest body sent it; null after a stream until `ag-ui-answer-stored`. */
  get generatedAt(): string | null {
    return this.#generatedAt;
  }

  /** Whether a tool call of the run that wrote the answer failed. */
  get degraded(): boolean {
    return this.#degraded;
  }

  /** Whether this reader may regenerate; true until a body says otherwise. */
  get canRegenerate(): boolean {
    return this.#canRegenerate;
  }

  /**
   * Write the answer: POST `{subject}`, or regenerate a shown or stopped answer
   * where {@link canRegenerate}, and open the panel. Nothing while a POST or a
   * followed run is in flight, or on a shown answer this reader may not regenerate.
   */
  generate(): void {
    const state = this.#state;
    if (!this.#ready || state === "generating" || (state === "done" && !this.#canRegenerate)) {
      return;
    }
    const regenerate =
      (state === "done" || state === "stopped" || this.#kept) && this.#canRegenerate;
    void this.#post(regenerate, this.#begin("generating", regenerate));
    this.#setOpen(true, false);
  }

  /**
   * Stop an answer while it is written: abort its request, keep the text drawn
   * so far, and offer Regenerate. Nothing in any other state.
   *
   * With `data-cancel-on-stop` it also POSTs to `answers/<skill>/cancel/`, and
   * shows `stopped` whatever that answers. Without it nothing is sent, and a run
   * that outlives its request goes on. Either way a run may still finish first
   * and store its answer.
   */
  stop(): void {
    if (this.#state !== "generating") {
      return;
    }
    this.#abort?.abort();
    this.#abort = null;
    this.#attempt += 1;
    this.#state = "stopped";
    this.#draw();
    this.#putActions();
    // Before the event, whose listener may name another subject or ask again.
    if (readFlag(this, "data-cancel-on-stop")) {
      this.#cancelRun();
    }
    this.#emit(ANSWER_STOPPED_EVENT);
  }

  /** The element's text: the English default with a host's overrides merged over it. */
  get strings(): AnswerStrings {
    return this.#strings;
  }

  set strings(input: AnswerStringsInput) {
    this.#strings = { ...DEFAULT_ANSWER_STRINGS, ...input };
    this.#draw();
  }

  connectedCallback(): void {
    this.#early.handOver();
    this.#ready = true;
    this.#syncLabel();
    this.#syncSubtitle();
    this.#draw();
    if (this.#state === "done" || this.#kept) {
      this.#putFooter(true);
    }
    this.#setOpen(this.hasAttribute("open"), false);
  }

  disconnectedCallback(): void {
    this.#ready = false;
    this.#dropFooter();
    if (this.#state === "done") {
      // Only the stored answer's date is still awaited; an answer being written goes on.
      this.#abort?.abort();
    }
  }

  attributeChangedCallback(name: string, old: string | null, value: string | null): void {
    if (name === "open") {
      this.#setOpen(value !== null, false);
    } else if (old !== value) {
      this.#reset();
    }
  }

  /**
   * The one way the panel opens or closes, reflected to the attribute. Opening
   * an answer not yet shown GETs it; only a user's gesture POSTs on a `404`.
   */
  #setOpen(open: boolean, gesture: boolean): void {
    if (!this.#ready || open === !this.#panel.hidden) {
      return;
    }
    this.#panel.hidden = !open;
    this.#trigger.setAttribute("aria-expanded", String(open));
    this.toggleAttribute("open", open);
    const state = this.#state;
    if (open && (state === "idle" || state === "failed" || state === "empty")) {
      void this.#load(this.#begin("loading", false), gesture);
    }
  }

  /** An identity change: drop the answer shown and anything in flight, then GET the new one if open. */
  #reset(): void {
    const shown = !this.#panel.hidden;
    this.#abort?.abort();
    this.#abort = null;
    this.#attempt += 1;
    this.#state = "idle";
    this.#threadId = null;
    this.#runId = null;
    this.#messageId = null;
    this.#streamedId = null;
    this.#generatedAt = null;
    this.#degraded = false;
    this.#canRegenerate = true;
    this.#kept = false;
    this.#rereading = false;
    this.#dropFooter();
    this.#dropActions();
    this.#text = null;
    this.#body.replaceChildren();
    this.#panel.hidden = true;
    this.#trigger.setAttribute("aria-expanded", "false");
    this.#draw();
    this.#setOpen(shown, false);
  }

  /** Try again. Nothing in another state, whose hidden button a script can still click. */
  #askAgain(): void {
    if (this.#state === "failed") {
      // The button goes as the request starts.
      this.#panel.focus({ preventScroll: true });
      this.#again();
    }
  }

  #begin(state: AnswerState, regenerate: boolean): Attempt {
    this.#abort?.abort();
    this.#abort = new AbortController();
    this.#attempt += 1;
    this.#state = state;
    this.#kept = false;
    this.#rereading = false;
    this.#dropFooter();
    this.#dropActions();
    this.#draw();
    return { id: this.#attempt, signal: this.#abort.signal, regenerate };
  }

  #emit(type: string): void {
    const detail: AnswerEventDetail = {
      threadId: this.#threadId,
      status: this.#state,
      generatedAt: this.#generatedAt,
      degraded: this.#degraded,
      canRegenerate: this.#canRegenerate,
    };
    this.dispatchEvent(new CustomEvent(type, { bubbles: true, composed: true, detail }));
  }

  #current(attempt: Attempt): boolean {
    return attempt.id === this.#attempt;
  }

  async #load(attempt: Attempt, post: boolean): Promise<void> {
    this.#again = () => void this.#load(this.#begin("loading", false), post);
    this.#canRegenerate = true;
    try {
      const response = await this.#get(attempt);
      if (response.status === 404 && post) {
        await this.#post(false, attempt);
      } else if (response.status === 404) {
        this.#empty(attempt);
      } else {
        await this.#settle(response, attempt);
      }
    } catch {
      await this.#fail(attempt);
    }
  }

  async #post(regenerate: boolean, attempt: Attempt): Promise<void> {
    try {
      if (!this.#current(attempt)) {
        return;
      }
      this.#again = () => {
        const again = regenerate && this.#canRegenerate;
        void this.#post(again, this.#begin("generating", again));
      };
      this.#state = "generating";
      this.#draw();
      // The server cancels whichever run it finds, so a newer one starts only after the cancel.
      const answer = this.#storedUrl();
      await this.#cancels.get(answer);
      const subject = this.#subject();
      const response = await this.#request(this.#answerUrl(), attempt, {
        method: "POST",
        headers: {
          Accept: "text/event-stream, application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(regenerate ? { subject, regenerate: true } : { subject }),
      });
      if (response.ok && (response.headers.get("Content-Type") ?? "").includes("event-stream")) {
        // A server writes an answer with one run at a time, so the cancelled one is over.
        this.#cut.delete(answer);
        await this.#stream(response, attempt);
      } else {
        await this.#settle(response, attempt);
      }
    } catch {
      await this.#fail(attempt);
    }
  }

  /** A JSON answer: show a stored one, follow a running one (a `200 running`, or a POST's `409`). */
  async #settle(response: Response, attempt: Attempt): Promise<void> {
    if (!response.ok && response.status !== 409) {
      throw new Error(`answer request failed: ${response.status}`);
    }
    const body = (await response.json()) as AnswerBody;
    if (this.#current(attempt)) {
      this.#read(body);
    }
    if (body.status === "done" && typeof body.text === "string") {
      this.#show(body.text, attempt, false);
    } else if (typeof body.thread_id === "string") {
      await this.#follow(attempt);
    } else {
      throw new Error("answer response names neither an answer nor a run");
    }
  }

  async #follow(attempt: Attempt): Promise<void> {
    if (!this.#current(attempt)) {
      return;
    }
    this.#state = "generating";
    this.#draw();
    const subject = encodeURIComponent(this.#subject());
    const eventsUrl = `${this.#answerUrl()}events/?subject=${subject}&after=0`;
    const cut = this.#cut.has(this.#storedUrl());
    const response = await this.#request(eventsUrl, attempt, {
      method: "GET",
      headers: { Accept: "text/event-stream" },
    });
    await this.#stream(response, attempt, cut);
  }

  /** Take the answer's fields from a JSON body: the properties read the latest one. */
  #read(body: AnswerBody): void {
    this.#threadId = stringOrNull(body.thread_id);
    this.#runId = stringOrNull(body.run_id);
    this.#messageId = stringOrNull(body.message_id);
    this.#streamedId = null;
    this.#generatedAt = stringOrNull(body.generated_at);
    this.#degraded = body.degraded === true;
    this.#canRegenerate = body.can_regenerate !== false;
  }

  /**
   * Draw a run's stream; an open one is a new answer, so the stored body's ids and fields no longer hold.
   * `cut`: a run this asked to cancel. A server may end it as a whole one, with a `RUN_FINISHED`, so it is
   * an answer only once it is stored, and has failed otherwise.
   */
  async #stream(response: Response, attempt: Attempt, cut = false): Promise<void> {
    if (response.ok && this.#current(attempt)) {
      this.#runId = null;
      this.#messageId = null;
      this.#streamedId = null;
      this.#generatedAt = null;
      this.#degraded = false;
      this.#emit(ANSWER_STREAMING_EVENT);
    }
    const { text, closed } = await readAnswerStream(
      () => Promise.resolve(response),
      (partial, messageId) => {
        if (this.#current(attempt)) {
          this.#streamedId = messageId;
          this.#body.innerHTML = renderMarkdown(partial);
        }
      },
      (ids) => {
        if (this.#current(attempt)) {
          this.#threadId = ids.threadId ?? this.#threadId;
          this.#runId = ids.runId ?? null;
        }
      },
      { stallMs: readStallMs(this), signal: attempt.signal },
    );
    let stored: StoredAnswer | null = null;
    if (cut) {
      await closed;
      stored = await this.#storedAnswer(attempt);
      if (stored?.run_id !== this.#runId) {
        throw new Error("the answer's run was cancelled");
      }
    }
    this.#show(text, attempt, true);
    await closed;
    await this.#takeStored(attempt, stored);
  }

  /**
   * One quiet GET, unless the body is `known`, for what only a body carries: the streamed answer's date and
   * degraded mark, and whether this reader may regenerate. It waits for the
   * response's close, since the server answers `running` until then. Anything
   * but this run's stored answer changes nothing.
   */
  async #takeStored(attempt: Attempt, known: StoredAnswer | null): Promise<void> {
    if (attempt.signal.aborted || this.#runId === null) {
      return;
    }
    const stored = known ?? (await this.#storedAnswer(attempt));
    if (attempt.signal.aborted || stored?.run_id !== this.#runId) {
      return;
    }
    this.#generatedAt = stringOrNull(stored.generated_at);
    this.#degraded = stored.degraded === true;
    this.#canRegenerate = stored.can_regenerate !== false;
    // The one control a body decides: a full draw would copy the avatar and announce again.
    this.#regenerate.hidden = !this.#canRegenerate;
    this.#emit(ANSWER_STORED_EVENT);
  }

  #show(text: string, attempt: Attempt, streamed: boolean): void {
    if (this.#current(attempt)) {
      this.#state = "done";
      this.#text = text;
      this.#body.innerHTML = renderMarkdown(text);
      this.#draw();
      this.#putActions();
      if (this.#ready) {
        this.#putFooter(!streamed);
      } else {
        this.#abort?.abort();
      }
      this.#emit(
        attempt.regenerate
          ? ANSWER_REGENERATED_EVENT
          : streamed
            ? ANSWER_DONE_EVENT
            : ANSWER_LOADED_EVENT,
      );
    }
  }

  /** An open from code found no stored answer: show the generate control, and POST nothing. */
  #empty(attempt: Attempt): void {
    if (this.#current(attempt)) {
      this.#state = "empty";
      this.#body.replaceChildren();
      this.#draw();
      this.#emit(ANSWER_LOADED_EVENT);
    }
  }

  /** Show the failure; a failed regenerate first asks for the answer the server kept, and shows it. */
  async #fail(attempt: Attempt): Promise<void> {
    if (!this.#current(attempt)) {
      return;
    }
    this.#state = "failed";
    this.#rereading = attempt.regenerate;
    this.#streamedId = null;
    this.#body.replaceChildren();
    this.#draw();
    const kept = attempt.regenerate ? await this.#storedAnswer(attempt) : null;
    if (!this.#current(attempt)) {
      return;
    }
    this.#rereading = false;
    if (kept !== null) {
      this.#read(kept);
      this.#kept = true;
      this.#text = kept.text;
      this.#body.innerHTML = renderMarkdown(kept.text);
      this.#draw();
      this.#putActions();
      if (this.#ready) {
        this.#putFooter(true);
      }
    } else {
      this.#draw();
    }
    this.#emit(ANSWER_ERROR_EVENT);
  }

  /**
   * The stored answer after a stream, or after a failed regenerate, which
   * django-ag-ui 0.104.0+ keeps; null for a 404, a running run, or a failed GET.
   */
  async #storedAnswer(attempt: Attempt): Promise<StoredAnswer | null> {
    try {
      const response = await this.#get(attempt);
      const body = (response.ok ? await response.json() : {}) as AnswerBody;
      return body.status === "done" && typeof body.text === "string"
        ? (body as StoredAnswer)
        : null;
    } catch {
      return null;
    }
  }

  #draw(): void {
    const state = this.#state;
    this.#label.textContent = this.#strings.open;
    const finished = state === "done" || state === "stopped" || this.#kept;
    this.#regenerate.textContent = this.#strings.regenerate;
    this.#regenerate.hidden = !finished || !this.#canRegenerate;
    this.#generate.textContent = this.#strings.generate;
    // A stopped answer this reader may not regenerate is written again, which follows the server's run.
    this.#generate.hidden = state !== "empty" && !(state === "stopped" && !this.#canRegenerate);
    this.#retry.textContent = this.#strings.retry;
    // A kept answer has Regenerate, which asks the same.
    this.#retry.hidden = state !== "failed" || this.#kept || this.#rereading;
    this.#stop.textContent = this.#strings.stop;
    this.#stop.hidden = state !== "generating";
    this.#panel.dataset["state"] = state;
    const loading = state === "loading" || this.#rereading;
    const writing = state === "generating";
    this.#panel.setAttribute("aria-busy", String(loading || writing));
    const status = loading
      ? this.#strings.loading
      : state === "generating"
        ? this.#strings.generating
        : state === "failed"
          ? this.#kept
            ? this.#strings.regenerateFailed
            : this.#strings.failed
          : state === "empty"
            ? this.#strings.empty
            : state === "stopped"
              ? this.#strings.stopped
              : "";
    this.#line.say(status, loading ? "late" : writing ? "busy" : "plain");
    this.#status.hidden = status === "";
    const avatar =
      this.#ready && (finished || state === "generating") ? messageAvatar(this, "assistant") : null;
    this.#row.replaceChildren(...(avatar === null ? [] : [avatar]), this.#body);
    this.#row.toggleAttribute("data-avatar", avatar !== null);
  }

  /**
   * The note and the host's footer under the finished answer, after its
   * Regenerate control, or nothing when neither is set.
   */
  #putFooter(restored: boolean): void {
    const text = this.#text as string;
    const note = this.#answerNote();
    let drawn: Node | null = null;
    try {
      const message = { id: this.messageId ?? undefined, content: text, metadata: undefined };
      drawn = this.renderMessageFooter?.({ ...message, restored }) ?? null;
    } catch (error) {
      console.warn("ag-ui-answer: render failed for message footer", error);
    }
    if (note === null && drawn === null) {
      return;
    }
    const footer = document.createElement("div");
    footer.className = "message-footer";
    footer.setAttribute("part", "message-footer");
    if (note !== null) {
      const line = document.createElement("p");
      line.className = "answer-note";
      line.setAttribute("part", "answer-note");
      line.textContent = note;
      footer.append(line);
    }
    if (drawn !== null) {
      footer.append(drawn);
    }
    this.#drawn = drawn;
    this.#footer = footer;
    this.#regenerate.after(footer);
  }

  /**
   * The copy and rating row under a done or stopped answer, from
   * `data-message-actions` (`copy`, `feedback`); none without the attribute, as
   * the chat's rating, or when nothing is drawn. Rating needs the answer's
   * thread and message, so an answer without both is not rateable.
   */
  #putActions(): void {
    const enabled = new Set(
      (this.getAttribute("data-message-actions") ?? "").split(",").map((token) => token.trim()),
    );
    const threadId = this.#threadId;
    const messageId = this.messageId;
    const runId = this.#runId;
    const copyable = enabled.has("copy");
    const rateable = enabled.has("feedback") && threadId !== null && messageId !== null;
    if ((!copyable && !rateable) || this.#body.childNodes.length === 0) {
      return;
    }
    const body = this.#body;
    const strings: ActionStrings = {
      messageActions: this.#strings.messageActions,
      copyMessage: this.#strings.copy,
      copied: this.#strings.copied,
      copyFailed: this.#strings.copyFailed,
      feedbackUp: this.#strings.feedbackUp,
      feedbackDown: this.#strings.feedbackDown,
    };
    // The row reads only these keys; the answer bundle must not carry the chat's string table.
    attachMessageActions(this.#row, {
      strings: strings as UiStrings,
      ...(copyable
        ? { text: () => copyPayload(body).text, html: () => copyPayload(body).html }
        : {}),
      ...(rateable
        ? {
            onFeedback: (rating: "up" | "down", withdrawn: boolean) => {
              const detail: FeedbackDetail = {
                content: copyPayload(body).text,
                rating,
                withdrawn,
                messageId,
                threadId,
                ...(runId === null ? {} : { runId }),
              };
              this.dispatchEvent(
                new CustomEvent<FeedbackDetail>(FEEDBACK_EVENT, {
                  detail,
                  bubbles: true,
                  composed: true,
                }),
              );
            },
          }
        : {}),
    });
    this.#actions = this.#row.nextElementSibling as HTMLElement;
  }

  #dropActions(): void {
    this.#actions?.remove();
    this.#actions = null;
  }

  /** Take the footer away, handing what the host's hook drew to its dispose hook. */
  #dropFooter(): void {
    this.#footer?.remove();
    this.#footer = null;
    const drawn = this.#drawn;
    this.#drawn = null;
    if (drawn === null) {
      return;
    }
    try {
      this.disposeMessageFooter?.(drawn);
    } catch (error) {
      console.warn("ag-ui-answer: dispose failed for message footer", error);
    }
  }

  /**
   * The note under a finished answer, or `null` without `data-answer-note`. The
   * attribute turns it on and gives its text; a non-empty `strings.answerNote`
   * replaces that text, as on `<ag-ui-chat>`.
   */
  #answerNote(): string | null {
    const attr = this.getAttribute("data-answer-note");
    if (attr === null) {
      return null;
    }
    const text = this.#strings.answerNote === "" ? attr.trim() : this.#strings.answerNote;
    return text === "" ? null : text;
  }

  /** The subtitle's box shows only while the host slots a node into it. */
  #syncSubtitle(): void {
    this.#subtitle.hidden = this.querySelector(':scope > [slot="subtitle"]') === null;
  }

  /** The default label shows unless the slot holds an element or non-blank text. */
  #syncLabel(): void {
    this.#label.hidden = this.#slot
      .assignedNodes({ flatten: true })
      .some(
        (node) =>
          node.nodeType === Node.ELEMENT_NODE ||
          (node.nodeType === Node.TEXT_NODE && (node as Text).data.trim() !== ""),
      );
  }

  /** GET the stored answer as JSON. */
  #get(attempt: Attempt): Promise<Response> {
    return this.#request(this.#storedUrl(), attempt, {
      method: "GET",
      headers: { Accept: "application/json" },
    });
  }

  /**
   * Ask the server to cancel the answer's run, on a signal of its own, so that
   * nothing the element does next takes it back. Best-effort: a refusal or a
   * fault leaves the run to its own end, and neither is reported.
   */
  #cancelRun(): void {
    const answer = this.#storedUrl();
    if (this.#cancels.has(answer)) {
      return;
    }
    this.#cut.add(answer);
    const url = `${this.#answerUrl()}cancel/`;
    const body = JSON.stringify({ subject: this.#subject() });
    const ask = async (signal: AbortSignal): Promise<void> => {
      try {
        const headers = { Accept: "application/json", "Content-Type": "application/json" };
        await this.#request(url, { signal }, { method: "POST", headers, body });
      } catch {
        // Best-effort; see above.
      }
    };
    const answered = inTime(new AbortController().signal, ask, undefined);
    this.#cancels.set(
      answer,
      answered.then(() => void this.#cancels.delete(answer)),
    );
  }

  #subject(): string {
    return this.getAttribute("subject") ?? "";
  }

  #base(): string {
    const src = this.getAttribute("src") ?? "";
    return src.endsWith("/") ? src : `${src}/`;
  }

  #answerUrl(): string {
    return `${this.#base()}answers/${encodeURIComponent(this.getAttribute("skill") ?? "")}/`;
  }

  /** The stored answer's URL, which also names the answer: its mount, skill and subject. */
  #storedUrl(): string {
    return `${this.#answerUrl()}?subject=${encodeURIComponent(this.#subject())}`;
  }

  /** `fetch` with the host's headers laid under the request's own, its cookie policy and the given signal. */
  async #request(
    url: string,
    { signal }: Pick<Attempt, "signal">,
    init: RequestInit,
  ): Promise<Response> {
    const own = { ...this.headers, ...((await this.getHeaders?.()) ?? {}) };
    signal.throwIfAborted();
    warnOnCrossOriginCredentials(url, Object.keys(own).sort(), this.trustedOrigins, this.#warned);
    const headers = new Headers(own);
    new Headers(init.headers).forEach((value, name) => {
      headers.set(name, value);
    });
    const request = { ...init, headers, signal };
    return fetch(url, withCredentials(request, this.credentials ?? undefined));
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "ag-ui-answer": AgUiAnswer;
  }
}
