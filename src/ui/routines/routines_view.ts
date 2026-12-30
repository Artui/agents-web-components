import { ICON_PLUS } from "../../constants.js";
import { PollClock, type PollWait } from "../../core/poll_clock.js";
import { fillUiString } from "../fill_ui_string.js";
import { nearestLocale } from "../nearest_locale.js";
import { headerButton } from "../shell/header_button.js";
import type { PanelView } from "../shell/panel_view.js";
import { editorButton } from "../skill_editor/editor_button.js";
import { footerEnd } from "../skill_editor/footer_end.js";
import { buildRoutineForm } from "./build_routine_form.js";
import { partElement } from "./part_element.js";
import { refusalInWords } from "./refusal_in_words.js";
import type {
  GrantableTool,
  Routine,
  RoutineDraft,
  RoutineRun,
  RoutinesClient,
  RoutinesRefusal,
} from "./routines_client.js";
import type { RoutinesStrings } from "./routines_strings.js";
import { scheduleInWords } from "./schedule_in_words.js";

/** What the routines view needs from the element that owns it. */
export interface RoutinesViewHost {
  /** The full-panel view the routines draw into. */
  readonly view: PanelView;
  /** The element whose light-DOM children may fill the form's named slots, and whose language is drawn in. */
  readonly element: HTMLElement;
  readonly strings: () => RoutinesStrings;
  /** The prompt and a name the conversation on screen suggests, or `null` when it has none. */
  readonly fromConversation: () => { readonly prompt: string; readonly name: string } | null;
  /** Leave the view for a thread a routine ran in. */
  readonly onOpenThread: (threadId: string) => void;
  /** Leave the view for the conversation. */
  readonly onClose: () => void;
  /** The wait before a running firing's routine is asked again; five seconds when not given. */
  readonly wait?: PollWait;
}

/**
 * The caller's routines, drawn into a {@link PanelView}: each with its
 * name, the first line it asks, its schedule in words, next run and last result, Pause or Resume, Run now and,
 * when the server says it can, Delete, and a form to create or edit one.
 *
 * A firing still running is asked after every few seconds until it settles,
 * never while the tab is hidden or once the view has closed.
 *
 * The server owns every rule; a refusal is shown as it was worded, unless the
 * host has a string for its code. A
 * generation number drops any answer that lands after the view was reset or
 * reopened, so a slow list for one principal never paints for the next.
 */
export class RoutinesView {
  readonly #host: RoutinesViewHost;
  #routines: readonly Routine[] = [];
  #grantable: readonly GrantableTool[] = [];
  #canDelete = false;
  #last = new Map<string, RoutineRun | null>();
  /** The row whose Delete question is open, at most one. */
  #asking: string | null = null;
  #sending = new Set<string>();
  /** What a refused delete said, kept on its row until the question is asked again. */
  #refused = new Map<string, string>();
  /** The rows drawn last, so an answer about one row redraws that row alone. */
  #rows = new Map<string, HTMLElement>();
  #question: HTMLElement | null = null;
  #add: HTMLElement | null = null;
  readonly #wait: PollWait;
  /** Cancels the wait before the next round of asking, while there is one. */
  #poll: (() => void) | null = null;
  /** Whether a round of asking is out, so a slow one is not overtaken by the next. */
  #asked = false;
  readonly #shown = (): void => this.#visibility();
  #screen: "closed" | "list" | "edit" = "closed";
  #generation = 0;
  #client: RoutinesClient | null = null;
  /** Whether the list arrived, so a redraw never paints an empty list over one in flight or a failure. */
  #loaded = false;

  constructor(host: RoutinesViewHost) {
    this.#host = host;
    this.#wait = host.wait ?? new PollClock().wait;
  }

  /** Whether the view is showing. */
  get isOpen(): boolean {
    return this.#screen !== "closed";
  }

  /** Whether the view shows its first screen (the list), with nothing to step back to inside it. */
  get atRoot(): boolean {
    return this.#screen !== "edit";
  }

  /** The conversation the host reads may have changed: redraw the list if it shows, so its offer follows. */
  refresh(): void {
    if (this.#screen === "list" && this.#loaded) {
      this.#drawList();
    }
  }

  /** Open on the list, loaded fresh through `client`. */
  open(client: RoutinesClient): void {
    this.#begin(client);
    void this.#loadList(false);
  }

