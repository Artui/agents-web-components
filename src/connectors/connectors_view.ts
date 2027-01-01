import { CONNECTOR_AUTHORIZED_MESSAGE, ICON_PLUS } from "../constants.js";
import { ListReads } from "../core/list_reads.js";
import { inTime } from "../core/utils.js";
import { RowWrites } from "../ui/busy/row_writes.js";
import { spinner } from "../ui/busy/spinner.js";
import type { WriteButton } from "../ui/busy/write_button.js";
import { headerButton } from "../ui/shell/header_button.js";
import type { PanelScreen } from "../ui/shell/panel_view.js";
import { footerEnd } from "../ui/skill_editor/footer_end.js";
import { holdFields } from "../ui/skill_editor/hold_fields.js";
import type {
  AlwaysAllowOutcome,
  ApprovedConnectorTool,
  ConnectorEntry,
  ConnectorPreset,
  ConnectorsViewHost,
  ConnectorTest,
  ConnectorTool,
  ListedConnector,
  ReadOnlyConnector,
} from "./types.js";

/** The window name every Connect opens, so Open again reuses the window rather than stacking them. */
const POPUP_NAME = "ag-ui-connector";
const POPUP_FEATURES = "popup,width=520,height=680";
/** How often a Connect checks whether its popup has closed. */
const POPUP_POLL_MS = 500;

type Screen = "list" | "add" | "waiting" | "detail";

/**
 * A refusal: the HTTP status (`0` when nothing answered), the server's message,
 * the field it named, and the body's own `status` word, such as `needs_sign_in`.
 */
interface Refusal {
  readonly ok: false;
  readonly status: number;
  readonly error: string | null;
  readonly field: string | null;
  readonly condition: string | null;
}

type Answer<T> = { readonly ok: true; readonly value: T } | Refusal;

/** A call nothing answered. */
const NO_ANSWER: Refusal = { ok: false, status: 0, error: null, field: null, condition: null };

type ToolsTest = Extract<ConnectorTest, { readonly kind: "tools" }>;

/** The Connect in progress: the connector, the popup a message must come from, and its watch. */
interface Waiting {
  readonly entry: ListedConnector;
  popup: Window | null;
  timer: ReturnType<typeof setInterval> | undefined;
  /** Where the callback page says the same to every page of its origin, or `null` without the API. */
  readonly channel: BroadcastChannel | null;
  /** Set while a test that the callback's report asked for is on its way. */
  reported?: boolean;
  /** How often Open again was pressed: a test left unanswered by an earlier window says nothing. */
  reopened: number;
}

/** The two ways an editor's screen ends a connection. */
const ENDINGS = ["sign-out", "remove"] as const;
type Ending = (typeof ENDINGS)[number];

/** What a connector's buttons write, one at a time, and the add form. */
type Sending = Ending | "enabled" | "tools" | "save";

/** What an accepted write changed of a connector, as far as its answer or the request says. */
type Written = Partial<ConnectorEntry>;

/** One of them: its button, and the question it asks first where it asks. */
interface EndControls {
  readonly button: HTMLButtonElement;
  readonly question: HTMLElement | null;
}

/** A tool's choice on the tools screen: in the run, and whether its calls skip the question. */
interface Choice {
  on: boolean;
  always: boolean;
}

/**
 * The connectors panel: every connector the caller sees, from django-ag-ui's
 * `available/` (0.94.0), each with its status. One the caller may not edit is
 * read only: its on or off, its sign-in with Connect or Sign out, and its tool
 * names. One the caller edits has Sign out on its own screen. The add form, with the host's presets;
 * Connect, which opens the authorization page in a popup and waits for its
 * callback's message; and the tools screen from a test, with each tool's
 * switch and its Ask or Always allow. Drawn by `<ag-ui-chat>` in its panel and
 * by `<ag-ui-connectors>` on a page of its own, into the {@link PanelView}
 * each hands it.
 *
 * A read's answer is for the screen that asked: moving to another screen drops
 * it, and leaving the waiting screen stops listening. A write's answer is kept:
 * once its screen is left, the status line says it, and no screen is replaced,
 * though that connector's own screen, opened since, is drawn with what was written.
 */
