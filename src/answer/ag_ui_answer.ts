import { warnOnCrossOriginCredentials, withCredentials } from "../core/utils.js";
import type { MaybeAsync } from "../core/when_ready.js";
import { renderMarkdown } from "../ui/transcript/render_markdown.js";
import { DEFAULT_ANSWER_STRINGS } from "./answer_strings.js";
import { ANSWER_STYLES } from "./answer_styles.js";
import { readAnswerStream } from "./read_answer_stream.js";
import type { AnswerState, AnswerStrings, AnswerStringsInput } from "./types.js";

/** One fetch of an answer: its place in line, and the signal that cancels it. */
interface Attempt {
  readonly id: number;
  readonly signal: AbortSignal;
}

/** The JSON a django-ag-ui answers mount answers with: a stored answer, a running one, or a 409. */
interface AnswerBody {
  readonly status?: unknown;
  readonly text?: unknown;
  readonly thread_id?: unknown;
  /** Whether this reader may regenerate; a 409 carries none, read as allowed. */
  readonly can_regenerate?: unknown;
  /** Whether a shared run's tool call failed; read by a page that cares, never drawn here. */
  readonly degraded?: unknown;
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
 * It sends no tools, messages or context, and never `version`: the server
 * resolves the version itself, so a change of `version` (or of `src`,
 * `skill` or `subject`) only discards the answer shown, and the next open
 * asks again. The answer is drawn by the chat's sanitising markdown renderer.
 */
export class AgUiAnswer extends HTMLElement {
  static readonly observedAttributes = ["src", "skill", "subject", "version"];

  /** Static request headers, sent with every request. */
  headers: Record<string, string> = {};
  /** Live request headers, read per request and laid over {@link headers} (CSRF, a rotating token). */
  getHeaders: (() => MaybeAsync<Record<string, string>>) | null = null;
  /** The cookie policy, as `fetch`'s own `credentials`; unset keeps the browser default. */
  credentials: RequestCredentials | null = null;
  /** Origins besides the page's that may receive the headers without a console notice. */
  trustedOrigins: readonly string[] = [];

  readonly #trigger: HTMLButtonElement;
  readonly #label: HTMLSpanElement;
  readonly #slot: HTMLSlotElement;
  readonly #panel: HTMLDivElement;
  readonly #body: HTMLDivElement;
  readonly #status: HTMLParagraphElement;
  readonly #regenerate: HTMLButtonElement;
  readonly #warned = new Set<string>();
  #strings: AnswerStrings = DEFAULT_ANSWER_STRINGS;
  #state: AnswerState = "idle";
  #canRegenerate = true;
  #attempt = 0;
  #abort: AbortController | null = null;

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
    this.#trigger.addEventListener("click", () => this.#toggle());
    this.#panel = document.createElement("div");
    this.#panel.className = "panel";
    this.#panel.id = "panel";
    this.#panel.setAttribute("part", "panel");
    this.#panel.hidden = true;
    this.#body = document.createElement("div");
    this.#body.className = "body";
    this.#body.setAttribute("part", "body");
    this.#status = document.createElement("p");
    this.#status.className = "status";
    this.#status.setAttribute("part", "status");
    this.#status.setAttribute("role", "status");
    this.#regenerate = document.createElement("button");
    this.#regenerate.type = "button";
    this.#regenerate.className = "regenerate";
    this.#regenerate.setAttribute("part", "regenerate");
    this.#regenerate.addEventListener("click", () => this.#regenerateAnswer());
    this.#panel.append(this.#body, this.#status, this.#regenerate);
    root.append(this.#trigger, this.#panel);
    this.#draw();
  }

  /** Where the answer stands. */
  get state(): AnswerState {
    return this.#state;
  }

  /** Whether the answer's panel is showing. */
  get open(): boolean {
    return !this.#panel.hidden;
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
    this.#syncLabel();
  }

  attributeChangedCallback(_name: string, old: string | null, value: string | null): void {
    if (old !== value) {
      this.#discard();
    }
  }

  #toggle(): void {
    const opening = this.#panel.hidden;
    this.#panel.hidden = !opening;
    this.#trigger.setAttribute("aria-expanded", String(opening));
    if (opening && (this.#state === "idle" || this.#state === "failed")) {
      void this.#load(this.#begin("loading"));
    }
  }

  #regenerateAnswer(): void {
    if (this.#state === "done") {
      void this.#post(true, this.#begin("generating"));
    }
  }