  /** Open on a new routine's form, its prompt and name taken from the conversation. */
  openFromConversation(client: RoutinesClient): void {
    this.#begin(client);
    void this.#loadList(true);
  }

  /** Step back: from the form to the list, from the list to the conversation. */
  back(): void {
    if (this.#screen === "edit") {
      this.#screen = "list";
      this.#drawList();
      return;
    }
    this.#host.onClose();
  }

  /** Forget everything the view held and stop any answer in flight. */
  reset(): void {
    this.#generation += 1;
    this.#stopPolling();
    this.#asked = false;
    this.#routines = [];
    this.#grantable = [];
    this.#canDelete = false;
    this.#last = new Map();
    this.#asking = null;
    this.#sending = new Set();
    this.#refused = new Map();
    this.#rows = new Map();
    this.#question = null;
    this.#client = null;
    this.#loaded = false;
    this.#screen = "closed";
  }

  #begin(client: RoutinesClient): void {
    this.reset();
    this.#client = client;
    this.#screen = "list";
  }

  async #loadList(fromConversation: boolean): Promise<void> {
    const generation = this.#generation;
    const client = this.#client as RoutinesClient;
    const result = await client.list();
    if (generation !== this.#generation) {
      return;
    }
    if (!result.ok) {
      const strings = this.#host.strings();
      const line = partElement("p", "skill-editor-unavailable", "routine-unavailable");
      line.setAttribute("role", "alert");
      line.textContent = strings.routinesUnavailable;
      this.#host.view.show({ title: strings.routines, body: [line] });
      return;
    }
    this.#routines = result.value.routines;
    this.#grantable = result.value.grantable;
    this.#canDelete = result.value.canDelete;
    this.#loaded = true;
    const seed = fromConversation ? this.#host.fromConversation() : null;
    if (seed === null) {
      this.#drawList();
    } else {
      this.#edit(null, seed);
    }
    for (const routine of this.#routines) {
      void client.runs(routine.id).then((runs) => {
        if (generation !== this.#generation || !runs.ok) {
          return;
        }
        this.#last.set(routine.id, runs.value[0] ?? null);
        this.#redrawRow(routine.id);
        this.#startPolling();
      });
    }
  }

  #drawList(): void {
    const strings = this.#host.strings();
    const refocus = this.#questionFocused();
    const add = headerButton("new-routine", strings.newRoutine, ICON_PLUS);
    add.addEventListener("click", () => this.#edit(null, null));
    this.#add = add;
    this.#rows = new Map();
    this.#question = null;
    const footer: HTMLElement[] = [];
    if (this.#host.fromConversation() !== null) {
      const make = editorButton("make-routine", strings.makeRoutine, "block");
      make.addEventListener("click", () => this.#edit(null, this.#host.fromConversation()));
      footer.push(make);
    }
    if (this.#routines.length === 0) {
      const wrap = partElement("div", "skill-empty", "routine-empty");
      const heading = document.createElement("h3");
      heading.textContent = strings.noRoutines;
      const text = document.createElement("p");
      text.textContent = strings.noRoutinesBody;
      wrap.append(heading, text);
      this.#host.view.show({ title: strings.routines, actions: [add], body: [wrap], footer });
      return;
    }
    const rows = partElement("div", "skill-rows", "routine-rows");
    for (const routine of this.#routines) {
      rows.append(this.#row(routine));
    }
    this.#host.view.show({
      title: strings.routines,
      sub: String(this.#routines.length),
      actions: [add],
      body: [rows],
      footer,
    });
    if (refocus) {
      this.#focusQuestion();
    }
  }

  /** Draw one row again in place, so an answer about it leaves the others, and focus, alone. */
  #redrawRow(id: string): void {
    const drawn = this.#rows.get(id);
    const routine = this.#routines.find((each) => each.id === id);
    if (this.#screen !== "list" || drawn === undefined || routine === undefined) {
      return;
    }
    const refocus = this.#questionFocused();
    drawn.replaceWith(this.#row(routine));
    if (refocus) {
      this.#focusQuestion();
    }
  }

  #focusQuestion(): void {
    this.#question?.focus();
  }

  #focusDelete(id: string): void {
    this.#rows.get(id)?.querySelector<HTMLElement>('[part~="routine-delete"]')?.focus();
  }

  #questionFocused(): boolean {
    const question = this.#question;
    if (question === null) {
      return false;
    }
    const root = question.getRootNode() as Document | ShadowRoot;
    return question.contains(root.activeElement);
  }

  #row(routine: Routine): HTMLElement {
    const strings = this.#host.strings();
    const row = document.createElement("div");
    row.className = routine.enabled
      ? "skill-row routine-row"
      : "skill-row routine-row skill-row--off";
    row.setAttribute("part", routine.enabled ? "routine-row" : "routine-row routine-row-paused");
    row.dataset["routineId"] = routine.id;
    const open = partElement("button", "skill-row-open", "routine-row-button");
    open.type = "button";
    const name = partElement(
      "span",
      "skill-row-name routine-row-name",
      "routine-name",
      routine.name,
    );
    open.append(name);
    const asked = (routine.prompt.trim().split("\n", 1)[0] as string).trim();
    if (asked !== "") {
      const question = partElement("span", "routine-question", "routine-question", asked);
      open.append(question);
    }
    const schedule = partElement("span", "skill-row-desc routine-schedule", "routine-schedule");
    const locale = nearestLocale(this.#host.element);
    schedule.textContent = scheduleInWords(routine.schedule, routine.timezone, strings, locale);
    const next = partElement(
      "span",
      "routine-next",
      "routine-next",
      nextInWords(routine, strings, locale),
    );
    const meta = partElement("span", "skill-row-meta", "routine-meta");
    meta.append(next);
    open.append(schedule, meta);
    open.addEventListener("click", () => this.#edit(routine, null));

    const last = this.#last.get(routine.id);
    const lastText = lastInWords(routine, last, strings, locale);
    const threadId = routine.canOpenThread ? (last?.threadId ?? routine.lastThreadId) : null;
    const failed = last?.state === "finished" && last.outcome === "error";
    const result = partElement(
      threadId === null ? "span" : "button",
      "routine-last",
      failed ? "routine-last routine-last-failed" : "routine-last",
      lastText,
    );
    result.toggleAttribute("data-failed", failed);
    if (result instanceof HTMLButtonElement && threadId !== null) {
      result.type = "button";
      result.addEventListener("click", () => this.#host.onOpenThread(threadId));
    }

    const toggle = editorButton(
      "routine-toggle",
      routine.enabled ? strings.pause : strings.resume,
      "ghost",
    );
    toggle.addEventListener("click", () => {
      void this.#setEnabled(routine, !routine.enabled);
    });
    const run = editorButton("routine-run", strings.runNow, "ghost");
    run.addEventListener("click", () => {
      void this.#runNow(routine);
    });
    const actions = partElement("div", "routine-actions", "routine-actions");
    const buttons = partElement("div", "routine-buttons", "routine-buttons");
    buttons.append(toggle, run);
    actions.append(result, buttons);
    row.append(open, actions);
    if (this.#canDelete) {
      this.#deleteControls(routine, row, buttons);
    }
    this.#rows.set(routine.id, row);
    return row;
  }

  /** Delete on the row, the question it asks first, and what a refusal said. */
  #deleteControls(routine: Routine, row: HTMLElement, buttons: HTMLElement): void {
    const strings = this.#host.strings();
    const remove = editorButton("routine-delete", strings.routineDelete, "ghost");
    remove.setAttribute("aria-expanded", String(this.#asking === routine.id));
    remove.addEventListener("click", () => this.#ask(routine.id));
    buttons.append(remove);
    const sending = this.#sending.has(routine.id);
    if (this.#asking === routine.id) {
      row.append(this.#deleteQuestion(routine, sending));
    }
    const said = sending ? strings.routineDeleting : this.#refused.get(routine.id);
    if (said !== undefined) {
      const status = partElement(
        "p",
        "routine-delete-status",
        sending ? "routine-delete-status" : "routine-delete-status routine-delete-status-failed",
        said,
      );
      status.setAttribute("role", sending ? "status" : "alert");
      status.toggleAttribute("data-failed", !sending);
      row.append(status);
    }
  }

  #deleteQuestion(routine: Routine, sending: boolean): HTMLElement {
    const strings = this.#host.strings();
    const question = partElement(
      "div",
      "routine-confirm routine-delete-question",
      "routine-delete-question",
    );
    question.setAttribute("role", "group");
    // One question is open at a time, so these ids are unique in the root.
    question.setAttribute("aria-labelledby", "routine-delete-prompt");
    question.setAttribute("aria-describedby", "routine-delete-kept");
    question.tabIndex = -1;
    const line = (id: string, text: string): HTMLElement => {
      const said = partElement("p", "", id, text);
      said.id = id;
      return said;
    };
    const prompt = line(
      "routine-delete-prompt",
      fillUiString(strings.routineDeletePrompt, { name: routine.name }),
    );
    const kept = line("routine-delete-kept", strings.routineDeleteKept);
    const agree = editorButton("routine-delete-agree", strings.routineDelete, "danger");
    const cancel = editorButton("routine-delete-cancel", strings.cancel, "ghost");
    for (const each of [agree, cancel]) {
      each.setAttribute("aria-disabled", String(sending));
    }
    question.append(prompt, kept, agree, cancel);
    agree.addEventListener("click", () => {
      void this.#delete(routine);
    });
    cancel.addEventListener("click", () => this.#leave(routine.id));
    question.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        // The view's own Escape would step back out of the list.
        event.stopPropagation();
        event.preventDefault();
        this.#leave(routine.id);
      }
    });
    this.#question = question;
    return question;
  }

  /** Open a row's question, taking focus itself so a key still held down cannot answer it. */
  #ask(id: string): void {
    if (this.#asking !== null && this.#sending.has(this.#asking)) {
      return;
    }
    const before = this.#asking;
    this.#asking = id;
    this.#refused.delete(id);
    if (before !== null) {
      this.#redrawRow(before);
    }
    this.#redrawRow(id);
    this.#focusQuestion();
  }

  /** Close the question, unless its answer was sent: what was sent cannot be taken back. */
  #leave(id: string): void {
    if (this.#sending.has(id)) {
      return;
    }
    this.#asking = null;
    this.#redrawRow(id);
    this.#focusDelete(id);
  }

  async #delete(routine: Routine): Promise<void> {
    if (this.#sending.has(routine.id)) {
      return;
    }
    const client = this.#client as RoutinesClient;
    const generation = this.#generation;
    this.#sending.add(routine.id);
    this.#redrawRow(routine.id);
    const result = await client.delete(routine.id);
    if (generation !== this.#generation) {
      return;
    }
    this.#sending.delete(routine.id);
    this.#asking = null;
    const strings = this.#host.strings();
    if (!result.ok) {
      const said = refusalInWords(result, strings, strings.routineDeleteFailed);
      this.#refused.set(routine.id, said);
      this.#redrawRow(routine.id);
      this.#focusDelete(routine.id);
      return;
    }
    const at = this.#routines.findIndex((each) => each.id === routine.id);
    this.#routines = this.#routines.filter((each) => each.id !== routine.id);
    this.#last.delete(routine.id);
    this.#refused.delete(routine.id);
    if (this.#screen !== "list") {
      return;
    }
    this.#drawList();
    const next = this.#routines[Math.min(at, this.#routines.length - 1)];
    const landing = next === undefined ? null : this.#rows.get(next.id);
    (landing?.querySelector<HTMLElement>(".skill-row-open") ?? this.#add)?.focus();
    this.#host.view.announce(fillUiString(strings.routineDeleted, { name: routine.name }));
  }

  #edit(routine: Routine | null, seed: { readonly prompt: string; readonly name: string } | null) {
    const strings = this.#host.strings();
    this.#screen = "edit";
    const tools = this.#tools(routine);
    const draft: RoutineDraft =
      routine === null
        ? {
            name: seed?.name ?? "",
            prompt: seed?.prompt ?? "",
            schedule: { kind: "weekly", weekdays: [0, 1, 2, 3, 4], at: "09:00" },
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            enabled: true,
            preapprovedTools: [],
            confirmDestructive: [],
          }
        : {
            name: routine.name,
            prompt: routine.prompt,
            schedule: routine.schedule,
            timezone: routine.timezone,
            enabled: routine.enabled,
            preapprovedTools: routine.preapprovedTools.map((tool) => tool.name),
            confirmDestructive: routine.preapprovedTools
              .filter((tool) => tool.destructive)
              .map((tool) => tool.name),
          };
    const save = editorButton(
      "routine-save",
      routine === null ? strings.create : strings.save,
      "primary",
    );
    const form = buildRoutineForm(draft, tools, strings, () => save.click(), this.#host.element);
    const cancel = editorButton("routine-cancel", strings.cancel, "ghost");
    cancel.addEventListener("click", () => this.back());
    save.addEventListener("click", () => {
      void this.#save(routine, form.read(), (refusal) => {
        const said = refusalInWords(refusal, strings, strings.routineSaveFailed);
        form.showError(said, refusal.field);
      });
    });
    this.#host.view.show({
      title: routine === null ? strings.newRoutineTitle : strings.editRoutineTitle,
      ...(routine === null ? {} : { sub: routine.name }),
      body: [form.form],
      footer: [footerEnd(cancel, save)],
    });
  }

  /**
   * The tools a grant changes: the mount's gated ones (granting one that asks no
   * one changes nothing), and every tool the routine holds, so it can be taken away.
   */
  #tools(routine: Routine | null): GrantableTool[] {
    const flags = new Map<string, boolean>();
    const gated = this.#grantable.filter((tool) => tool.destructive);
    for (const tool of [...gated, ...(routine?.preapprovedTools ?? [])]) {
      flags.set(tool.name, (flags.get(tool.name) ?? false) || tool.destructive);
    }
    return [...flags].map(([name, destructive]) => ({ name, destructive }));
  }

  async #save(
    routine: Routine | null,
    draft: RoutineDraft,
    refused: (refusal: RoutinesRefusal) => void,
  ): Promise<void> {
    const client = this.#client as RoutinesClient;
    const generation = this.#generation;
    const result =
      routine === null ? await client.create(draft) : await client.update(routine.id, draft);
    if (generation !== this.#generation) {
      return;
    }
    if (!result.ok) {
      refused(result);
      return;
    }
    this.#landed(result.value, this.#host.strings().routineSaved);
  }

  async #setEnabled(routine: Routine, enabled: boolean): Promise<void> {
    const client = this.#client as RoutinesClient;
    const generation = this.#generation;
    const result = await client.setEnabled(routine.id, enabled);
    if (generation !== this.#generation) {
      return;
    }
    const strings = this.#host.strings();
    if (!result.ok) {
      this.#host.view.announce(refusalInWords(result, strings, strings.routineSaveFailed));
      return;
    }
    this.#landed(
      result.value,
      enabled ? strings.routineResumedStatus : strings.routinePausedStatus,
      false,
    );
  }

  async #runNow(routine: Routine): Promise<void> {
    const client = this.#client as RoutinesClient;
    const generation = this.#generation;
    const result = await client.runNow(routine.id);
    if (generation !== this.#generation) {
      return;
    }
    const strings = this.#host.strings();
    if (!result.ok) {
      this.#host.view.announce(refusalInWords(result, strings, strings.routineSaveFailed));
      return;
    }
    this.#last.set(routine.id, {
      threadId: result.value,
      state: "pending",
      outcome: null,
      startedAt: null,
      finishedAt: null,
    });
    this.#redrawRow(routine.id);
    this.#startPolling();
    this.#host.view.announce(fillUiString(strings.routineStarted, { name: routine.name }));
  }

  #pending(): string[] {
    return [...this.#last].flatMap(([id, run]) => (run?.state === "pending" ? [id] : []));
  }

  /** Whether there is a firing to ask after, in a view still on the page. */
  #watching(): boolean {
    return this.#pending().length > 0 && this.#host.view.element.isConnected;
  }

  /** Ask every few seconds while a firing runs and the tab shows; listen for it showing again. */
  #startPolling(): void {
    if (!this.#watching()) {
      this.#stopPolling();
      return;
    }
    document.addEventListener("visibilitychange", this.#shown);
    if (this.#poll === null && !document.hidden) {
      this.#poll = this.#wait(() => {
        this.#poll = null;
        void this.#askAgain();
        this.#startPolling();
      });
    }
  }

  #pausePolling(): void {
    this.#poll?.();
    this.#poll = null;
  }

  #stopPolling(): void {
    this.#pausePolling();
    document.removeEventListener("visibilitychange", this.#shown);
  }

  /** Hidden, stop asking; shown again, ask at once, then every few seconds while one runs. */
  #visibility(): void {
    if (document.hidden) {
      this.#pausePolling();
      return;
    }
    void this.#askAgain();
    this.#startPolling();
  }

  /** Ask each running firing's routine for its firings, and settle on the one it was. */
  async #askAgain(): Promise<void> {
    const pending = this.#pending();
    if (!this.#watching()) {
      this.#stopPolling();
      return;
    }
    if (this.#asked) {
      return;
    }
    this.#asked = true;
    const client = this.#client as RoutinesClient;
    const generation = this.#generation;
    await Promise.all(
      pending.map(async (id) => {
        const runs = await client.runs(id);
        const was = this.#last.get(id);
        // A routine deleted while it was asked is no longer in the map.
        if (generation !== this.#generation || !runs.ok || !was) {
          return;
        }
        // Run now's firing by its thread: a first answer may not list it yet.
        const now =
          was.threadId === null
            ? runs.value[0]
            : runs.value.find((run) => run.threadId === was.threadId);
        if (now !== undefined) {
          this.#last.set(id, now);
          this.#redrawRow(id);
          // Only a pending row is asked after, so a settled answer is the end of its run.
          if (now.state !== "pending") {
            this.#settled(id, now);
          }
        }
      }),
    );
    if (generation !== this.#generation) {
      return;
    }
    this.#asked = false;
    if (this.#pending().length === 0) {
      this.#stopPolling();
    }
  }

  /** Say how a firing Run now started ended, in the status line that said it was running. */
  #settled(id: string, run: RoutineRun): void {
    const strings = this.#host.strings();
    // A run is kept only for a routine in the list, so the lookup always finds it.
    const routine = this.#routines.find((each) => each.id === id) as Routine;
    const state = stateInWords(routine, run, strings);
    this.#host.view.announce(fillUiString(strings.routineSettled, { name: routine.name, state }));
  }

  /** A write the server accepted: the list takes its answer; a toggle never leaves an open form. */
  #landed(saved: Routine, template: string, leaveForm = true): void {
    const known = this.#routines.some((routine) => routine.id === saved.id);
    this.#routines = known
      ? this.#routines.map((routine) => (routine.id === saved.id ? saved : routine))
      : [saved, ...this.#routines];
    if (leaveForm) {
      this.#screen = "list";
    }
    if (this.#screen === "list") {
      this.#drawList();
    }
    this.#host.view.announce(fillUiString(template, { name: saved.name }));
  }
}