export class ConnectorsView {
  readonly #host: ConnectorsViewHost;
  #client: ConnectorsClient | null = null;
  #screen: Screen | null = null;
  #generation = 0;
  /** Each connector's last test, kept while the view is open so the list does not ask again. */
  readonly #tests = new Map<string, ConnectorTest>();
  /** The last test asked of each connector: an older one, or one forgotten since, is not kept. */
  readonly #testing = new Map<string, symbol>();
  /** The rows drawn last, each with the entry it was drawn from. */
  readonly #rows = new Map<
    string,
    { readonly entry: ListedConnector; readonly row: HTMLElement }
  >();
  readonly #reads = new ListReads<Answer<readonly ListedConnector[]>>(
    () => this.#api.available(),
    (answer) => this.#take(answer),
  );
  /** Whether the view came to the list and it is still to be drawn. */
  #arriving = false;
  /** Whether the status line is from before a read of the list that failed, so the next list clears it. */
  #outdated = false;
  /** The connector whose screen takes the list's place once it is read. */
  #wanted: string | undefined;
  /** The connectors this list asked a test of, so that a newer drawing of it asks no second one. */
  readonly #asked = new Set<string>();
  #waiting: Waiting | null = null;
  /** The add form's popup, opened blank inside the click, until a Connect takes it over. */
  #blank: Window | null = null;
  /** The waiting screen's alert line: why the wait has not completed. */
  #line: HTMLElement | null = null;
  /** That screen's spinner, on it only while a sign-in may be under way. */
  #ring: HTMLElement | null = null;
  /** Its heading and sentence, which say one is under way: hidden when the spinner goes. */
  #underWay: readonly HTMLElement[] = [];
  /** The approval cards' Always allow writes, one after another: each reads the entry the last wrote. */
  #writes: Promise<unknown> = Promise.resolve();
  /** The connector whose screen is showing, as it was drawn. */
  #shown: ListedConnector | null = null;
  /** What is being written of each connector. A test is no write. */
  #sending = new RowWrites<Sending>();
  /** That screen's Sign out and Remove. */
  readonly #endControls = new Map<Ending, EndControls>();
  /** Which of the two has its question open. */
  #asking: Ending | null = null;
  /** That screen's buttons that wait for a write. */
  #controls: WriteButton<Sending>[] = [];
  /** Drawing a test that answered under an open question, for when it closes. */
  #held: (() => void) | null = null;

  constructor(host: ConnectorsViewHost) {
    this.#host = host;
  }

  /** Whether the view holds a connectors URL, open in its panel. */
  get isOpen(): boolean {
    return this.#client !== null;
  }

  /** Whether the list is on screen, or nothing yet, where the inline element draws no back arrow. */
  get atRoot(): boolean {
    return this.#screen === null || this.#screen === "list";
  }

  /**
   * Show the connectors at `url`, the editor's base; with `id`, that
   * connector's screen once the list has loaded, or the list when it holds none.
   */
  open(url: string, id?: string): void {
    this.reset();
    this.#client = new ConnectorsClient(url, (to, init) => this.#host.request(to, init));
    this.#showList("", id);
  }

  /**
   * Always allow `tool` (its name on the server) on the connector `id` at `url`,
   * for an approval card, whether or not the view is open; an open list reloads
   * once it is saved. Queued behind the last such write, so two cards ticked in
   * one batch do not each put back an entry without the other's tool.
   */
  alwaysAllow(url: string, id: string, tool: string): Promise<AlwaysAllowOutcome> {
    const client = new ConnectorsClient(url, (to, init) => this.#host.request(to, init));
    const outcome = this.#writes.then(() => client.alwaysAllow(id, tool));
    this.#writes = outcome.catch(() => undefined);
    return outcome.then((done) => {
      if (done.kind === "saved") {
        void this.refresh();
      }
      return done;
    });
  }

  /**
   * Forget everything and stop any answer in flight. What is being written stays known
   * for the next opening, unless it is for `another` person.
   */
  reset(another = false): void {
    this.#enter(null);
    this.#client = null;
    this.#tests.clear();
    this.#testing.clear();
    this.#sending = this.#sending.left(another);
  }

  /** Back one screen: to the list, or from the list to whatever holds the view. */
  back(): void {
    if (this.#screen === "list") {
      this.#host.onClose();
    } else {
      this.#showList();
    }
  }

  /**
   * Read the list again and draw it in place. A read that fails leaves the list on screen as it
   * is. Another screen stays, and settles at once: the way back from it reads the list anyway.
   */
  refresh(): Promise<void> {
    return this.#screen === "list" ? this.#reads.read() : Promise.resolve();
  }

  get #strings(): ReturnType<ConnectorsViewHost["strings"]> {
    return this.#host.strings();
  }

  get #api(): ConnectorsClient {
    return this.#client as ConnectorsClient;
  }

  #enter(screen: Screen | null): void {
    this.#generation += 1;
    this.#reads.drop();
    this.#arriving = false;
    this.#outdated = false;
    this.#asked.clear();
    this.#screen = screen;
    this.#shown = null;
    this.#endControls.clear();
    this.#controls = [];
    this.#asking = null;
    this.#held = null;
    this.#blank?.close();
    this.#blank = null;
    if (this.#waiting !== null) {
      window.removeEventListener("message", this.#onMessage);
      this.#waiting.channel?.close();
      this.#unwatch(this.#waiting);
      this.#waiting = null;
    }
  }

  /** Run `next` with `answer`'s value unless the view moved to another screen meanwhile. */
  #then<T>(answer: Promise<T>, next: (value: T) => void): void {
    const generation = this.#generation;
    void answer.then((value) => {
      if (generation === this.#generation) {
        next(value);
      }
    });
  }

  /**
   * Draw what an accepted write changed, `written`, on its row: the list may not be read. Then hand
   * the answer to the screen that sent it, the one of `generation`. Once that is left,
   * the list is read again where it shows and says `done`, or the status line says the refusal,
   * naming the connector unless its row is back on screen. `left` then sends what an accepted write
   * still needs. A view closed and opened again since says a refusal, naming the connector, and of
   * an accepted write only draws it. A view still closed, or one for another person or from after a
   * reload, only has the list read again.
   */
  #answered<T>(
    { id, name }: { readonly id: string; readonly name: string },
    answer: Promise<Answer<T>>,
    written: (value: T) => Written,
    here: (answer: Answer<T>) => void,
    done: string,
    generation = this.#generation,
    left?: (value: T) => void,
  ): void {
    const client = this.#client;
    const sending = this.#sending;
    const fromRow = generation === this.#generation && this.#screen === "list";
    void answer.then((result) => {
      const anew = client !== this.#client;
      if (anew && !this.#openFor(sending)) {
        void this.refresh();
        return;
      }
      const stayed = generation === this.#generation;
      if (!stayed) {
        // Its test is from before the write.
        this.#forget(id);
      }
      if (result.ok) {
        this.#redrawRow(id, written(result.value));
      }
      if (stayed) {
        here(result);
        return;
      }
      if (result.ok) {
        this.#redrawShown(id, written(result.value));
        this.#elsewhere(anew ? "" : done, true);
        if (!anew) {
          left?.(result.value);
        }
      } else {
        const onRow = !anew && fromRow && this.#rows.get(id)?.row.isConnected;
        this.#elsewhere(this.#refused(result, onRow ? undefined : name), false);
      }
    });
  }

  /** Whether the view is open for the person whose writes `sending` are: no reload() or new one since. */
  #openFor(sending: RowWrites<Sending>): boolean {
    return this.isOpen && sending === this.#sending;
  }

  /** The screen of `id`, opened since its write was sent, drawn again in place with what was written. */
  #redrawShown(id: string, written: Written): void {
    if (this.#shown?.id === id) {
      this.#showEntry({ ...this.#shown, ...written } as ListedConnector, "", true);
    }
  }

  /**
   * Read the list again where it shows, and say what became of a write whose screen is gone: a
   * refusal on any screen, an accepted one on the list alone, as another screen is left as it is.
   */
  #elsewhere(said: string, accepted: boolean): void {
    void this.refresh();
    if (said === "" || (accepted && this.#screen !== "list")) {
      return;
    }
    this.#host.view.announce(said);
    this.#outdated = false;
  }

  /**
   * What a refusal says: the server's message, else the panel's own. With `name`, for a write whose
   * screen is gone, it names the connector.
   */
  #refused(answer: Refusal, name?: string): string {
    const strings = this.#strings;
    const reason = answer.error ?? strings.connectorSaveFailed;
    return name === undefined ? reason : fill(strings.connectorRefusedElsewhere, { name, reason });
  }

  #test(entry: ConnectorEntry): Promise<ConnectorTest> {
    const asked = Symbol(entry.id);
    this.#testing.set(entry.id, asked);
    return this.#api.test(entry.id).then((test) => {
      if (this.#testing.get(entry.id) === asked) {
        this.#tests.set(entry.id, test);
      }
      return test;
    });
  }

  /** Drop a connector's test, one still running included, so that the list asks anew. */
  #forget(id: string): void {
    this.#tests.delete(id);
    this.#testing.delete(id);
    this.#asked.delete(id);
  }

  // The list.

  #showList(announce = "", id?: string): void {
    this.#enter("list");
    this.#arriving = true;
    this.#wanted = id;
    const { connectors, connectorsLoading } = this.#strings;
    this.#host.view.load(connectors, connectorsLoading);
    this.#host.view.announce(announce);
    void this.#reads.read();
  }

  /** The list's newest answer: the screen the view came to, or a newer drawing of it. */
  #take(answer: Answer<readonly ListedConnector[]>): void {
    if (!answer.ok) {
      if (this.#arriving) {
        const { connectors, connectorsUnavailable, tryAgain } = this.#strings;
        this.#host.view.fail(
          {
            title: connectors,
            text: connectorsUnavailable,
            part: "connector-unavailable",
            tryAgain,
          },
          () => void this.#reads.read(),
        );
        this.#outdated = true;
      }
      return;
    }
    const listed = answer.value;
    const asked = this.#arriving ? listed.find((entry) => entry.id === this.#wanted) : undefined;
    if (asked !== undefined) {
      // A write refused while the list loaded was said there: this screen opens by itself, so it keeps that.
      this.#showEntry(asked, this.#outdated ? "" : this.#host.view.said);
      return;
    }
    for (const { id } of listed) {
      // The list says anew whether each may be used.
      if (this.#tests.get(id)?.kind === "unavailable") {
        this.#forget(id);
      }
    }
    this.#drawList(listed);
  }

  /** Draw the list's screen with `listed`, and test each connector that has no answer yet. */
  #drawList(listed: readonly ListedConnector[]): void {
    const strings = this.#strings;
    this.#arriving = false;
    const add = headerButton("new-connector", strings.connectorAdd, ICON_PLUS);
    add.addEventListener("click", () => this.#showAdd());
    const rows = element("div", "skill-rows");
    rows.setAttribute("part", "connector-rows");
    // A connector this list has no more must not come back with a later drawing from the rows.
    this.#rows.clear();
    for (const entry of listed) {
      const row = readOnly(entry) ? this.#readOnlyRow(entry) : this.#row(entry);
      this.#rows.set(entry.id, { entry, row });
      rows.append(row);
    }
    const screen: PanelScreen =
      listed.length === 0
        ? { title: strings.connectors, actions: [add], body: [this.#empty()] }
        : {
            title: strings.connectors,
            sub: String(listed.length),
            actions: [add],
            body: [rows],
            footer: [this.#addButton("skill-editor-btn skill-editor-btn--block")],
          };
    this.#host.view.redraw(screen);
    if (this.#outdated) {
      this.#outdated = false;
      this.#host.view.announce("");
    }
    for (const entry of listed) {
      if (
        !readOnly(entry) &&
        testable(entry) &&
        !this.#tests.has(entry.id) &&
        !this.#asked.has(entry.id)
      ) {
        this.#asked.add(entry.id);
        this.#then(this.#test(entry), () => this.#redrawRow(entry.id));
      }
    }
  }

  /**
   * Draw a connector's row again, with what a write changed, unless a newer list has it no more.
   * A test's answer alone leaves a read-only row as it is.
   */
  #redrawRow(id: string, written?: Written): void {
    const drawn = this.#rows.get(id);
    if (
      this.#screen !== "list" ||
      drawn === undefined ||
      (written === undefined && readOnly(drawn.entry))
    ) {
      return;
    }
    const entry = { ...drawn.entry, ...written } as ListedConnector;
    const row = readOnly(entry) ? this.#readOnlyRow(entry) : this.#row(entry);
    this.#host.view.keepFocus(() => drawn.row.replaceWith(row));
    this.#rows.set(id, { entry, row });
  }

  /** Draw the list on screen without a removed connector, unless a newer one is on its way. */
  #dropRow(id: string): void {
    if (this.#screen === "list" && !this.#arriving) {
      const rest = [...this.#rows.values()].map((drawn) => drawn.entry);
      this.#drawList(rest.filter((entry) => entry.id !== id));
    }
  }

  /** A connector's own screen: read-only for one the caller only connects to. */
  #showEntry(entry: ListedConnector, announce = "", again = false): void {
    if (readOnly(entry)) {
      this.#showReadOnly(entry, announce, again);
    } else {
      this.#showDetail(entry, announce, again);
    }
  }

  #addButton(className: string): HTMLButtonElement {
    const add = button(className, this.#strings.connectorAdd);
    add.setAttribute("part", "editor-button connector-add");
    add.addEventListener("click", () => this.#showAdd());
    return add;
  }

  #empty(): HTMLElement {
    const strings = this.#strings;
    const wrap = element("div", "skill-empty");
    wrap.setAttribute("part", "connector-empty");
    wrap.append(
      element("h3", "", strings.connectorNone),
      element("p", "", strings.connectorNoneBody),
      this.#addButton("skill-editor-btn skill-editor-btn--primary"),
    );
    return wrap;
  }

  /** A row's status, its text, and the host's or the refusal's reason when there is one. */
  #status(entry: ConnectorEntry): readonly [string, string, string?] {
    const strings = this.#strings;
    const test = this.#tests.get(entry.id);
    const reason = unavailable(entry, test);
    if (reason !== null) {
      return ["unavailable", strings.connectorCannotBeUsed, reason];
    }
    if (!entry.enabled) {
      return ["off", strings.connectorOff];
    }
    if (!entry.authorized) {
      return ["auth", strings.connectorNeedsAuth];
    }
    if (test?.kind === "refused") {
      return ["refused", strings.connectorRefused, test.reason];
    }
    if (test?.kind === "unreachable") {
      return ["unreachable", strings.connectorUnreachable];
    }
    if (test?.kind === "signIn") {
      return ["sign-in", strings.connectorSignInAgain];
    }
    const tools = test?.kind === "tools" ? test : undefined;
    if (tools !== undefined && changed(entry, tools)) {
      return ["changed", strings.connectorChanged];
    }
    if (tools !== undefined && viewChanged(tools)) {
      return ["view-changed", strings.connectorViewChanged];
    }
    const forView = new Set([
      ...entry.approvedTools.filter((tool) => tool.appOnly).map((tool) => tool.name),
      ...(tools === undefined ? [] : tools.appTools.map((tool) => tool.name)),
    ]);
    const count =
      tools === undefined
        ? entry.approvedTools.filter((tool) => !tool.appOnly).length
        : tools.tools.length;
    const on = entry.allowedTools.filter((name) => !forView.has(name)).length;
    return ["connected", fill(strings.connectorConnected, { on, count })];
  }

  #row(entry: ConnectorEntry): HTMLElement {
    const strings = this.#strings;
    const [status, text, reason] = this.#status(entry);
    const row = rowBox(entry, status);
    const open = button("skill-row-open", "");
    open.setAttribute("part", "connector-row-button");
    const meta = element("span", "skill-row-meta");
    meta.setAttribute("part", "connector-meta");
    meta.append(statusBadge(status, text));
    open.append(...rowTexts(entry), meta);
    if (reason) {
      open.append(reasonLine(reason));
    }
    open.addEventListener("click", () => this.#showDetail(entry));
    row.append(open);
    const actions: Readonly<Record<string, readonly [string, () => void]>> = {
      auth: [strings.connectorConnect, () => this.#connect(entry)],
      changed: [strings.connectorReview, () => this.#showDetail(entry)],
      "sign-in": [strings.connectorConnect, () => this.#connect(entry)],
      "view-changed": [strings.connectorReview, () => this.#showDetail(entry)],
      off: [strings.connectorTurnOn, () => this.#setEnabled(entry, true)],
    };
    const action = actions[status];
    if (action !== undefined) {
      const act = button("skill-editor-btn skill-editor-btn--ghost", action[0]);
      act.setAttribute("part", "editor-button connector-action");
      act.addEventListener("click", action[1]);
      // Turn on is a write and Connect a sign-in; Review only opens the screen.
      if (action[0] !== strings.connectorReview) {
        const sends = status === "off" ? "enabled" : null;
        this.#sending.show(this.#api.item(entry.id), [{ button: act, sends }]);
      }
      row.append(act);
    }
    return row;
  }

  /** A row the caller only connects to: its on or off, its sign-in, and Connect or Sign out. */
  #readOnlyRow(entry: ReadOnlyConnector): HTMLElement {
    const [status, text, action] = this.#memberStatus(entry);
    const row = rowBox(entry, status);
    row.dataset["readOnly"] = "";
    row.dataset["enabled"] = String(entry.enabled);
    const open = button("skill-row-open", "");
    open.setAttribute("part", "connector-row-button");
    const meta = this.#stateLine("span", "skill-row-meta", entry, status, text);
    meta.setAttribute("part", "connector-meta");
    open.append(...rowTexts(entry), meta);
    if (entry.unavailableReason) {
      open.append(reasonLine(entry.unavailableReason));
    }
    open.addEventListener("click", () => this.#showReadOnly(entry));
    row.append(open);
    if (action !== undefined) {
      const act = button("skill-editor-btn skill-editor-btn--ghost", action[0]);
      act.setAttribute("part", "editor-button connector-action");
      act.addEventListener("click", action[1]);
      const sends = entry.authorized ? "sign-out" : null;
      this.#sending.show(this.#api.item(entry.id), [{ button: act, sends }]);
      row.append(act);
    }
    return row;
  }

  /** A read-only connector's on or off and its sign-in, as the row and its screen show them. */
  #stateLine(
    tag: string,
    className: string,
    entry: ReadOnlyConnector,
    status: string,
    text: string,
  ): HTMLElement {
    const strings = this.#strings;
    const line = element(tag, className);
    const state = element(
      "span",
      "connector-state",
      entry.enabled ? strings.connectorOn : strings.connectorOff,
    );
    state.setAttribute("part", "connector-state");
    line.append(state, statusBadge(status, text));
    return line;
  }

  /**
   * A read-only connector's sign-in, its text, and the caller's one action: a
   * shared credential is the team's, which only an editor connects, so it has none.
   * One that may not be used says so in the sign-in's place, and only signs out.
   */
  #memberStatus(
    entry: ReadOnlyConnector,
  ): readonly [string, string, (readonly [string, () => void])?] {
    const strings = this.#strings;
    const signOut = [strings.connectorSignOut, () => this.#signOut(entry)] as const;
    if (entry.unavailableReason !== null) {
      const said = ["unavailable", strings.connectorCannotBeUsed] as const;
      return entry.authorized && !entry.sharedCredential ? [...said, signOut] : said;
    }
    if (entry.sharedCredential) {
      return entry.authorized
        ? ["team", strings.connectorTeamConnected]
        : ["team-missing", strings.connectorTeamNotConnected];
    }
    return entry.authorized
      ? ["connected", strings.connectorMemberConnected, signOut]
      : [
          "auth",
          strings.connectorNeedsAuth,
          [strings.connectorConnect, () => this.#connect(entry)],
        ];
  }

  /**
   * Come to the list and say `said` of an accepted or unusable write. Sent from one of its rows,
   * the list on screen is read again and drawn in place, so that scroll and focus stay.
   */
  #toList(said: string): void {
    if (this.#screen !== "list") {
      this.#showList(said);
      return;
    }
    void this.refresh();
    this.#host.view.announce(said);
  }

  /** `DELETE authorize/`: the caller's own credential goes, and nothing else. */
  #signOut(entry: ReadOnlyConnector): void {
    const done = fill(this.#strings.connectorSignedOut, entry);
    this.#write(
      entry,
      "sign-out",
      this.#api.signOut(entry.id),
      () => ({ authorized: false }),
      (answer) => {
        if (answer.ok) {
          this.#toList(done);
        } else {
          this.#host.view.announce(this.#refused(answer));
        }
      },
      done,
    );
  }

  /** The section of the tools only a connector's view calls, below the model's. */
  #appTools(rows: readonly Node[]): HTMLElement {
    const strings = this.#strings;
    const box = element("div", "connector-app-tools");
    box.setAttribute("part", "connector-app-tools");
    const title = element("div", "connector-app-tools-title", strings.connectorAppTools);
    title.setAttribute("part", "connector-app-tools-title");
    const note = element("small", "connector-app-tools-note", strings.connectorAppToolsNotice);
    note.setAttribute("part", "connector-app-tools-note");
    box.append(title, note, ...rows);
    return box;
  }

  /** A read-only connector's screen: its sign-in and the names of the tools an editor turned on. */
  #showReadOnly(entry: ReadOnlyConnector, announce = "", again = false): void {
    this.#enter("detail");
    this.#shown = entry;
    const strings = this.#strings;
    const [status, text, action] = this.#memberStatus(entry);
    const state = this.#stateLine("p", "connector-detail-status", entry, status, text);
    state.setAttribute("part", "connector-detail-status");
    state.dataset["status"] = status;
    const body: Node[] = [address(entry.host), state];
    if (entry.unavailableReason) {
      body.push(reasonNotice(entry.unavailableReason));
    }
    if (entry.tools.length === 0) {
      body.push(notice(strings.connectorReadOnlyNoTools));
    } else {
      body.push(notice(strings.connectorReadOnlyNotice));
      body.push(toolsHead(strings.connectorReadOnlyTools)[0]);
      const list = element("div", "connector-tools");
      list.setAttribute("part", "connector-tools");
      list.append(...entry.tools.map(toolName));
      body.push(list);
    }
    if (entry.appTools.length > 0) {
      body.push(this.#appTools(entry.appTools.map(toolName)));
    }
    const footer: Node[] = [];
    if (action !== undefined) {
      const act = button("skill-editor-btn skill-editor-btn--primary", action[0]);
      act.setAttribute("part", "editor-button connector-action");
      act.addEventListener("click", action[1]);
      this.#control(act, entry.authorized ? "sign-out" : null);
      footer.push(footerEnd(act));
    }
    this.#sending.show(this.#api.item(entry.id), this.#controls);
    this.#host.view[again ? "redraw" : "show"]({ title: entry.name, body, footer });
    // Drawn in place, what the status line says stays.
    if (!again) {
      this.#host.view.announce(announce);
    }
  }

  #setEnabled(entry: ConnectorEntry, enabled: boolean): void {
    const done = enabled ? "" : fill(this.#strings.connectorIsOff, entry);
    this.#write(
      entry,
      "enabled",
      this.#api.setEnabled(entry.id, enabled),
      (saved) => saved,
      (answer) => {
        if (answer.ok) {
          this.#toList(done);
        } else if (notUsable(answer)) {
          this.#sayNotUsable(entry, this.#refused(answer));
        } else {
          this.#host.view.announce(this.#refused(answer));
        }
      },
      done,
    );
  }

  /** A write refused with the host's reason, which the list did not carry yet: show it where the person is. */
  #sayNotUsable(entry: ConnectorEntry, reason: string): void {
    if (this.#screen === "list") {
      this.#toList(reason);
    } else {
      this.#showDetail(
        { ...entry, unavailableReason: reason },
        this.#strings.connectorCannotBeUsed,
      );
    }
  }

  // The add form.

  #showAdd(): void {
    this.#enter("add");
    const strings = this.#strings;
    const presets = parsePresets(this.#host.presets());
    const form = element("form", "skill-form connector-form") as HTMLFormElement;
    form.setAttribute("part", "connector-form");
    form.noValidate = true;
    const name = input("text");
    name.setAttribute("part", "connector-name-input");
    const url = input("url");
    url.setAttribute("part", "connector-url-input");
    url.spellcheck = false;
    url.placeholder = strings.connectorUrlPlaceholder;
    const token = input("password");
    token.setAttribute("part", "connector-token-input");
    token.autocomplete = "off";
    const nameField = field("name", strings.connectorName, name, strings.connectorNameHint);
    const urlField = field("url", strings.connectorUrl, url, strings.connectorUrlHint);
    const tokenField = field("token", strings.connectorToken, token, strings.connectorTokenHint);
    tokenField.wrap.hidden = true;
    const shared = input("checkbox");
    shared.id = "connector-field-shared";
    shared.setAttribute("part", "editor-switch-input connector-shared-input");
    const sharedSwitch = element("label", "skill-switch connector-shared") as HTMLLabelElement;
    sharedSwitch.setAttribute("part", "editor-switch connector-shared");
    sharedSwitch.htmlFor = shared.id;
    const sharedText = element("span", "");
    const sharedLabel = element("b", "", strings.connectorShared);
    sharedLabel.setAttribute("part", "editor-switch-label connector-shared-label");
    const sharedHint = element("small", "", strings.connectorSharedHint);
    sharedHint.setAttribute("part", "editor-hint connector-shared-hint");
    sharedText.append(sharedLabel, sharedHint);
    sharedSwitch.append(sharedText, shared);
    const formError = element("div", "skill-form-error");
    formError.setAttribute("part", "editor-error connector-form-error");
    formError.setAttribute("role", "alert");
    formError.hidden = true;
    const save = button("skill-editor-btn skill-editor-btn--primary", strings.connectorSaveConnect);
    save.setAttribute("part", "editor-button connector-save");
    save.addEventListener("click", () => form.requestSubmit());
    let preset: ConnectorPreset | undefined;
    if (presets.length > 0) {
      const select = document.createElement("select");
      select.setAttribute("part", "connector-preset-input");
      for (const [value, text] of [
        ["", strings.connectorCustom],
        ...presets.map((option, at) => [String(at), option.name]),
      ]) {
        const option = element("option", "", text) as HTMLOptionElement;
        option.value = value as string;
        select.append(option);
      }
      select.addEventListener("change", () => {
        preset = select.value === "" ? undefined : presets[Number(select.value)];
        name.value = preset?.name ?? "";
        url.value = preset?.url ?? "";
        url.readOnly = preset !== undefined;
        urlField.hint.textContent =
          preset === undefined ? strings.connectorUrlHint : strings.connectorUrlLocked;
        tokenField.wrap.hidden = preset?.token !== true;
        save.textContent =
          preset?.token === true ? strings.connectorSaveTest : strings.connectorSaveConnect;
      });
      form.append(
        field("preset", strings.connectorStartFrom, select, strings.connectorPresetHint).wrap,
      );
    }
    this.#sending.show(form, [{ button: save, sends: "save" }], (now) =>
      holdFields(form, now !== undefined),
    );
    const addNotice = notice(strings.connectorAddNotice);
    form.append(nameField.wrap, urlField.wrap, tokenField.wrap, sharedSwitch, addNotice, formError);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const missing = [nameField, urlField, ...(preset?.token === true ? [tokenField] : [])].filter(
        (one) => one.control.value.trim() === "",
      );
      for (const one of [nameField, urlField, tokenField]) {
        one.say(missing.includes(one) ? strings.connectorRequired : null);
      }
      formError.hidden = true;
      if (missing.length > 0) {
        return;
      }
      const tokenValue = preset?.token === true ? token.value.trim() : null;
      // Opened before the request, while the click still allows a popup.
      const popup = tokenValue === null ? window.open("", POPUP_NAME, POPUP_FEATURES) : null;
      this.#blank = popup;
      const typed = { id: "", name: name.value.trim() };
      const generation = this.#generation;
      this.#answered(
        typed,
        this.#sending.send(
          form,
          "save",
          this.#api.create(typed.name, url.value.trim(), shared.checked),
        ),
        (made) => made,
        (answer) => {
          // The popup is this handler's from here: closed, or taken over by the Connect.
          this.#blank = null;
          if (!answer.ok) {
            popup?.close();
            const at = new Map([
              ["name", nameField],
              ["url", urlField],
            ]).get(answer.field ?? "");
            const message = this.#refused(answer);
            if (at === undefined) {
              formError.textContent = message;
              formError.hidden = false;
            } else {
              at.say(message);
            }
            return;
          }
          if (answer.value.unavailableReason !== null) {
            popup?.close();
            this.#showDetail(answer.value, fill(strings.connectorSaved, answer.value));
          } else if (tokenValue === null) {
            this.#wait(answer.value, popup, true);
          } else {
            this.#authorizeWith(form, answer.value, tokenValue);
          }
        },
        fill(strings.connectorSaved, typed),
        generation,
        (made) => {
          // The token was given with the save, so it still goes.
          if (tokenValue !== null && made.unavailableReason === null) {
            this.#authorizeWith(form, made, tokenValue, generation);
          }
        },
      );
    });
    const cancel = button("skill-editor-btn skill-editor-btn--ghost", strings.connectorCancel);
    cancel.setAttribute("part", "editor-button connector-cancel");
    cancel.addEventListener("click", () => this.#showList());
    this.#host.view.show({
      title: strings.connectorAdd,
      body: [form],
      footer: [footerEnd(cancel, save)],
    });
  }

  /** A token preset: the token goes to `authorize/`, its `form` still held, then the server is tested at once. */
  #authorizeWith(
    form: HTMLElement,
    entry: ConnectorEntry,
    token: string,
    generation = this.#generation,
  ): void {
    this.#answered(
      entry,
      this.#sending.send(form, "save", this.#api.authorize(entry.id, token)),
      () => ({ authorized: true }),
      (answer) => {
        if (answer.ok) {
          this.#showDetail({ ...entry, authorized: true });
        } else if (notUsable(answer)) {
          this.#sayNotUsable(entry, this.#refused(answer));
        } else {
          this.#showDetail(entry, this.#refused(answer));
        }
      },
      fill(this.#strings.connectorSaved, entry),
      generation,
    );
  }

  // Connect: the popup and its message.

  /** Open the authorization page now, inside the click, and wait for it. */
  #connect(entry: ListedConnector): void {
    this.#wait(entry, window.open(this.#api.authorizeUrl(entry.id), POPUP_NAME, POPUP_FEATURES));
  }

  #wait(entry: ListedConnector, popup: Window | null, navigate = false): void {
    this.#enter("waiting");
    const strings = this.#strings;
    if (navigate && popup !== null) {
      popup.location.href = this.#api.authorizeUrl(entry.id);
    }
    let channel: BroadcastChannel | null = null;
    try {
      channel = new BroadcastChannel(CONNECTOR_AUTHORIZED_MESSAGE);
    } catch {
      // Missing, or refused where storage is blocked: the popup's own message still completes.
    }
    channel?.addEventListener("message", this.#onChannel);
    this.#waiting = { entry, popup, timer: undefined, channel, reopened: 0 };
    window.addEventListener("message", this.#onMessage);
    this.#watch();
    const wrap = element("div", "connector-wait");
    wrap.setAttribute("part", "connector-wait");
    const ring = spinner();
    ring.classList.add("connector-spinner");
    ring.setAttribute("part", "spinner connector-spinner");
    ring.removeAttribute("aria-hidden");
    ring.setAttribute("role", "progressbar");
    ring.setAttribute("aria-label", fill(strings.connectorWaiting, entry));
    const line = notice(strings.connectorBlocked);
    line.setAttribute("role", "alert");
    line.hidden = popup !== null;
    const heading = element("h3", "", fill(strings.connectorWaiting, entry));
    const sentence = element("p", "", strings.connectorWaitingBody);
    const again = button("skill-editor-btn", strings.connectorOpenAgain);
    again.setAttribute("part", "editor-button connector-open-again");
    again.addEventListener("click", () => {
      const waiting = this.#waiting as Waiting;
      waiting.popup = window.open(this.#api.authorizeUrl(entry.id), POPUP_NAME, POPUP_FEATURES);
      // What the new window reports is not covered by a test already on its way.
      waiting.reported = false;
      waiting.reopened += 1;
      line.textContent = strings.connectorBlocked;
      line.hidden = waiting.popup !== null;
      if (waiting.popup === null) {
        this.#halt();
      } else {
        wrap.prepend(ring);
        heading.hidden = false;
        sentence.hidden = false;
      }
      this.#watch();
    });
    const cancel = button("skill-editor-btn skill-editor-btn--ghost", strings.connectorCancel);
    cancel.setAttribute("part", "editor-button connector-cancel");
    cancel.addEventListener("click", () => this.#showList());
    const buttons = element("div", "connector-wait-actions");
    buttons.append(again, cancel);
    wrap.append(ring, heading, sentence, address(entry.host), line, buttons);
    this.#line = line;
    this.#ring = ring;
    this.#underWay = [heading, sentence];
    if (popup === null) {
      this.#halt();
    }
    this.#host.view.show({ title: fill(strings.connectorConnectTitle, entry), body: [wrap] });
  }

  /**
   * The callback page's answer. Taken only from the popup this view opened
   * and only on the connectors URL's own origin: anything else, a page on
   * another origin or another window on this one, completes nothing.
   */
  readonly #onMessage = (event: MessageEvent): void => {
    const waiting = this.#waiting as Waiting;
    const ok = callbackSays(event.data, waiting.entry.id);
    if (
      event.origin !== this.#api.origin ||
      event.source !== waiting.popup ||
      waiting.popup === null ||
      ok === null
    ) {
      return;
    }
    if (ok) {
      if (this.#signsInAgain(waiting.entry)) {
        this.#recheck("reported");
      } else {
        this.#signedIn({ ...waiting.entry, authorized: true });
      }
      return;
    }
    this.#sayNotConnected(waiting.entry);
  };

  /**
   * The same answer on the callback's channel, which also reaches this page when the browser cut the
   * popup off from it. Any script of this origin can post there, so the server is asked.
   */
  readonly #onChannel = (event: MessageEvent): void => {
    const { entry } = this.#waiting as Waiting;
    const ok = callbackSays(event.data, entry.id);
    if (ok === true) {
      this.#recheck("reported");
    } else if (ok === false) {
      this.#sayNotConnected(entry);
    }
  };

  /** Said once however many ways the callback says it, so that its alert is not read out twice. */
  #sayNotConnected(entry: ListedConnector): void {
    this.#sayInWait(fill(this.#strings.connectorNotConnected, entry));
  }

  /** In the waiting screen's alert, in place of what says a sign-in is under way; set only when it changes. */
  #sayInWait(text: string): void {
    const line = this.#line as HTMLElement;
    if (line.hidden || line.textContent !== text) {
      line.textContent = text;
      line.hidden = false;
    }
    this.#halt();
  }

  /** Take away what says a sign-in is under way: beside a line saying it is not, it says the opposite. */
  #halt(): void {
    (this.#ring as HTMLElement).remove();
    for (const said of this.#underWay) {
      said.hidden = true;
    }
  }

  /**
   * What a read that could not complete the wait found, once the popup reads closed. A popup the
   * browser cut off reads closed too, so the wait goes on. A reported failure's line stays.
   */
  #sayAfterClose(found: "connectorWindowClosed" | "connectorUnchecked"): void {
    if ((this.#waiting as Waiting).popup?.closed === true) {
      this.#sayFound(found);
    }
  }

  /** Say what was found, over anything but a reported failure's line. */
  #sayFound(found: "connectorWindowClosed" | "connectorUnchecked"): void {
    const { entry } = this.#waiting as Waiting;
    const line = this.#line as HTMLElement;
    if (line.hidden || line.textContent !== fill(this.#strings.connectorNotConnected, entry)) {
      this.#sayInWait(fill(this.#strings[found], entry));
    }
  }

  #signedIn(entry: ListedConnector): void {
    this.#host.onSignedIn?.(entry.id);
    if (readOnly(entry)) {
      this.#showReadOnly(entry, fill(this.#strings.connectorMemberSignedIn, entry));
      return;
    }
    this.#forget(entry.id);
    this.#showDetail(entry, fill(this.#strings.connectorSignedIn, entry));
  }

  /**
   * Watch the popup for closing. A provider page sending COOP cuts it off from
   * this window, so its callback cannot post and it reads closed at once: on
   * closing the list is read again, and again each time this page regains focus.
   */
  #watch(): void {
    const waiting = this.#waiting as Waiting;
    this.#unwatch(waiting);
    const popup = waiting.popup;
    if (popup === null) {
      return;
    }
    waiting.timer = setInterval(() => {
      if (popup.closed) {
        this.#unwatch(waiting);
        window.addEventListener("focus", this.#recheck);
        this.#recheck();
      }
    }, POPUP_POLL_MS);
  }

  #unwatch(waiting: Waiting): void {
    clearInterval(waiting.timer);
    window.removeEventListener("focus", this.#recheck);
  }

  /** Whether the wait is a Sign in again, which only a test completes: the list reads signed in already. */
  #signsInAgain({ id, authorized }: ListedConnector): boolean {
    return authorized && this.#tests.get(id)?.kind === "signIn";
  }

  /**
   * Complete the wait if the list now says the connector is signed in, or that it may not be used.
   * `by` is `"reported"` where the callback says that a sign-in was made.
   */
  readonly #recheck = (by?: Event | "reported"): void => {
    const waited = (this.#waiting as Waiting).entry;
    const { id } = waited;
    if (this.#signsInAgain(waited)) {
      this.#retest(id, by === "reported");
      return;
    }
    this.#then(this.#api.available(), (answer) => {
      const entry = answer.ok ? answer.value.find((one) => one.id === id) : undefined;
      if (entry?.authorized === true) {
        this.#signedIn(entry);
      } else if (entry !== undefined && entry.unavailableReason !== null) {
        this.#showEntry(entry, this.#strings.connectorCannotBeUsed);
      } else if (answer.ok) {
        this.#sayAfterClose("connectorWindowClosed");
      }
    });
  };

  /**
   * Complete a Sign in again by its test: the list already reads the connector
   * signed in, with the credential the server cannot use. Only its tools show that the new one works.
   */
  #retest(id: string, reported: boolean): void {
    const waiting = this.#waiting as Waiting;
    // A test asked for by a report reads the new sign-in: a close or a focus asks no second one.
    if (waiting.reported) {
      return;
    }
    waiting.reported = reported;
    const entry = waiting.entry as ConnectorEntry;
    const { reopened } = waiting;
    this.#then(this.#api.test(id), (test) => {
      waiting.reported = false;
      if (test.kind === "unavailable") {
        this.#sayNotUsable(entry, test.reason);
      } else if (test.kind === "signIn") {
        this.#sayAfterClose("connectorWindowClosed");
      } else if (test.kind === "unreachable") {
        // A reported sign-in is said at once, unless Open again has since asked for another window.
        if (reported && waiting.reopened === reopened) {
          this.#sayFound("connectorUnchecked");
        } else {
          this.#sayAfterClose("connectorUnchecked");
        }
      } else {
        this.#tests.set(id, test);
        if (test.kind === "tools") {
          this.#host.onSignedIn?.(id);
          this.#showDetail(entry, fill(this.#strings.connectorSignedIn, entry));
        } else {
          // Refused by the URL policy, which no sign-in changes: its screen gives the reason.
          this.#showDetail(entry, this.#strings.connectorRefused);
        }
      }
    });
  }

  // The connector's screen: its tools from a test.

  #showDetail(entry: ConnectorEntry, announce = "", again = false): void {
    this.#enter("detail");
    this.#shown = entry;
    const kept = this.#tests.get(entry.id);
    // It may only be older than the always-allow the list now has: a new test tells that from an end.
    if (kept?.kind === "tools" && kept.tools.some((tool) => alwaysAllowEnded(entry, tool))) {
      this.#forget(entry.id);
    }
    const cached = this.#tests.get(entry.id);
    this.#drawDetail(entry, cached, again);
    if (!again) {
      this.#host.view.announce(announce);
    }
    if (cached === undefined && testable(entry)) {
      this.#then(this.#test(entry), (test) => {
        // In place, so that what the status line says by then stays.
        const draw = (): void => this.#drawDetail(entry, test, true);
        // Drawing replaces the question, and the focus in it with it.
        if (this.#asking !== null) {
          this.#held = draw;
        } else {
          draw();
        }
      });
    }
  }

  /**
   * An editor's Sign out. It drops everyone's sign-in where the credential is
   * shared, so there it asks first; the caller's own needs no question.
   */
  #signOutOf(entry: ConnectorEntry): EndControls {
    const strings = this.#strings;
    const out = button(
      "skill-editor-btn skill-editor-btn--ghost connector-sign-out",
      strings.connectorSignOut,
    );
    out.setAttribute("part", "editor-button connector-sign-out");
    const send = (): void => {
      let unavailableReason: string | null = null;
      this.#end(
        "sign-out",
        entry,
        async () => {
          const answer = await this.#api.signOut(entry.id);
          // Read before #end forgets the test, which may be all that knows the reason.
          unavailableReason = unavailable(entry, this.#tests.get(entry.id));
          return answer;
        },
        strings.connectorSignedOut,
        (said) => this.#showDetail({ ...entry, authorized: false, unavailableReason }, said),
      );
    };
    if (!entry.sharedCredential) {
      out.addEventListener("click", send);
      this.#control(out, "sign-out");
      return { button: out, question: null };
    }
    return this.#asksFirst("sign-out", entry, out, send, [
      strings.connectorSignOutPrompt,
      strings.connectorSignOutShared,
    ]);
  }

  /** An editor's Remove, which deletes the connector: it always asks, and says so where everyone loses it. */
  #removeOf(entry: ConnectorEntry): EndControls {
    const strings = this.#strings;
    const remove = button("skill-editor-btn skill-editor-btn--danger", strings.connectorRemove);
    remove.setAttribute("part", "editor-button connector-remove");
    const send = (): void =>
      this.#end(
        "remove",
        entry,
        () => this.#api.remove(entry.id),
        strings.connectorRemoved,
        (said) => this.#showList(said),
      );
    return this.#asksFirst(
      "remove",
      entry,
      remove,
      send,
      entry.sharedCredential
        ? [strings.connectorRemoveSharedPrompt, strings.connectorRemoveSharedBody]
        : [strings.connectorRemovePrompt, strings.connectorRemoveBody],
    );
  }

  /** Have `opener` ask `prompt`, with `note` under it, and `send` only once the person agrees. */
  #asksFirst(
    kind: Ending,
    entry: ConnectorEntry,
    opener: HTMLButtonElement,
    send: () => void,
    [prompt, note]: readonly [string, string],
  ): EndControls {
    const name = `connector-${kind}`;
    const question = element("div", "routine-confirm connector-question");
    question.setAttribute("part", `${name}-question`);
    question.setAttribute("role", "group");
    question.setAttribute("aria-labelledby", `${name}-prompt`);
    question.setAttribute("aria-describedby", `${name}-note`);
    question.tabIndex = -1;
    question.hidden = true;
    const asked = element("p", "", fill(prompt, entry));
    asked.id = `${name}-prompt`;
    asked.setAttribute("part", `${name}-prompt`);
    const under = element("p", "", note);
    under.id = `${name}-note`;
    under.setAttribute("part", `${name}-note`);
    const agree = button("skill-editor-btn skill-editor-btn--danger", opener.textContent);
    agree.setAttribute("part", `editor-button ${name}-agree`);
    agree.addEventListener("click", send);
    const cancel = button(
      "skill-editor-btn skill-editor-btn--ghost",
      this.#strings.connectorCancel,
    );
    cancel.setAttribute("part", "editor-button connector-cancel");
    const leave = (): void => {
      // What was sent cannot be taken back.
      if (!ENDINGS.some((one) => one === this.#sending.now(this.#api.item(entry.id)))) {
        this.#closeQuestion(kind);
      }
    };
    cancel.addEventListener("click", leave);
    question.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        // The view's own Escape would step back to the list.
        event.stopPropagation();
        event.preventDefault();
        leave();
      }
    });
    question.append(asked, under, agree, cancel);
    opener.setAttribute("aria-expanded", "false");
    opener.addEventListener("click", () => {
      this.#ask(kind);
      // The question itself, so a key still held down cannot answer it.
      question.focus();
    });
    this.#control(opener, null);
    this.#control(agree, kind);
    this.#control(cancel, null, ENDINGS);
    return { button: opener, question };
  }

  /** Open the question of `asking` and close the other, since both sit over the footer; `null` closes both. */
  #ask(asking: Ending | null): void {
    this.#asking = asking;
    for (const [kind, { button: opener, question }] of this.#endControls) {
      if (question !== null) {
        question.hidden = kind !== asking;
        opener.setAttribute("aria-expanded", String(kind === asking));
      }
    }
  }

  /** Close the open question, drawing the test it held back, with focus on the button of `kind`. */
  #closeQuestion(kind: Ending): void {
    const held = this.#held;
    this.#held = null;
    this.#ask(null);
    held?.();
    this.#endControls.get(kind)?.button.focus();
  }

  /** Have a button of the screen being drawn wait for the connector's writes, or those of `waitsFor`. */
  #control(button: HTMLButtonElement, sends: Sending | null, waitsFor?: readonly Ending[]): void {
    this.#controls.push({ button, sends, ...(waitsFor && { waitsFor }) });
  }

  /** Send a write, `sends`, that the connector's other buttons wait for, and draw it as {@link #answered} does. */
  #write<T>(
    entry: ListedConnector,
    sends: Sending,
    answer: Promise<Answer<T>>,
    written: (value: T) => Written,
    here: (answer: Answer<T>) => void,
    done: string,
  ): void {
    const settled = this.#sending.send(this.#api.item(entry.id), sends, answer);
    this.#answered(entry, settled, written, here, done);
  }

  /**
   * Sign out of a connector, or remove it, from the editor's screen: `ended` is said once it is
   * done, by `next` on that screen, drawn again or not. Any other screen is left as it is: a
   * refusal is said in its status line, and the list is read again where it shows.
   */
  #end(
    kind: Ending,
    entry: ConnectorEntry,
    send: () => Promise<Answer<null>>,
    ended: string,
    next: (said: string) => void,
  ): void {
    if (this.#asking !== null && this.#asking !== kind) {
      // Sign out of the caller's own credential, pressed under Remove's question.
      this.#closeQuestion(kind);
    }
    const client = this.#client;
    const sending = this.#sending;
    void sending.send(this.#api.item(entry.id), kind, send()).then((answer) => {
      const anew = client !== this.#client;
      if (anew && !this.#openFor(sending)) {
        void this.refresh();
        return;
      }
      if (answer.ok) {
        this.#forget(entry.id);
      }
      if (this.#shown?.id !== entry.id) {
        // The list is read again after a refusal too: its rows waited for the answer.
        const done = anew ? "" : fill(ended, entry);
        const said = answer.ok ? done : this.#refused(answer, entry.name);
        // On its row, as the list may not be read again to say.
        if (answer.ok && kind === "remove") {
          this.#dropRow(entry.id);
        } else if (answer.ok) {
          this.#redrawRow(entry.id, { authorized: false });
        }
        this.#elsewhere(said, answer.ok);
        return;
      }
      if (answer.ok) {
        next(fill(ended, entry));
        return;
      }
      if (this.#asking !== null) {
        this.#closeQuestion(kind);
      }
      this.#host.view.announce(this.#refused(answer, anew ? entry.name : undefined));
    });
  }

  #drawDetail(entry: ConnectorEntry, test: ConnectorTest | undefined, again = false): void {
    const strings = this.#strings;
    const body: Node[] = [address(entry.url)];
    const footer: Node[] = [];
    const unusable = unavailable(entry, test);
    const toggle = button(
      "skill-editor-btn skill-editor-btn--ghost",
      entry.enabled ? strings.connectorTurnOff : strings.connectorTurnOn,
    );
    toggle.setAttribute("part", "editor-button connector-toggle");
    toggle.addEventListener("click", () => this.#setEnabled(entry, !entry.enabled));
    this.#controls = [];
    this.#control(toggle, "enabled");
    this.#endControls.clear();
    /** What holds the tool choices, which take no press while the connector is written. */
    const choosing: HTMLElement[] = [];
    const remove = this.#removeOf(entry);
    footer.push(remove.button);
    // Turning it off is never refused; turning it on is.
    if (unusable === null || entry.enabled) {
      footer.push(toggle);
    }
    if (entry.authorized) {
      const signOut = this.#signOutOf(entry);
      this.#endControls.set("sign-out", signOut);
      footer.push(signOut.button);
    }
    this.#endControls.set("remove", remove);
    if (unusable !== null) {
      body.push(reasonNotice(unusable || strings.connectorCannotBeUsed));
    } else if (!entry.authorized) {
      const connect = button(
        "skill-editor-btn skill-editor-btn--primary",
        strings.connectorConnect,
      );
      connect.setAttribute("part", "editor-button connector-action");
      connect.addEventListener("click", () => this.#connect(entry));
      this.#control(connect, null);
      body.push(notice(fill(strings.connectorNeedsAuthBody, entry)));
      footer.push(footerEnd(connect));
    } else if (entry.enabled) {
      const again = button("skill-editor-btn skill-editor-btn--ghost", strings.connectorTestAgain);
      again.setAttribute("part", "editor-button connector-test");
      again.addEventListener("click", () => {
        this.#forget(entry.id);
        this.#showDetail(entry);
      });
      this.#control(again, null);
      const end = footerEnd(again);
      end.classList.add("connector-end");
      footer.push(end);
      if (test === undefined) {
        body.push(notice(strings.connectorTesting));
      } else if (test.kind === "refused") {
        body.push(reasonNotice(test.reason));
      } else if (test.kind === "unreachable") {
        body.push(notice(strings.connectorUnreachableBody));
      } else if (test.kind === "tools") {
        end.append(this.#tools(entry, test, body, choosing));
      } else {
        const connect = button(
          "skill-editor-btn skill-editor-btn--primary",
          strings.connectorConnect,
        );
        connect.setAttribute("part", "editor-button connector-action");
        connect.addEventListener("click", () => this.#connect(entry));
        body.push(notice(fill(strings.connectorSignInAgainBody, entry)));
        this.#control(connect, null);
        end.append(connect);
      }
    }
    for (const { question } of this.#endControls.values()) {
      if (question !== null) {
        // Last in the body, over the footer: it scrolls there however short the panel is.
        body.push(question);
      }
    }
    const hold = (now: Sending | undefined): void => {
      for (const box of choosing) {
        holdFields(box, now !== undefined);
      }
    };
    this.#sending.show(this.#api.item(entry.id), this.#controls, hold, false);
    this.#host.view[again ? "redraw" : "show"]({ title: entry.name, body, footer });
  }

  /** Append the tools screen's body to `body`, and its parts with choices to `choosing`; return its Save button. */
  #tools(entry: ConnectorEntry, test: ToolsTest, body: Node[], choosing: HTMLElement[]): Node {
    const strings = this.#strings;
    const choices = new Map<string, Choice>();
    for (const tool of test.tools) {
      const on = tool.status !== "new" && entry.allowedTools.includes(tool.name);
      // A yes to the old version of a tool does not stand for the changed one, nor does one that ended.
      const always =
        on &&
        tool.status !== "changed" &&
        entry.alwaysAllowedTools.includes(tool.name) &&
        !alwaysAllowEnded(entry, tool) &&
        tool.canAlwaysAllow;
      choices.set(tool.name, { on, always });
    }
    const [head, count] = toolsHead(strings.connectorNoTools);
    const recount = (): void => {
      const on = [...choices.values()].filter((choice) => choice.on).length;
      count.textContent = fill(strings.connectorToolsOn, { on, count: test.tools.length });
    };
    const isChanged = changed(entry, test);
    if (isChanged) {
      body.push(notice(strings.connectorChangedNotice));
    }
    const isViewChanged = viewChanged(test);
    if (isViewChanged) {
      body.push(notice(strings.connectorViewChangedNotice));
    }
    const locked = test.tools.filter((tool) => !tool.canAlwaysAllow).length;
    let rule = strings.connectorAskNotice;
    if (locked > 0) {
      rule =
        locked === test.tools.length
          ? strings.connectorAlwaysForbidden
          : strings.connectorAlwaysSomeForbidden;
    }
    body.push(notice(rule));
    const list = element("div", "connector-tools");
    list.setAttribute("part", "connector-tools");
    const switches: (() => void)[] = [];
    for (const tool of test.tools) {
      const [row, turnOn] = this.#toolRow(tool, choices.get(tool.name) as Choice, recount);
      list.append(row);
      switches.push(turnOn);
    }
    // Off until the user turns one on, and never by Turn all on: each call still asks.
    const forView = test.appTools.map((tool) => {
      const on = tool.status !== "new" && entry.allowedTools.includes(tool.name);
      return { tool, choice: { on, always: false } };
    });
    for (const name of test.removed) {
      const row = toolName(name);
      row.classList.add("connector-tool--removed");
      row.setAttribute("part", "connector-tool connector-tool-removed");
      const gone = element("span", "connector-tool-desc", strings.connectorToolRemovedBody);
      gone.setAttribute("part", "editor-hint connector-tool-description");
      row.append(toolTag(strings.connectorToolRemoved, "removed"), gone);
      list.append(row);
    }
    if (test.tools.length > 0) {
      const all = button("skill-editor-btn skill-editor-btn--ghost", strings.connectorTurnAllOn);
      all.setAttribute("part", "editor-button connector-turn-all-on");
      all.addEventListener("click", () => {
        for (const turnOn of switches) {
          turnOn();
        }
      });
      head.append(all);
      recount();
    }
    body.push(head, list);
    choosing.push(head, list);
    if (forView.length > 0) {
      const box = this.#appTools(
        forView.map(({ tool, choice }) => this.#toolRow(tool, choice, () => {}, true)[0]),
      );
      body.push(box);
      choosing.push(box);
    }
    const save = button(
      "skill-editor-btn skill-editor-btn--primary",
      isChanged || isViewChanged ? strings.connectorApproveChanges : strings.connectorSave,
    );
    save.setAttribute("part", "editor-button connector-save");
    save.addEventListener("click", () => {
      const tools: object[] = test.tools.map((tool) => {
        const choice = choices.get(tool.name) as Choice;
        const always = choice.on && choice.always;
        return {
          name: tool.name,
          schemaHash: tool.schemaHash,
          allowed: choice.on,
          alwaysAllowed: always,
          // Its row started on Ask, so the person chose this one now.
          ...(always && alwaysAllowEnded(entry, tool) ? { newAlwaysAllow: true } : {}),
          // The view as reviewed approves it; a server before views gets the body it always did.
          ...(tool.viewListed ? { viewUri: tool.viewUri } : {}),
        };
      });
      // Each is echoed as listed, view and audience, so the server checks it against its listing.
      for (const { tool, choice } of forView) {
        tools.push({
          name: tool.name,
          schemaHash: tool.schemaHash,
          allowed: choice.on,
          alwaysAllowed: false,
          appOnly: true,
          viewUri: tool.viewUri,
        });
      }
      const done = fill(strings.connectorSaved, entry);
      this.#write(
        entry,
        "tools",
        this.#api.update(entry.id, { name: entry.name, tools }),
        (saved) => saved,
        (answer) => {
          if (answer.ok) {
            this.#forget(entry.id);
            this.#showList(done);
          } else if (signInGone(answer)) {
            this.#tests.set(entry.id, { kind: "signIn" });
            this.#showDetail(entry, this.#refused(answer));
          } else if (staleReview(answer)) {
            this.#forget(entry.id);
            this.#showDetail(entry, this.#refused(answer));
          } else {
            this.#host.view.announce(this.#refused(answer));
          }
        },
        done,
      );
    });
    this.#control(save, "tools");
    return save;
  }

  /** One tool's row, and a function turning it on as Turn all on does. */
  #toolRow(
    tool: ConnectorTool,
    choice: Choice,
    recount: () => void,
    forView = false,
  ): readonly [HTMLElement, () => void] {
    const strings = this.#strings;
    const row = element("div", "connector-tool");
    row.dataset["status"] = tool.status;
    const label = element("label", "skill-switch");
    label.setAttribute("part", "editor-switch connector-tool-switch");
    const text = element("span", "");
    const name = element("b", "connector-tool-name", tool.name);
    name.setAttribute("part", "editor-switch-label connector-tool-name");
    const description = element("small", "", tool.description);
    description.setAttribute("part", "editor-hint connector-tool-description");
    text.append(name, description);
    const box = input("checkbox");
    box.setAttribute("part", "editor-switch-input connector-tool-input");
    box.checked = choice.on;
    const switchName = forView ? strings.connectorToolForView : strings.connectorToolInRun;
    box.setAttribute("aria-label", fill(switchName, tool));
    label.append(text, box);
    row.append(label);
    if (tool.status !== "approved") {
      row.append(
        tool.status === "new"
          ? toolTag(strings.connectorToolNew, "new")
          : toolTag(strings.connectorToolChanged, "changed"),
      );
    } else if (tool.viewChanged) {
      row.dataset["viewChanged"] = "";
      row.append(toolTag(strings.connectorToolViewChanged, "view-changed"));
    }
    const ask = element("div", "connector-ask");
    ask.setAttribute("part", "connector-ask");
    ask.append(element("span", "", strings.connectorOnEachCall));
    if (tool.canAlwaysAllow && !forView) {
      const group = element("span", "connector-seg");
      group.setAttribute("part", "connector-seg");
      group.setAttribute("role", "group");
      group.setAttribute("aria-label", strings.connectorOnEachCall);
      const askButton = button("connector-seg-btn", strings.connectorAsk);
      const always = button("connector-seg-btn", strings.connectorAlwaysAllow);
      const paint = (): void => {
        for (const [control, pressed] of [
          [askButton, !choice.always],
          [always, choice.always],
        ] as const) {
          control.setAttribute("aria-pressed", String(pressed));
          control.setAttribute(
            "part",
            pressed ? "connector-seg-button connector-seg-button-pressed" : "connector-seg-button",
          );
        }
      };
      for (const [control, value] of [
        [askButton, false],
        [always, true],
      ] as const) {
        control.addEventListener("click", () => {
          choice.always = value;
          paint();
        });
      }
      paint();
      group.append(askButton, always);
      ask.append(group);
    } else {
      const locked = element("span", "connector-locked", strings.connectorAsksEveryTime);
      locked.setAttribute("part", "connector-locked");
      ask.append(locked);
    }
    row.append(ask);
    const show = (): void => {
      ask.hidden = !choice.on;
      row.classList.toggle("connector-tool--off", !choice.on);
      row.setAttribute("part", "connector-tool");
      if (!choice.on) {
        row.setAttribute("part", "connector-tool connector-tool-off");
      }
    };
    const sync = (): void => {
      choice.on = box.checked;
      show();
      recount();
    };
    box.addEventListener("change", sync);
    show();
    return [
      row,
      () => {
        box.checked = true;
        sync();
      },
    ];
  }
}

