import { ICON_PLUS, ROUTINES_CHANGE_EVENT } from "../../constants.js";
import type {
  RoutinesChange,
  RoutinesChangeDetail,
} from "../../core/events/routines_change_detail.js";
import { ListReads } from "../../core/list_reads.js";
import { PollClock, type PollWait } from "../../core/poll_clock.js";
import { RowWrites } from "../busy/row_writes.js";
import type { WriteButton } from "../busy/write_button.js";
import { fillUiString } from "../fill_ui_string.js";
import { nearestLocale } from "../nearest_locale.js";
import { headerButton } from "../shell/header_button.js";
import type { PanelScreen, PanelView } from "../shell/panel_view.js";
import { editorButton } from "../skill_editor/editor_button.js";
import { footerEnd } from "../skill_editor/footer_end.js";
import { holdFields } from "../skill_editor/hold_fields.js";
import type { UiStrings } from "../ui_strings.js";
import { buildRoutineForm, type RoutineForm } from "./build_routine_form.js";
import { partElement } from "./part_element.js";
import { refusalInWords } from "./refusal_in_words.js";
import type {
  GrantableTool,
  Routine,
  RoutineDraft,
  RoutineList,
  RoutineRun,
  RoutinesClient,
  RoutinesRefusal,
  RoutinesResult,
} from "./routines_client.js";
import type { RoutinesStrings } from "./routines_strings.js";
import { scheduleInWords } from "./schedule_in_words.js";

/** What a routine's row and its form write. */
type RoutineWrite = "toggle" | "run" | "delete" | "save";

/** What the routines view needs from the element that owns it. */
export interface RoutinesViewHost {
  /** The full-panel view the routines draw into. */
  readonly view: PanelView;
  /** The element whose light-DOM children may fill the form's named slots, and whose language is drawn in. */
  readonly element: HTMLElement;
  readonly strings: () => RoutinesStrings & Pick<UiStrings, "tryAgain">;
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
 *
 * Each write the server kept is told to the page as {@link ROUTINES_CHANGE_EVENT}
 * from the panel, so it is heard on whichever element owns the view.
 */
export class RoutinesView {
  readonly #host: RoutinesViewHost;
  #routines: readonly Routine[] = [];
  #grantable: readonly GrantableTool[] | null = [];
  #canDelete = false;
  #last = new Map<string, RoutineRun | null>();
  /** The row whose Delete question is open, at most one. */
  #asking: string | null = null;
  #writes = new RowWrites<RoutineWrite>();
  /** The address of the routine whose form is on screen; `null` for a new one's, and without a form. */
  #editing: string | null = null;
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
  /** Whether the list is to be read once the person is back on it. */
  #owed = false;
  /** Whether the first list opens a new routine's form, filled from the conversation. */
  #seeding = false;
  readonly #reads = new ListReads<RoutinesResult<RoutineList>>(
    () => (this.#client as RoutinesClient).list(),
    (answer) => this.#take(answer),
  );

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
  redraw(): void {
    if (this.#screen === "list" && this.#loaded) {
      this.#drawList(true);
    }
  }

  /**
   * Read the list again and draw it in place. A read that fails leaves the list on screen as it
   * is. An open form stays, and the list is read on the way back to it: that settles at once.
   */
  refresh(): Promise<void> {
    if (this.#screen === "list") {
      return this.#reads.read();
    }
    this.#owed = this.#screen === "edit";
    return Promise.resolve();
  }

  /** Open on the list, loaded fresh through `client`. */
  open(client: RoutinesClient): void {
    this.#begin(client);
    void this.#reads.read();
  }

  /** Open on a new routine's form, its prompt and name taken from the conversation. */
  openFromConversation(client: RoutinesClient): void {
    this.#begin(client);
    this.#seeding = true;
    void this.#reads.read();
  }

  /** Step back: from the form to the list, from the list to the conversation. */
  back(): void {
    if (this.#screen === "edit") {
      this.#showList();
      return;
    }
    this.#host.onClose();
  }