/** The next firing in the viewer's time, saying so when the routine keeps another zone. */
function nextInWords(routine: Routine, strings: RoutinesStrings, locale: string): string {
  if (!routine.enabled || routine.nextFireAt === null) {
    return routine.pausedReason === ""
      ? strings.routinePaused
      : fillUiString(strings.routinePausedBecause, { reason: routine.pausedReason });
  }
  const time = new Intl.DateTimeFormat(locale, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(routine.nextFireAt));
  const viewer = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const template = routine.timezone === viewer ? strings.routineNext : strings.routineNextYours;
  return fillUiString(template, { time });
}

function lastInWords(
  routine: Routine,
  last: RoutineRun | null | undefined,
  strings: RoutinesStrings,
  locale: string,
): string {
  const text = stateInWords(routine, last, strings);
  const started = last?.startedAt ?? null;
  if (started === null) {
    return text;
  }
  const time = new Intl.DateTimeFormat(locale, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(started));
  return fillUiString(strings.routineLastAt, { state: text, time });
}

function stateInWords(
  routine: Routine,
  last: RoutineRun | null | undefined,
  strings: RoutinesStrings,
): string {
  const state = last?.state ?? null;
  if (state === "pending") {
    return strings.routineLastPending;
  }
  if (state === "lapsed") {
    return strings.routineLastLapsed;
  }
  if (state === "finished") {
    return outcomeInWords(last?.outcome ?? null, strings);
  }
  return (last ?? null) === null && routine.lastThreadId === null
    ? strings.routineLastNever
    : strings.routineLastUnknown;
}

/** How a finished firing ended; an outcome that is absent or unknown reads as finished. */
function outcomeInWords(outcome: string | null, strings: RoutinesStrings): string {
  switch (outcome) {
    case "error":
      return strings.routineLastFailed;
    case "cancelled":
      return strings.routineLastCancelled;
    case "timed_out":
      return strings.routineLastTimedOut;
    case "waiting":
      return strings.routineLastWaiting;
    default:
      return strings.routineLastFinished;
  }
}