/** What a callback's message says of connector `id`: signed in or not, or `null` for any other message. */
function callbackSays(data: unknown, id: string): boolean | null {
  const said = (data ?? {}) as Readonly<Record<string, unknown>>;
  return said["type"] === CONNECTOR_AUTHORIZED_MESSAGE && said["id"] === id
    ? said["ok"] === true
    : null;
}

/**
 * A credential the server holds but cannot read or refresh (0.96.0), or none it holds for a caller
 * who signs in on their own (0.136.0), on a test or a save.
 */
function signInGone(answer: Refusal): boolean {
  return answer.condition === "needs_sign_in";
}

/** A refusal with the host's reason why the connector may not be used: a `409` that names no field and no status (0.140.0). */
function notUsable(answer: Refusal): boolean {
  return (
    answer.status === 409 &&
    answer.error !== null &&
    answer.field === null &&
    answer.condition === null
  );
}

/** Why the connector may not be used, by its entry or by a test since; `null` when it may. */
function unavailable(entry: ConnectorEntry, test: ConnectorTest | undefined): string | null {
  return entry.unavailableReason ?? (test?.kind === "unavailable" ? test.reason : null);
}

/** Whether the server would test it: a run would not offer it otherwise. */
function testable(entry: ConnectorEntry): boolean {
  return entry.enabled && entry.authorized && entry.unavailableReason === null;
}