  /**
   * Forget everything the view held and stop any answer in flight. What is being written stays known
   * for the next opening, unless it is for `another` person.
   */
  reset(another = false): void {
    this.#generation += 1;
    this.#reads.drop();
    this.#owed = false;
    this.#seeding = false;
    this.#stopPolling();
    this.#asked = false;
    this.#routines = [];
    this.#grantable = [];
    this.#canDelete = false;
    this.#last = new Map();
    this.#asking = null;
    this.#writes = this.#writes.left(another);
    this.#editing = null;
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
    const { routines, routinesLoading } = this.#host.strings();
    this.#host.view.load(routines, routinesLoading);
  }

  /** The list's newest answer. With a form open it is only kept, for the way back. */
  #take(answer: RoutinesResult<RoutineList>): void {
    if (!answer.ok) {
      this.#owed = this.#screen === "edit";
      if (!this.#loaded) {
        this.#drawUnavailable();
      }
      return;
    }
    this.#routines = answer.value.routines;
    this.#grantable = answer.value.grantable;
    this.#canDelete = answer.value.canDelete;
    this.#loaded = true;
    // A routine deleted elsewhere is asked after no more.
    this.#last = new Map([...this.#last].filter(([id]) => this.#listed(id) !== undefined));
    const seed = this.#seeding ? this.#host.fromConversation() : null;
    this.#seeding = false;
    if (seed !== null) {
      // A write refused while the list loaded was said there: the form opens by itself, so it keeps that.
      const { said } = this.#host.view;
      this.#edit(null, seed);
      this.#host.view.announce(said);
    } else if (this.#screen === "list") {
      this.#drawList(true);
    }
    const generation = this.#generation;
    const client = this.#client as RoutinesClient;
    for (const { id } of this.#routines) {
      void client.runs(id).then((runs) => {
        if (generation === this.#generation && runs.ok) {
          this.#heard(id, runs.value);
          this.#startPolling();
        }
      });
    }
  }

  /** What is known of the routine `id` by, whichever opening of the view wrote it. */
  #at(id: string): string {
    return (this.#client as RoutinesClient).item(id);
  }