  /** Drop the answer shown and anything in flight, and close: the next open asks again. */
  #discard(): void {
    this.#abort?.abort();
    this.#abort = null;
    this.#attempt += 1;
    this.#state = "idle";
    this.#body.replaceChildren();
    this.#panel.hidden = true;
    this.#trigger.setAttribute("aria-expanded", "false");
    this.#draw();
  }

  #begin(state: AnswerState): Attempt {
    this.#abort?.abort();
    this.#abort = new AbortController();
    this.#attempt += 1;
    this.#state = state;
    this.#draw();
    return { id: this.#attempt, signal: this.#abort.signal };
  }

  #current(attempt: Attempt): boolean {
    return attempt.id === this.#attempt;
  }

  async #load(attempt: Attempt): Promise<void> {
    this.#canRegenerate = true;
    try {
      const subject = encodeURIComponent(this.#subject());
      const response = await this.#request(`${this.#answerUrl()}?subject=${subject}`, attempt, {
        method: "GET",
        headers: { Accept: "application/json" },
      });
      if (response.status === 404) {
        await this.#post(false, attempt);
      } else {
        await this.#settle(response, attempt);
      }
    } catch {
      this.#fail(attempt);
    }
  }

  async #post(regenerate: boolean, attempt: Attempt): Promise<void> {
    try {
      if (!this.#current(attempt)) {
        return;
      }
      this.#state = "generating";
      this.#draw();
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
        await this.#stream(() => Promise.resolve(response), attempt);
      } else {
        await this.#settle(response, attempt);
      }
    } catch {
      this.#fail(attempt);
    }
  }

  /** A JSON answer: show a stored one, follow a running one (a `200 running`, or a POST's `409`). */
  async #settle(response: Response, attempt: Attempt): Promise<void> {
    if (!response.ok && response.status !== 409) {
      throw new Error(`answer request failed: ${response.status}`);
    }
    const body = (await response.json()) as AnswerBody;
    if (this.#current(attempt)) {
      this.#canRegenerate = body.can_regenerate !== false;
    }
    if (body.status === "done" && typeof body.text === "string") {
      this.#show(body.text, attempt);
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
    await this.#stream(
      () =>
        this.#request(eventsUrl, attempt, {
          method: "GET",
          headers: { Accept: "text/event-stream" },
        }),
      attempt,
    );
  }

  async #stream(response: () => Promise<Response>, attempt: Attempt): Promise<void> {
    const text = await readAnswerStream(response, (partial) => {
      if (this.#current(attempt)) {
        this.#body.innerHTML = renderMarkdown(partial);
      }
    });
    this.#show(text, attempt);
  }

  #show(text: string, attempt: Attempt): void {
    if (this.#current(attempt)) {
      this.#state = "done";
      this.#body.innerHTML = renderMarkdown(text);
      this.#draw();
    }
  }

  #fail(attempt: Attempt): void {
    if (this.#current(attempt)) {
      this.#state = "failed";
      this.#body.replaceChildren();
      this.#draw();
    }
  }

  #draw(): void {
    const state = this.#state;
    this.#label.textContent = this.#strings.open;
    this.#regenerate.textContent = this.#strings.regenerate;
    this.#regenerate.hidden = state !== "done" || !this.#canRegenerate;
    this.#panel.dataset["state"] = state;
    this.#panel.setAttribute("aria-busy", String(state === "loading" || state === "generating"));
    const status =
      state === "loading"
        ? this.#strings.loading
        : state === "generating"
          ? this.#strings.generating
          : state === "failed"
            ? this.#strings.failed
            : "";
    this.#status.textContent = status;
    this.#status.hidden = status === "";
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

  /** `fetch` with the host's headers laid under the request's own, its cookie policy and the attempt's signal. */
  async #request(url: string, attempt: Attempt, init: RequestInit): Promise<Response> {
    const own = { ...this.headers, ...((await this.getHeaders?.()) ?? {}) };
    warnOnCrossOriginCredentials(url, Object.keys(own).sort(), this.trustedOrigins, this.#warned);
    const headers = new Headers(own);
    new Headers(init.headers).forEach((value, name) => {
      headers.set(name, value);
    });
    const request = { ...init, headers, signal: attempt.signal };
    return fetch(url, withCredentials(request, this.credentials ?? undefined));
  }
}