/** Whether the tool's stored always-allow ended, by a test made after the entry was read: a run asks again (0.139.0). */
function alwaysAllowEnded(entry: ConnectorEntry, tool: ConnectorTool): boolean {
  return entry.alwaysAllowedTools.includes(tool.name) && tool.alwaysAllowed === false;
}

/** A save the server refused because a tool changed since its test (0.96.0). */
function staleReview(answer: Refusal): boolean {
  return answer.status === 409 && answer.field === "tools";
}

/** Whether a test's only news may be a view: an approved tool naming another view than the approved one. */
function viewChanged(test: ToolsTest): boolean {
  return test.tools.some((tool) => tool.viewChanged);
}

function readOnly(entry: ListedConnector): entry is ReadOnlyConnector {
  return (entry as ReadOnlyConnector).editable === false;
}

/** Whether the server's tools differ from the approved snapshot; a first test, with none approved, does not. */
function changed(entry: ConnectorEntry, test: ToolsTest): boolean {
  return (
    entry.approvedTools.length > 0 &&
    (test.removed.length > 0 ||
      test.tools.some((tool) => tool.status !== "approved") ||
      test.appTools.some((tool) => tool.status === "changed"))
  );
}

/** `template` with each `{key}` that `values` has replaced by its value. */
function fill(template: string, values: object): string {
  const known = values as Readonly<Record<string, unknown>>;
  return template.replace(/\{(\w+)\}/g, (whole, key: string) =>
    key in known ? String(known[key]) : whole,
  );
}