  #deleting(id: string): boolean {
    return this.#writes.now(this.#at(id)) === "delete";
  }

  #listed(id: string): Routine | undefined {
    return this.#routines.find((each) => each.id === id);
  }

  /** The list in a form's place, read again if a refresh came while the form was open. */
  #showList(): void {
    this.#screen = "list";
    this.#editing = null;
    this.#drawList();
    if (this.#owed) {
      this.#owed = false;
      void this.#reads.read();
    }
  }

  /**
   * Send a write of `row`, and say whether its answer reaches the view that sent it (`here`). One
   * refused after a close is said from here, naming `name`, if the view is open again for the same
   * person.
   */
  async #send<T>(
    row: unknown,
    what: RoutineWrite,
    answer: Promise<RoutinesResult<T>>,
    name: string,
  ): Promise<{
    readonly result: RoutinesResult<T>;
    readonly here: boolean;
    readonly same: boolean;
  }> {
    const generation = this.#generation;
    // A reload(), and another person, start new ones.
    const writes = this.#writes;
    const result = await writes.send(row, what, answer);
    const here = generation === this.#generation;
    const same = writes === this.#writes;
    if (!result.ok && !here && same && this.isOpen) {
      const strings = this.#host.strings();
      const fallback = what === "delete" ? strings.routineDeleteFailed : strings.routineSaveFailed;
      this.#refusedElsewhere(name, refusalInWords(result, strings, fallback));
    }
    return { result, here, same };
  }

  /** Tell the page of a write that the server kept, whatever the view shows by now. */
  #tell(id: string, change: RoutinesChange): void {
    this.#host.view.element.dispatchEvent(
      new CustomEvent<RoutinesChangeDetail>(ROUTINES_CHANGE_EVENT, {
        detail: { id, change },
        bubbles: true,
        composed: true,
      }),
    );
  }

  #drawUnavailable(): void {
    const { routines, routinesUnavailable, tryAgain } = this.#host.strings();
    this.#host.view.fail(
      { title: routines, text: routinesUnavailable, part: "routine-unavailable", tryAgain },
      () => void this.#reads.read(),
    );
  }

  /** Draw the list: as a new screen, or `again`, in place of an older drawing of it. */
  #drawList(again = false): void {
    const strings = this.#host.strings();
    const { view } = this.#host;
    const show = (screen: PanelScreen): void => (again ? view.redraw(screen) : view.show(screen));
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
      show({ title: strings.routines, actions: [add], body: [wrap], footer });
      return;
    }
    const rows = partElement("div", "skill-rows", "routine-rows");
    for (const routine of this.#routines) {
      rows.append(this.#row(routine));
    }
    show({
      title: strings.routines,
      sub: String(this.#routines.length),
      actions: [add],
      body: [rows],
      footer,
    });
  }

  /** Draw one row again in place, so an answer about it leaves the others, and focus, alone. */
  #redrawRow(id: string): void {
    const drawn = this.#rows.get(id);
    const routine = this.#listed(id);
    if (this.#screen !== "list" || drawn === undefined || routine === undefined) {
      return;
    }
    this.#host.view.keepFocus(() => drawn.replaceWith(this.#row(routine)));
  }

  #focusDelete(id: string): void {
    this.#rows.get(id)?.querySelector<HTMLElement>('[part~="routine-delete"]')?.focus();
  }

  #row(routine: Routine): HTMLElement {
    const strings = this.#host.strings();
    const row = document.createElement("div");
    row.className = routine.enabled
      ? "skill-row routine-row"
      : "skill-row routine-row skill-row--off";
    row.setAttribute("part", routine.enabled ? "routine-row" : "routine-row routine-row-paused");
    row.dataset["routineId"] = routine.id;
    row.dataset["row"] = routine.id;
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
    const controls: WriteButton<RoutineWrite>[] = [
      { button: toggle, sends: "toggle" },
      { button: run, sends: "run" },
      ...(this.#canDelete ? this.#deleteControls(routine, row, buttons) : []),
    ];
    this.#writes.show(this.#at(routine.id), controls);
    this.#rows.set(routine.id, row);
    return row;
  }

  /** Delete on the row, the question it asks first, and what a refusal said. Gives the buttons of both. */
  #deleteControls(
    routine: Routine,
    row: HTMLElement,
    buttons: HTMLElement,
  ): WriteButton<RoutineWrite>[] {
    const strings = this.#host.strings();
    const remove = editorButton("routine-delete", strings.routineDelete, "ghost");
    remove.setAttribute("aria-expanded", String(this.#asking === routine.id));
    remove.addEventListener("click", () => this.#ask(routine.id));
    buttons.append(remove);
    const controls: WriteButton<RoutineWrite>[] = [{ button: remove, sends: null }];
    const sending = this.#deleting(routine.id);
    if (this.#asking === routine.id) {
      controls.push(...this.#deleteQuestion(routine, row));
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
    return controls;
  }

  #deleteQuestion(routine: Routine, row: HTMLElement): WriteButton<RoutineWrite>[] {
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
    row.append(question);
    return [
      { button: agree, sends: null },
      { button: cancel, sends: null, waitsFor: ["delete"] },
    ];
  }

  /** Open a row's question, taking focus itself so a key still held down cannot answer it. */
  #ask(id: string): void {
    if (this.#asking !== null && this.#deleting(this.#asking)) {
      return;
    }
    const before = this.#asking;
    this.#asking = id;
    this.#refused.delete(id);
    if (before !== null) {
      this.#redrawRow(before);
    }
    this.#redrawRow(id);
    this.#question?.focus();
  }

  /** Close the question, unless its answer was sent: what was sent cannot be taken back. */
  #leave(id: string): void {
    if (this.#deleting(id)) {
      return;
    }
    this.#asking = null;
    this.#redrawRow(id);
    this.#focusDelete(id);
  }

  async #delete(routine: Routine): Promise<void> {
    const client = this.#client as RoutinesClient;
    const write = client.delete(routine.id);
    const sent = this.#send(client.item(routine.id), "delete", write, routine.name);
    // For the line that says so.
    this.#redrawRow(routine.id);
    const { result, here } = await sent;
    if (here) {
      this.#deleted(routine, result);
    } else {
      this.#redrawRow(routine.id);
      void this.refresh();
    }
    if (result.ok) {
      this.#tell(routine.id, "deleted");
    }
  }

  /** Whether an answer about the row of `id` may move focus: it is on that row, or on nothing. */
  #mayFocus(id: string): boolean {
    const { element } = this.#host.view;
    const { activeElement, body } = element.ownerDocument;
    const within = (element.getRootNode() as Document | ShadowRoot).activeElement;
    return activeElement === body || this.#rows.get(id)?.contains(within) === true;
  }

  /** What became of a delete, on the list if it shows, and else in the status line if refused. */
  #deleted(routine: Routine, result: RoutinesResult<true>): void {
    this.#asking = null;
    const strings = this.#host.strings();
    // Asked before the row is drawn again, which may move focus itself.
    const mayFocus = this.#mayFocus(routine.id);
    if (!result.ok) {
      const said = refusalInWords(result, strings, strings.routineDeleteFailed);
      this.#refused.set(routine.id, said);
      if (!this.#rows.get(routine.id)?.isConnected) {
        this.#refusedElsewhere(routine.name, said);
        return;
      }
      this.#redrawRow(routine.id);
      if (mayFocus) {
        this.#focusDelete(routine.id);
      }
      return;
    }
    const at = this.#routines.findIndex((each) => each.id === routine.id);
    this.#routines = this.#routines.filter((each) => each.id !== routine.id);
    this.#last.delete(routine.id);
    this.#refused.delete(routine.id);
    this.#reads.written();
    if (this.#screen !== "list") {
      return;
    }
    this.#drawList(true);
    if (mayFocus) {
      const next = this.#routines[Math.min(at, this.#routines.length - 1)];
      const landing = next === undefined ? null : this.#rows.get(next.id);
      (landing?.querySelector<HTMLElement>(".skill-row-open") ?? this.#add)?.focus();
    }
    this.#host.view.announce(fillUiString(strings.routineDeleted, { name: routine.name }));
  }

  /** Open a routine's form, or a new one's: as a new screen, or `again`, in place of an older drawing. */
  #edit(
    routine: Routine | null,
    seed: { readonly prompt: string; readonly name: string } | null,
    again = false,
  ): void {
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
    this.#editing = routine && this.#at(routine.id);
    const form = buildRoutineForm(
      draft,
      tools,
      strings,
      () => save.click(),
      this.#host.element,
      this.#grantable === null,
    );
    this.#writes.show(this.#editing ?? form, [{ button: save, sends: "save" }], (now) =>
      holdFields(form.form, now !== undefined),
    );
    const cancel = editorButton("routine-cancel", strings.cancel, "ghost");
    cancel.addEventListener("click", () => this.back());
    save.addEventListener("click", () => {
      void this.#save(routine, form);
    });
    this.#host.view[again ? "redraw" : "show"]({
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
    const gated = (this.#grantable ?? []).filter((tool) => tool.destructive);
    for (const tool of [...gated, ...(routine?.preapprovedTools ?? [])]) {
      flags.set(tool.name, (flags.get(tool.name) ?? false) || tool.destructive);
    }
    return [...flags].map(([name, destructive]) => ({ name, destructive }));
  }

  async #save(routine: Routine | null, form: RoutineForm): Promise<void> {
    const draft = form.read();
    const client = this.#client as RoutinesClient;
    const write = routine === null ? client.create(draft) : client.update(routine.id, draft);
    const name = routine?.name ?? (draft.name.trim() || this.#host.strings().newRoutineTitle);
    const row = routine ? client.item(routine.id) : form;
    const { result, here, same } = await this.#send(row, "save", write, name);
    if (!result.ok) {
      if (here) {
        this.#saveRefused(result, form, name);
      }
      return;
    }
    if (here) {
      this.#landed(result.value, this.#host.strings().routineSaved, form);
    } else {
      this.#landedLate(client, result.value, same);
    }
    this.#tell(result.value.id, routine === null ? "created" : "edited");
  }

  async #setEnabled(routine: Routine, enabled: boolean): Promise<void> {
    const client = this.#client as RoutinesClient;
    const write = client.setEnabled(routine.id, enabled);
    const { result, here, same } = await this.#send(
      client.item(routine.id),
      "toggle",
      write,
      routine.name,
    );
    const strings = this.#host.strings();
    if (!result.ok) {
      if (here) {
        this.#rowRefused(routine, result);
      }
      return;
    }
    if (here) {
      const said = enabled ? strings.routineResumedStatus : strings.routinePausedStatus;
      this.#landed(result.value, said, null);
    } else {
      this.#landedLate(client, result.value, same);
    }
    this.#tell(routine.id, enabled ? "resumed" : "paused");
  }

  async #runNow(routine: Routine): Promise<void> {
    const client = this.#client as RoutinesClient;
    const write = client.runNow(routine.id);
    const { result, here } = await this.#send(client.item(routine.id), "run", write, routine.name);
    if (!here) {
      void this.refresh();
      return;
    }
    const strings = this.#host.strings();
    if (!result.ok) {
      this.#rowRefused(routine, result);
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
        if (generation === this.#generation && runs.ok) {
          this.#heard(id, runs.value);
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

  /** A routine's firings, newest first: the row takes the one running, or else the last. */
  #heard(id: string, runs: readonly RoutineRun[]): void {
    const routine = this.#listed(id);
    // Deleted while it was asked.
    if (routine === undefined) {
      return;
    }
    const was = this.#last.get(id);
    const running = was?.state === "pending" ? was : null;
    // Run now's firing by its thread: a first answer may not list it yet.
    const now =
      running === null || running.threadId === null
        ? runs[0]
        : runs.find((run) => run.threadId === running.threadId);
    const last = now ?? running;
    this.#last.set(id, last);
    this.#redrawRow(id);
    if (running !== null && last !== null && last.state !== "pending") {
      this.#settled(routine, last);
    }
  }

  /** Say how a firing Run now started ended, in the status line that said it was running. */
  #settled(routine: Routine, run: RoutineRun): void {
    const strings = this.#host.strings();
    const state = stateInWords(routine, run, strings);
    this.#host.view.announce(fillUiString(strings.routineSettled, { name: routine.name, state }));
  }

  /** Say why a save was refused: in its form, or in the status line, naming it, once that is gone. */
  #saveRefused(refusal: RoutinesRefusal, form: RoutineForm, name: string): void {
    const strings = this.#host.strings();
    const said = refusalInWords(refusal, strings, strings.routineSaveFailed);
    if (form.form.isConnected) {
      form.showError(said, refusal.field);
    } else {
      this.#refusedElsewhere(name, said);
    }
  }

  /** Say why a row's button was refused, naming the routine once its row is off screen. */
  #rowRefused(routine: Routine, refusal: RoutinesRefusal): void {
    const strings = this.#host.strings();
    const said = refusalInWords(refusal, strings, strings.routineSaveFailed);
    if (this.#rows.get(routine.id)?.isConnected) {
      this.#host.view.announce(said);
    } else {
      this.#refusedElsewhere(routine.name, said);
    }
  }

  #refusedElsewhere(name: string, reason: string): void {
    const template = this.#host.strings().routineRefusedElsewhere;
    this.#host.view.announce(fillUiString(template, { name, reason }));
  }

  /**
   * A write the server accepted: the list takes its answer, drawn in place where it shows. The form
   * it came from gives way to the list; one opened since stays, with what was typed in it, and the
   * same routine's, which was held all the while, is drawn again with what was saved.
   */
  #landed(saved: Routine, template: string, form: RoutineForm | null): void {
    const known = this.#routines.some((routine) => routine.id === saved.id);
    this.#routines = known
      ? this.#routines.map((routine) => (routine.id === saved.id ? saved : routine))
      : [saved, ...this.#routines];
    this.#reads.written();
    if (form?.form.isConnected) {
      this.#showList();
    } else if (this.#screen === "list") {
      this.#drawList(true);
    } else if (this.#editing === this.#at(saved.id)) {
      this.#edit(saved, null, true);
    }
    this.#host.view.announce(fillUiString(template, { name: saved.name }));
  }

  /**
   * A write of `client`'s, from before the view was closed: what was read since may not have it. An
   * open form takes it only from the `same` person's write.
   */
  #landedLate(client: RoutinesClient, saved: Routine, same: boolean): void {
    void this.refresh();
    if (same && this.#editing === client.item(saved.id)) {
      this.#edit(saved, null, true);
    }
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