function element(tag: string, className: string, text = ""): HTMLElement {
  const node = document.createElement(tag);
  if (className !== "") {
    node.className = className;
  }
  node.textContent = text;
  return node;
}

function notice(text: string, className = "connector-notice"): HTMLElement {
  const node = element("p", `skill-notice ${className}`, text);
  node.setAttribute("part", "connector-notice");
  return node;
}

/** The host's or the URL policy's words, as text: in a row, and as a notice on the connector's screen. */
function reasonLine(text: string): HTMLElement {
  const node = element("span", "connector-reason", text);
  node.setAttribute("part", "connector-reason");
  return node;
}

function reasonNotice(text: string): HTMLElement {
  const node = notice(text, "connector-notice connector-reason");
  node.setAttribute("part", "connector-notice connector-reason");
  return node;
}

function rowBox(entry: ListedConnector, status: string): HTMLElement {
  const row = element("div", entry.enabled ? "skill-row" : "skill-row skill-row--off");
  row.setAttribute("part", "connector-row");
  if (!entry.enabled) {
    row.setAttribute("part", "connector-row connector-row-off");
  }
  row.dataset["status"] = status;
  row.dataset["row"] = entry.id;
  return row;
}

/** A row's name and host. */
function rowTexts(entry: ListedConnector): readonly HTMLElement[] {
  const line = element("span", "skill-row-line");
  const name = element("span", "skill-row-name", entry.name);
  name.setAttribute("part", "connector-name");
  line.append(name);
  const host = element("span", "skill-row-desc", entry.host);
  host.setAttribute("part", "connector-host");
  return [line, host];
}

/**
 * The state each status names as a part, since a host's rule cannot read the row's. The ones drawn
 * to be noticed share a name: each waits for the reader to connect or to review.
 */
const STATUS_STATES: Readonly<Record<string, string>> = {
  auth: "attention",
  changed: "attention",
  "sign-in": "attention",
  "view-changed": "attention",
  refused: "refused",
  unreachable: "unreachable",
  connected: "connected",
  team: "connected",
  "team-missing": "team-missing",
};

function statusBadge(status: string, text: string): HTMLElement {
  const node = element("span", "connector-status", text);
  node.setAttribute("part", "connector-status");
  const state = STATUS_STATES[status];
  if (state !== undefined) {
    node.setAttribute("part", `connector-status connector-status-${state}`);
  }
  return node;
}

/** The line that says which server a screen is about. */
function address(text: string): HTMLElement {
  const node = element("p", "connector-url", text);
  node.setAttribute("part", "connector-url");
  return node;
}

/** The line above a tool list, and the text in it. */
function toolsHead(text: string): readonly [HTMLElement, HTMLElement] {
  const head = element("div", "connector-tools-head");
  head.setAttribute("part", "connector-tools-head");
  const count = element("span", "connector-count", text);
  count.setAttribute("part", "connector-count");
  head.append(count);
  return [head, count];
}

/** The row of a tool that has a name and no switch. */
function toolName(name: string): HTMLElement {
  const row = element("div", "connector-tool");
  row.setAttribute("part", "connector-tool");
  const code = element("code", "connector-tool-name", name);
  code.setAttribute("part", "connector-tool-name");
  row.append(code);
  return row;
}

/** A tool's tag, which names its state, since a host's rule cannot read the row's. */
function toolTag(text: string, state: "new" | "changed" | "view-changed" | "removed"): HTMLElement {
  const node = element("span", "connector-tag", text);
  node.setAttribute("part", `connector-tag connector-tag-${state}`);
  return node;
}

function button(className: string, text: string): HTMLButtonElement {
  const node = element("button", className, text) as HTMLButtonElement;
  node.type = "button";
  return node;
}

function input(type: string): HTMLInputElement {
  const node = document.createElement("input");
  node.type = type;
  return node;
}

type FieldKey = "preset" | "name" | "url" | "token";

/** A field's part, with the name a host styles a refused one by. */
function inputPart(key: FieldKey, invalid: boolean): string {
  return invalid ? `connector-${key}-input connector-input-invalid` : `connector-${key}-input`;
}

/** A labelled field as the skill form draws one: its control, hint and error line. */
function field(
  key: FieldKey,
  label: string,
  control: HTMLInputElement | HTMLSelectElement,
  hint: string,
): {
  readonly wrap: HTMLElement;
  readonly control: HTMLInputElement | HTMLSelectElement;
  readonly hint: HTMLElement;
  say(error: string | null): void;
} {
  const wrap = element("div", "skill-field");
  wrap.dataset["field"] = key;
  const caption = element("label", "skill-field-label", label) as HTMLLabelElement;
  caption.setAttribute("part", "editor-label connector-field-label");
  control.id = `connector-field-${key}`;
  caption.htmlFor = control.id;
  const error = element("div", "skill-field-error");
  error.setAttribute("part", "editor-error connector-field-error");
  error.setAttribute("role", "alert");
  error.hidden = true;
  const note = element("div", "skill-field-hint", hint);
  note.setAttribute("part", "editor-hint connector-field-hint");
  wrap.append(caption, control, error, note);
  return {
    wrap,
    control,
    hint: note,
    say(message) {
      error.textContent = message ?? "";
      error.hidden = message === null;
      wrap.classList.toggle("skill-field--bad", message !== null);
      control.setAttribute("part", inputPart(key, message !== null));
    },
  };
}

/** The host's presets, `data-connector-presets` as a JSON array; anything else offers none. */
function parsePresets(raw: string | null): readonly ConnectorPreset[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw ?? "[]");
  } catch {
    return [];
  }
  return (Array.isArray(parsed) ? parsed : []).flatMap((item: unknown) => {
    const { name, url, token } = (item ?? {}) as Record<string, unknown>;
    return typeof name === "string" && typeof url === "string"
      ? [{ name, url, token: token === true }]
      : [];
  });
}

const JSON_HEADERS = { "Content-Type": "application/json" };

/**
 * The calls django-ag-ui's connectors editor, list and authorization views
 * answer (0.94.0), over the element's own authenticated `request`. Every write sends
 * a JSON body: the views check CSRF by default and refuse any other type.
 */
class ConnectorsClient {
  readonly #base: string;
  readonly #request: ConnectorsViewHost["request"];
  /** The connectors URL's own origin, resolved against the document: the only one a callback may post from. */
  readonly origin: string;

  constructor(url: string, request: ConnectorsViewHost["request"]) {
    // The item routes are `<base><id>/`; Django cannot redirect a PUT to add a slash.
    this.#base = url.endsWith("/") ? url : `${url}/`;
    this.#request = request;
    this.origin = new URL(this.#base, document.baseURI).origin;
  }

  authorizeUrl(id: string): string {
    return `${this.item(id)}authorize/`;
  }

  /** The editor's own list, which the Always allow write rebuilds its entry from. */
  list(): Promise<Answer<readonly ConnectorEntry[]>> {
    return this.#call(this.#base, { method: "GET" }, (body) => rows(body, parseEntry));
  }

  /** `available/`: every connector the caller sees, read-only ones too. It gives up in time. */
  available(): Promise<Answer<readonly ListedConnector[]>> {
    return inTime<Answer<readonly ListedConnector[]>>(
      new AbortController().signal,
      (signal) =>
        this.#call(`${this.#base}available/`, { method: "GET", signal }, (body) =>
          rows(body, parseListed),
        ),
      NO_ANSWER,
    );
  }

  /** The key goes only when set, so a create reads as it always did otherwise. */
  create(name: string, url: string, sharedCredential: boolean): Promise<Answer<ConnectorEntry>> {
    const body = sharedCredential ? { name, url, sharedCredential } : { name, url };
    return this.#write(this.#base, "POST", body, entryOrNull);
  }

  signOut(id: string): Promise<Answer<null>> {
    return this.#call(this.authorizeUrl(id), { method: "DELETE" }, () => null, true);
  }

  update(id: string, body: object): Promise<Answer<ConnectorEntry>> {
    return this.#write(this.item(id), "PUT", body, entryOrNull);
  }

  /**
   * The entry as listed, put back whole with `tool` always allowed: the PUT
   * replaces every tool's choice, so each approved tool goes back as it was.
   * `newAlwaysAllow` says which was ticked (0.139.0): one whose always-allow ended is
   * still listed among them, so the choices alone would renew nothing.
   * A tool the entry has not approved and allowed has no hash to send, so it fails.
   */
  async alwaysAllow(id: string, tool: string): Promise<AlwaysAllowOutcome> {
    const listed = await this.list();
    const entry = listed.ok ? listed.value.find((one) => one.id === id) : undefined;
    if (
      entry === undefined ||
      !entry.allowedTools.includes(tool) ||
      !entry.approvedTools.some((one) => one.name === tool)
    ) {
      return { kind: "failed" };
    }
    const tools = entry.approvedTools.map(({ name, schemaHash }) => ({
      name,
      schemaHash,
      allowed: entry.allowedTools.includes(name),
      alwaysAllowed: name === tool || entry.alwaysAllowedTools.includes(name),
      ...(name === tool ? { newAlwaysAllow: true } : {}),
    }));
    const answer = await this.update(id, { name: entry.name, tools });
    if (answer.ok) {
      return { kind: "saved" };
    }
    // A policy's refusal says why in JSON; a `403` without that is not the policy (a CSRF page).
    return (answer.status === 403 && answer.error !== null) || notUsable(answer)
      ? { kind: "forbidden", rule: answer.error }
      : { kind: "failed" };
  }

  setEnabled(id: string, enabled: boolean): Promise<Answer<ConnectorEntry>> {
    return this.#write(this.item(id), "PATCH", { enabled }, entryOrNull);
  }

  remove(id: string): Promise<Answer<null>> {
    return this.#call(this.item(id), { method: "DELETE" }, () => null, true);
  }

  /** A token preset's credential, posted to `authorize/` as `{"token": ...}` for the host's flow to read. */
  authorize(id: string, token: string): Promise<Answer<null>> {
    return this.#write(this.authorizeUrl(id), "POST", { token }, () => null, true);
  }

  /**
   * The server's tools against the approved snapshot; `422` is a refused URL, a
   * credential the server cannot use (0.96.0) a sign-in, a `409` with only a reason
   * a connector that may not be used (0.140.0), anything else no answer.
   */
  async test(id: string): Promise<ConnectorTest> {
    const url = `${this.item(id)}test/`;
    // It gives up in time: a test nobody answers would leave its screen waiting for good.
    const answer = await inTime<Answer<ConnectorTest>>(
      new AbortController().signal,
      (signal) => this.#write(url, "POST", {}, parseTest, false, signal),
      NO_ANSWER,
    );
    if (answer.ok) {
      return answer.value;
    }
    if (signInGone(answer)) {
      return { kind: "signIn" };
    }
    if (notUsable(answer)) {
      return { kind: "unavailable", reason: answer.error as string };
    }
    return answer.status === 422
      ? { kind: "refused", reason: answer.error ?? "" }
      : { kind: "unreachable" };
  }

  /** The address of one, which tells it from any other. */
  item(id: string): string {
    return `${this.#base}${encodeURIComponent(id)}/`;
  }

  #write<T>(
    url: string,
    method: string,
    body: object,
    parse: (body: unknown) => T | null,
    empty = false,
    signal: AbortSignal | null = null,
  ): Promise<Answer<T>> {
    const init = { method, headers: JSON_HEADERS, body: JSON.stringify(body), signal };
    return this.#call(url, init, parse, empty);
  }

  async #call<T>(
    url: string,
    init: RequestInit,
    parse: (body: unknown) => T | null,
    empty = false,
  ): Promise<Answer<T>> {
    let response: Response;
    try {
      response = await this.#request(url, init);
    } catch {
      return NO_ANSWER;
    }
    const body: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const { error, field, status } = (body ?? {}) as Record<string, unknown>;
      return {
        ok: false,
        status: response.status,
        error: typeof error === "string" ? error : null,
        field: typeof field === "string" ? field : null,
        condition: typeof status === "string" ? status : null,
      };
    }
    const value = parse(body);
    if (value === null && !empty) {
      return { ok: false, status: response.status, error: null, field: null, condition: null };
    }
    return { ok: true, value: value as T };
  }
}

function strings(raw: unknown): readonly string[] {
  return Array.isArray(raw) ? raw.filter((item) => typeof item === "string") : [];
}

function textOrNull(raw: unknown): string | null {
  return typeof raw === "string" ? raw : null;
}

function rows<T>(body: unknown, parse: (raw: unknown) => T[]): T[] | null {
  const listed = (body as { connectors?: unknown } | null)?.connectors;
  return Array.isArray(listed) ? listed.flatMap(parse) : null;
}

/** An `available/` row: a read-only one by its `editable: false`, any other as the editor's. */
function parseListed(raw: unknown): ListedConnector[] {
  const row = (raw ?? {}) as Record<string, unknown>;
  if (row["editable"] !== false) {
    return parseEntry(raw);
  }
  const { id, name } = row;
  if (typeof id !== "string" || typeof name !== "string") {
    return [];
  }
  return [
    {
      id,
      name,
      host: typeof row["host"] === "string" ? row["host"] : "",
      enabled: row["enabled"] !== false,
      editable: false,
      sharedCredential: row["sharedCredential"] === true,
      authorized: row["authorized"] === true,
      tools: strings(row["tools"]),
      appTools: strings(row["appTools"]),
      unavailableReason: textOrNull(row["unavailableReason"]),
    },
  ];
}

function parseEntry(raw: unknown): ConnectorEntry[] {
  const row = (raw ?? {}) as Record<string, unknown>;
  const { id, name, url } = row;
  if (typeof id !== "string" || typeof name !== "string" || typeof url !== "string") {
    return [];
  }
  const approved = Array.isArray(row["approvedTools"]) ? row["approvedTools"] : [];
  return [
    {
      id,
      name,
      url,
      host: typeof row["host"] === "string" ? row["host"] : "",
      enabled: row["enabled"] !== false,
      authorized: row["authorized"] === true,
      sharedCredential: row["sharedCredential"] === true,
      allowedTools: strings(row["allowedTools"]),
      approvedTools: approved.flatMap((tool: unknown): ApprovedConnectorTool[] => {
        const { name: toolName, schemaHash, appOnly } = (tool ?? {}) as Record<string, unknown>;
        return typeof toolName === "string" && typeof schemaHash === "string"
          ? [{ name: toolName, schemaHash, appOnly: appOnly === true }]
          : [];
      }),
      alwaysAllowedTools: strings(row["alwaysAllowedTools"]),
      unavailableReason: textOrNull(row["unavailableReason"]),
    },
  ];
}

function entryOrNull(raw: unknown): ConnectorEntry | null {
  return parseEntry(raw)[0] ?? null;
}

function parseTest(raw: unknown): ConnectorTest | null {
  const { tools, appTools, removed } = (raw ?? {}) as Record<string, unknown>;
  if (!Array.isArray(tools)) {
    return null;
  }
  return {
    kind: "tools",
    tools: parseTools(tools),
    appTools: Array.isArray(appTools) ? parseTools(appTools) : [],
    removed: strings(removed),
  };
}

/** A test's tools, as `tools` and (django-ag-ui 0.98.0) `appTools` list them alike. */
function parseTools(tools: readonly unknown[]): ConnectorTool[] {
  return tools.flatMap((item: unknown): ConnectorTool[] => {
    const tool = (item ?? {}) as Record<string, unknown>;
    const { name, schemaHash, status } = tool;
    if (typeof name !== "string" || typeof schemaHash !== "string") {
      return [];
    }
    return [
      {
        name,
        schemaHash,
        description: typeof tool["description"] === "string" ? tool["description"] : "",
        status: status === "approved" || status === "changed" ? status : "new",
        allowed: tool["allowed"] === true,
        alwaysAllowed: typeof tool["alwaysAllowed"] === "boolean" ? tool["alwaysAllowed"] : null,
        canAlwaysAllow: tool["canAlwaysAllow"] === true,
        viewUri: typeof tool["viewUri"] === "string" ? tool["viewUri"] : null,
        viewChanged: tool["viewChanged"] === true,
        viewListed: "viewUri" in tool,
      },
    ];
  });
}
