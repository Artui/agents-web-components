import { FROZEN_PATH } from "../constants.js";
import { randomRunId } from "../core/random_run_id.js";
import { inTime } from "../core/utils.js";
import { BusyButton } from "../ui/busy/busy_button.js";
import { busyLine } from "../ui/busy/busy_line.js";
import { showLate } from "../ui/busy/show_late.js";
import { fillUiString } from "../ui/fill_ui_string.js";
import { prettifyToolName } from "../ui/progress/prettify_tool_name.js";
import { BUTTON_BOX, HOVER_LOOK, PRIMARY_LOOK } from "../ui/shell/button_parts.js";
import { FORCED_CHOSEN, FORCED_HOVER } from "../ui/shell/forced_styles.js";
import { isDotSegment, pointerTokens } from "../widget/utils.js";
import type { A2uiStrings } from "./a2ui_options.js";
import { canonicalJson } from "./canonical_json.js";
import { isObject } from "./core/is_object.js";
import type { NoticeStrings } from "./core/notice_strings.js";

/** The most characters of a surface's own text offered as a title. */
const MAX_TITLE = 80;

type Scope = "personal" | "shared";
type Mode = "live" | "snapshot";
type Modes = Readonly<Record<Scope, readonly Mode[]>>;

const SCOPES: readonly Scope[] = ["personal", "shared"];
const MODES: readonly Mode[] = ["live", "snapshot"];

type SaveStrings = Omit<A2uiStrings, keyof NoticeStrings>;

/** The English text; a host's `strings` is merged over it. */
const DEFAULT_STRINGS: SaveStrings = {
  saveOpen: "Save as a widget",
  saveAgain: "Save another widget",
  saveChecking: "Checking what can be saved...",
  saveUnavailable: "Saving is not available.",
  saveTitle: "Title",
  saveUntitled: "Widget",
  saveScope: "Who can see it",
  savePersonal: "Only me",
  saveShared: "Everyone who can see shared widgets",
  saveMode: "What it shows later",
  saveLive: "Keeps up to date",
  saveSnapshot: "Stays as it is now",
  saveSharedSnapshot: "Everyone will see this data as you see it now.",
  saveSubmit: "Save",
  saveClose: "Close",
  saveWaiting: "You can save this once the answer is finished.",
  saveWorkingLive: "Saving. This can take up to a minute.",
  saveWorkingSnapshot: "Saving...",
  saveDoneLive: "Saved.",
  saveDoneSnapshot: "Saved. It keeps the data as it is now.",
  saveFrozen: "These parts stay as they are now and will not update:",
  saveFrozenAll: "all of the data",
  saveUnbound: "These buttons will not work in the saved widget:",
  saveTitleMissing: "Give it a title.",
  saveScopeRefused: "It cannot be saved for these people.",
  saveFrozenPath: "It cannot be shared: some of its data would stay as it is now.",
  saveModeRefused: "Nothing here can be kept up to date.",
  saveOfferSnapshot: "Keep it as it is now instead",
  saveForbidden: "You may not save it this way.",
  saveNotFound: "The server does not hold this surface, so it cannot be saved.",
  saveTooMany: "Too many saves. Try again later.",
  saveTooManyUntil: "Too many saves. Try again in {minutes} min.",
  saveBusy: "It could not be saved just now. Try again.",
  saveUnanswered: "No answer came back, so it may have been saved. Check before you try again.",
  saveStillRunning: "It is still being saved. Try again in a moment: that does not save it twice.",
  saveAlreadyMade:
    "It was already saved, as it was before you changed the form. Save again to make another widget.",
  saveFailed: "It could not be saved.",
  savePinFailed: "{title} was saved, but it could not be pinned.",
};

/** `detail` of `ag-ui-widget-saved`: what was saved, as the server kept it. */
export interface WidgetSavedDetail {
  readonly id: string;
  readonly scope: "personal" | "shared";
  readonly mode: "live" | "snapshot";
}

/** What a {@link SaveControl} saves, and through what. */
export interface SaveControlOptions {
  /** The widgets URL, which the list and the save both go to. */
  readonly url: string;
  readonly threadId: string;
  /** The activity message whose surface is saved. */
  readonly messageId: string;
  readonly request: (url: string, init: RequestInit) => Promise<Response>;
  /** Merged over the English ones. */
  readonly strings: Partial<SaveStrings>;
  readonly nextId: (prefix: string) => string;
  readonly onSaved: (detail: WidgetSavedDetail) => void;
  /** Given, each widget saved is pinned too, and this hears the id of each the server pinned. */
  readonly onPinned?: ((id: string) => void) | undefined;
}

interface Saved extends WidgetSavedDetail {
  readonly frozen: readonly string[];
  readonly unbound: readonly string[];
}

interface Refusal {
  /** `null` when no answer came. */
  readonly status: number | null;
  readonly error: string | null;
  readonly field: string | null;
  /** Which of a save's two 409s it is, or why a `400` refused the scope. */
  readonly reason: string | null;
  /** The `Retry-After`, in seconds. */
  readonly wait: number | null;
}

const NO_MODES: Modes = { personal: [], shared: [] };
const NO_ANSWER: Refusal = { status: null, error: null, field: null, reason: null, wait: null };

/** One save, as each repeat of it is sent: what the person chose may change, and this may not. */
interface Attempt {
  readonly saveKey: string;
  readonly timezone: string;
  /** The surface as it was drawn, which the server takes from its own store. */
  readonly surface: string;
}

/** The `reason` of each 409, which only a server that keeps the key sends. */
const STILL_SAVING = "still_saving";
const BODY_CHANGED = "body_changed";

/** Longer than a live save may take, which its own line puts at up to a minute. */
const SAVE_TIMEOUT_MS = 120_000;

/** The form while it is open, or closed with something typed in it. */
interface Form {
  readonly element: HTMLFormElement;
  readonly fields: HTMLFieldSetElement;
  readonly title: HTMLInputElement;
  readonly titleError: HTMLElement;
  readonly scopes: HTMLElement;
  readonly scopeError: HTMLElement;
  readonly modes: HTMLElement;
  readonly modeNote: HTMLElement;
  readonly modeError: HTMLElement;
  readonly submit: HTMLButtonElement;
  readonly saving: BusyButton;
}

/**
 * The control under a drawn surface that saves it as a widget
 * (`docs/contract/widgets.md`, "Saving"): a button, the form it opens, and
 * what came of the save. The surface is not its concern; the chat's thread and
 * the activity's message name what the server saves.
 */
export class SaveControl {
  /** Hidden until {@link offer}. */
  readonly element: HTMLElement = document.createElement("div");
  readonly #options: SaveControlOptions;
  readonly #strings: SaveStrings;
  readonly #url: string;
  readonly #toggle = document.createElement("button");
  readonly #slot = document.createElement("div");
  readonly #status = document.createElement("div");
  /** Beside the status, which a save after the one that was not pinned writes over. */
  readonly #unpinned: HTMLElement;
  #form: Form | null = null;
  #modes: Modes = { personal: [], shared: [] };
  #scope: Scope = "personal";
  /** What the person picked; {@link #mode} is what the scope makes of it. */
  #picked: Mode = "live";
  #open = false;
  #held = false;
  #reading = false;
  #saving = false;
  /** Take away the line that says what may be saved is being read, or keep it from being drawn. */
  #checked: (() => void) | undefined;
  #saved = false;
  #surface = "";
  /** The save that may have been made without this hearing of it; a repeat carries its key. */
  #unsettled: Attempt | null = null;

  constructor(options: SaveControlOptions) {
    this.#options = options;
    this.#strings = { ...DEFAULT_STRINGS, ...options.strings };
    this.#url = options.url.endsWith("/") ? options.url : `${options.url}/`;
    this.element.setAttribute("part", "a2ui-save");
    this.element.hidden = true;
    const style = document.createElement("style");
    style.textContent = SAVE_STYLES;
    this.#slot.id = options.nextId("a2ui-save-form");
    this.#toggle.setAttribute("part", "a2ui-save-button");
    this.#toggle.type = "button";
    this.#toggle.textContent = this.#strings.saveOpen;
    this.#toggle.setAttribute("aria-controls", this.#slot.id);
    this.#toggle.addEventListener("click", () => {
      // Safari focuses no clicked button, and the focus is moved on only from here.
      this.#toggle.focus();
      if (this.#open) {
        this.#close();
      } else {
        void this.#show();
      }
    });
    this.#status.setAttribute("part", "a2ui-save-status");
    this.#status.setAttribute("role", "status");
    // The transcript around it is a log that says nothing by itself.
    this.#status.setAttribute("aria-live", "polite");
    this.element.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && this.#open && !event.isComposing) {
        // Escape also collapses the chat's sheet.
        event.preventDefault();
        event.stopPropagation();
        this.#close();
      }
    });
    this.#unpinned = errorLine(options.nextId);
    this.#unpinned.setAttribute("part", "a2ui-save-error a2ui-save-pin-failed");
    this.element.append(style, this.#toggle, this.#slot, this.#status);
    if (options.onPinned !== undefined) {
      this.element.append(this.#unpinned);
    }
    this.#layout();
  }

  /** Whether a redraw of the transcript must keep it: it is open, working, saved something, or may have. */
  get inUse(): boolean {
    return this.#open || this.#saving || this.#saved || this.#unsettled !== null;
  }

  /** Show it: the server may save widgets. */
  offer(): void {
    this.element.hidden = false;
  }

  /** Take what the surface shows now: drawn differently, it is another save; key order is not. */
  drew(content: unknown): void {
    this.#surface = canonicalJson(content);
  }

  /** Hold it back while the run that draws the surface is going; an open form stays, and waits. */
  hold(held: boolean): void {
    this.#held = held;
    if (!held && this.#status.textContent === this.#strings.saveWaiting) {
      this.#hush();
    }
    this.#layout();
  }

  #layout(): void {
    this.#toggle.hidden = this.#held && !this.#open;
    this.#toggle.setAttribute("aria-expanded", String(this.#open));
    this.#slot.hidden = !this.#open;
  }

  #setOpen(open: boolean): void {
    this.#open = open;
    this.#layout();
  }

  #close(): void {
    this.#checked?.();
    this.#setOpen(false);
    this.#toggle.focus();
  }

  async #show(): Promise<void> {
    this.#setOpen(true);
    if (this.#form !== null) {
      this.#reveal(this.#form);
      this.#form.title.focus();
      return;
    }
    this.#hush();
    this.#checked = showLate(this.#status, this.#strings.saveChecking);
    if (this.#reading) {
      return;
    }
    const strings = this.#strings;
    this.#reading = true;
    const modes = await inTime(
      new AbortController().signal,
      (signal) => this.#readModes(signal),
      NO_MODES,
    );
    this.#reading = false;
    this.#checked?.();
    const scope = SCOPES.find((name) => modes[name].length > 0);
    if (scope === undefined) {
      this.#setOpen(false);
      this.#say(strings.saveUnavailable);
      return;
    }
    this.#modes = modes;
    this.#scope = scope;
    this.#picked = "live";
    const form = this.#build();
    this.#form = form;
    this.#slot.replaceChildren(form.element);
    this.#draw(form);
    this.#hush();
    // Only while the person waits here: they may have closed it, or gone on to type elsewhere.
    if (this.#open) {
      this.#reveal(form);
      if (this.#toggle.matches(":focus")) {
        form.title.focus();
      }
    }
  }

  /** Bring the whole form into view, moving nothing that is in view; focusing the title follows it. */
  #reveal(form: Form): void {
    form.element.scrollIntoView({ block: "nearest" });
  }

  /** What the list says may be saved; nothing at all when it is refused or cannot be read. */
  async #readModes(signal: AbortSignal): Promise<Modes> {
    try {
      const response = await this.#options.request(this.#url, {
        method: "GET",
        headers: { Accept: "application/json" },
        signal,
      });
      const body: unknown = response.ok ? await response.json() : null;
      if (isObject(body)) {
        return offeredModes(body["modes"]);
      }
    } catch {
      // Said below, as a refusal is.
    }
    return NO_MODES;
  }

  /** The mode the form stands at: the one picked, or the other one where the scope does not offer it. */
  get #mode(): Mode {
    const offered = this.#modes[this.#scope];
    if (offered.includes(this.#picked)) {
      return this.#picked;
    }
    return this.#picked === "live" ? "snapshot" : "live";
  }

  #build(): Form {
    const strings = this.#strings;
    const { nextId } = this.#options;
    const element = document.createElement("form");
    element.setAttribute("part", "a2ui-save-form");
    element.setAttribute("aria-label", strings.saveOpen);
    element.noValidate = true;
    const fields = document.createElement("fieldset");
    fields.setAttribute("part", "a2ui-save-fields");

    const label = document.createElement("label");
    label.setAttribute("part", "a2ui-save-label");
    const title = document.createElement("input");
    title.setAttribute("part", "a2ui-save-input");
    title.type = "text";
    title.id = nextId("a2ui-save-title");
    label.htmlFor = title.id;
    label.textContent = strings.saveTitle;
    title.value = this.#suggestedTitle();
    const titleError = errorLine(nextId);
    title.setAttribute("aria-describedby", titleError.id);

    const scopes = group(strings.saveScope);
    const scopeError = errorLine(nextId);
    scopes.setAttribute("aria-describedby", scopeError.id);
    const modes = group(strings.saveMode);
    const modeNote = document.createElement("p");
    modeNote.setAttribute("part", "a2ui-save-note");
    modeNote.id = nextId("a2ui-save-note");
    const modeError = errorLine(nextId);
    modes.setAttribute("aria-describedby", `${modeNote.id} ${modeError.id}`);

    const submit = document.createElement("button");
    submit.setAttribute("part", "a2ui-save-submit");
    submit.type = "submit";
    submit.textContent = strings.saveSubmit;
    const close = document.createElement("button");
    close.setAttribute("part", "a2ui-save-close");
    close.type = "button";
    close.textContent = strings.saveClose;
    close.addEventListener("click", () => this.#close());
    const buttons = document.createElement("div");
    buttons.setAttribute("part", "a2ui-save-buttons");
    buttons.append(submit, close);

    fields.append(label, title, titleError, scopes, scopeError, modes, modeNote, modeError);
    element.append(fields, buttons);
    const form: Form = {
      element,
      fields,
      title,
      titleError,
      scopes,
      scopeError,
      modes,
      modeNote,
      modeError,
      submit,
      saving: new BusyButton(submit),
    };
    element.addEventListener("submit", (event) => {
      event.preventDefault();
      void this.#save(form);
    });
    title.addEventListener("input", () => fault(title, titleError, ""));
    for (const scope of SCOPES.filter((name) => this.#modes[name].length > 0)) {
      const text = scope === "personal" ? strings.savePersonal : strings.saveShared;
      scopes.append(
        choice("scope", text, scope === this.#scope, () => {
          this.#scope = scope;
          this.#draw(form);
        }),
      );
    }
    return form;
  }

  /** Draw what follows from the scope and the mode, and forget what was refused of the last pair. */
  #draw(form: Form): void {
    const strings = this.#strings;
    for (const old of form.modes.querySelectorAll("label")) {
      old.remove();
    }
    for (const mode of this.#modes[this.#scope]) {
      const text = mode === "live" ? strings.saveLive : strings.saveSnapshot;
      form.modes.append(
        choice("mode", text, mode === this.#mode, () => {
          this.#picked = mode;
          this.#drawNote(form);
        }),
      );
    }
    this.#drawNote(form);
  }

  #drawNote(form: Form): void {
    const told = this.#scope === "shared" && this.#mode === "snapshot";
    form.modeNote.textContent = told ? this.#strings.saveSharedSnapshot : "";
    form.scopeError.textContent = "";
    form.modeError.replaceChildren();
  }

  /** The surface's first heading, else its first text. */
  #suggestedTitle(): string {
    const drawn = this.element.parentElement;
    const texts = ["h1, h2, h3, h4, h5, h6", '[part~="a2ui-text"]'].flatMap((selector) =>
      [...(drawn?.querySelectorAll(selector) ?? [])].map((node) =>
        node.textContent.replace(/\s+/g, " ").trim(),
      ),
    );
    const text = texts.find((candidate) => candidate !== "") ?? this.#strings.saveUntitled;
    // By code point: half of a surrogate pair is a title the server refuses.
    return [...text].slice(0, MAX_TITLE).join("").trim();
  }

  async #save(form: Form): Promise<void> {
    if (this.#saving) {
      return;
    }
    const strings = this.#strings;
    const { threadId, messageId, onSaved, onPinned } = this.#options;
    if (this.#held) {
      this.#say(strings.saveWaiting);
      this.#status.scrollIntoView({ block: "nearest" });
      return;
    }
    const title = form.title.value.trim();
    if (title === "") {
      this.#hush();
      fault(form.title, form.titleError, strings.saveTitleMissing);
      form.title.focus();
      return;
    }
    const scope = this.#scope;
    const mode = this.#mode;
    this.#drawNote(form);
    fault(form.title, form.titleError, "");
    this.#working(form, true);
    this.#hush();
    this.#unpinned.textContent = "";
    this.#status.append(
      busyLine(mode === "live" ? strings.saveWorkingLive : strings.saveWorkingSnapshot),
    );
    this.#status.scrollIntoView({ block: "nearest" });
    const attempt = this.#attempt();
    const answer = await this.#post({
      threadId,
      messageId,
      title,
      scope,
      mode,
      timezone: attempt.timezone,
      saveKey: attempt.saveKey,
    });
    this.#working(form, false);
    if ("status" in answer) {
      if (leavesOpen(answer)) {
        this.#unsettled = attempt;
      } else if (answer.reason === BODY_CHANGED) {
        this.#unsettled = null;
      }
      this.#refused(form, answer, mode);
      return;
    }
    this.#unsettled = null;
    const focused = form.element.querySelector(":focus") !== null;
    this.#form = null;
    this.#slot.replaceChildren();
    this.#setOpen(false);
    if (focused) {
      this.#toggle.focus();
    }
    this.#saved = true;
    this.#toggle.textContent = strings.saveAgain;
    this.#tell(answer);
    onSaved({ id: answer.id, scope: answer.scope, mode: answer.mode });
    if (onPinned !== undefined) {
      if (await this.#pin(answer.id)) {
        onPinned(answer.id);
      } else {
        this.#unpinned.textContent = fillUiString(strings.savePinFailed, { title });
        this.#unpinned.scrollIntoView({ block: "nearest" });
      }
    }
  }

  /** Whether the server kept the pin: only a `204` says so, as for a widget's own Pin button. */
  async #pin(id: string): Promise<boolean> {
    if (isDotSegment(id)) {
      return false;
    }
    const url = `${this.#url}${encodeURIComponent(id)}/pin/`;
    const ask = async (signal: AbortSignal): Promise<boolean> =>
      (await this.#options.request(url, { method: "PUT", signal })).status === 204;
    return inTime(new AbortController().signal, (signal) => ask(signal).catch(() => false), false);
  }

  /** The unsettled save again, whatever the form says now, unless the surface is another. */
  #attempt(): Attempt {
    const surface = this.#surface;
    return this.#unsettled?.surface === surface
      ? this.#unsettled
      : { saveKey: randomRunId(), timezone: timezone(), surface };
  }

  /** Stop the form from changing under a save, keeping the focus where it can still be seen. */
  #working(form: Form, saving: boolean): void {
    this.#saving = saving;
    if (saving && form.fields.querySelector(":focus") !== null) {
      form.submit.focus();
    }
    form.fields.disabled = saving;
    form.saving.busy = saving;
  }

  #post(body: Readonly<Record<string, string>>): Promise<Saved | Refusal> {
    return inTime(
      new AbortController().signal,
      (signal) => this.#send(body, signal),
      NO_ANSWER,
      SAVE_TIMEOUT_MS,
    );
  }

  async #send(
    body: Readonly<Record<string, string>>,
    signal: AbortSignal,
  ): Promise<Saved | Refusal> {
    let response: Response;
    try {
      response = await this.#options.request(this.#url, {
        method: "POST",
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal,
      });
    } catch {
      return NO_ANSWER;
    }
    const answer: unknown = await response.json().catch(() => null);
    if (response.ok) {
      // An answer that does not say what was kept leaves as much open as none at all.
      return readSaved(answer) ?? NO_ANSWER;
    }
    const said = isObject(answer) ? answer : {};
    const wait = response.headers.get("Retry-After") ?? "";
    return {
      status: response.status,
      error: typeof said["error"] === "string" ? said["error"] : null,
      field: typeof said["field"] === "string" ? said["field"] : null,
      reason: typeof said["reason"] === "string" ? said["reason"] : null,
      wait: /^\d+$/.test(wait) ? Number(wait) : null,
    };
  }

  /** Say what was refused beside what it is about, with the form as it was typed. */
  #refused(form: Form, refusal: Refusal, mode: Mode): void {
    const strings = this.#strings;
    const waiting = form.element.querySelector(":focus") !== null;
    this.#setOpen(true);
    this.#hush();
    const beside = refusal.status === 400 ? refusal.field : null;
    let control: HTMLElement | null = null;
    if (beside === "title") {
      fault(form.title, form.titleError, refusal.error ?? strings.saveFailed);
      control = form.title;
    } else if (beside === "scope") {
      form.scopeError.textContent =
        refusal.reason === FROZEN_PATH
          ? strings.saveFrozenPath
          : (refusal.error ?? strings.saveScopeRefused);
      control = form.scopes.querySelector("input:checked");
    } else if (beside === "mode" && mode === "live") {
      form.modeError.textContent = strings.saveModeRefused;
      control = this.#offerSnapshot(form) ?? form.modes.querySelector("input:checked");
    } else {
      this.#say(this.#reason(refusal), true);
    }
    if (waiting) {
      control?.focus();
    }
  }

  /** A button that picks the snapshot, where the scope allows one; the person still saves it. */
  #offerSnapshot(form: Form): HTMLElement | null {
    if (!this.#modes[this.#scope].includes("snapshot")) {
      return null;
    }
    const offer = document.createElement("button");
    offer.setAttribute("part", "a2ui-save-offer");
    offer.type = "button";
    offer.textContent = this.#strings.saveOfferSnapshot;
    offer.addEventListener("click", () => {
      this.#picked = "snapshot";
      this.#draw(form);
      form.submit.focus();
    });
    form.modeError.append(" ", offer);
    return offer;
  }

  #reason({ status, error, reason, wait }: Refusal): string {
    const strings = this.#strings;
    if (reason === STILL_SAVING) {
      return strings.saveStillRunning;
    }
    if (reason === BODY_CHANGED) {
      return strings.saveAlreadyMade;
    }
    switch (status) {
      case 400:
        return error ?? strings.saveFailed;
      case 401:
      case 403:
        return strings.saveForbidden;
      case 404:
        return strings.saveNotFound;
      case 429:
        return wait === null
          ? strings.saveTooMany
          : fillUiString(strings.saveTooManyUntil, { minutes: Math.ceil(wait / 60) });
      case 503:
        return strings.saveBusy;
      case null:
      case 502:
      case 504:
        return strings.saveUnanswered;
      default:
        return strings.saveFailed;
    }
  }

  #say(text: string, failed = false): void {
    const line = document.createElement("p");
    line.textContent = text;
    this.#mark(failed);
    this.#status.replaceChildren(line);
    if (failed) {
      this.#status.scrollIntoView({ block: "nearest" });
    }
  }

  /** Say nothing, and leave no failure marked on the empty line. */
  #hush(): void {
    this.#mark(false);
    this.#status.replaceChildren();
  }

  /** Mark the status line as a failure or not, for these styles and as a part for a page's. */
  #mark(failed: boolean): void {
    this.#status.toggleAttribute("data-failed", failed);
    if (failed) {
      this.#status.setAttribute("part", "a2ui-save-status a2ui-save-status-failed");
    } else {
      this.#status.setAttribute("part", "a2ui-save-status");
    }
  }

  #tell({ mode, frozen, unbound }: Saved): void {
    const strings = this.#strings;
    const live = mode === "live";
    this.#say(live ? strings.saveDoneLive : strings.saveDoneSnapshot);
    if (live) {
      const names = frozen.map((path) => pointerTokens(path).join(" / ") || strings.saveFrozenAll);
      this.#list(strings.saveFrozen, names);
    }
    this.#list(strings.saveUnbound, unbound.map(prettifyToolName));
    this.#status.scrollIntoView({ block: "nearest" });
  }

  #list(heading: string, names: readonly string[]): void {
    if (names.length === 0) {
      return;
    }
    const line = document.createElement("p");
    line.textContent = heading;
    const list = document.createElement("ul");
    for (const name of names) {
      const item = document.createElement("li");
      item.textContent = name;
      list.append(item);
    }
    this.#status.append(line, list);
  }
}

/** Whether a refusal leaves it unknown if the widget was made; any other stored nothing. */
function leavesOpen({ status, reason }: Refusal): boolean {
  return status === null || status >= 500 || reason === STILL_SAVING;
}

function group(name: string): HTMLFieldSetElement {
  const fieldset = document.createElement("fieldset");
  fieldset.setAttribute("part", "a2ui-save-group");
  const legend = document.createElement("legend");
  legend.setAttribute("part", "a2ui-save-label");
  legend.textContent = name;
  fieldset.append(legend);
  return fieldset;
}

/** One radio and its words; `name` groups it within its own form. */
function choice(name: string, text: string, checked: boolean, pick: () => void): HTMLLabelElement {
  const label = document.createElement("label");
  label.setAttribute("part", "a2ui-save-option");
  const radio = document.createElement("input");
  radio.type = "radio";
  radio.name = name;
  radio.checked = checked;
  radio.addEventListener("change", pick);
  const words = document.createElement("span");
  words.textContent = text;
  label.append(radio, words);
  return label;
}

/** An empty line that is announced when something is written into it. */
function errorLine(nextId: (prefix: string) => string): HTMLElement {
  const line = document.createElement("p");
  line.setAttribute("part", "a2ui-save-error");
  line.setAttribute("role", "alert");
  line.id = nextId("a2ui-save-error");
  return line;
}

/** Say `text` beside `control` and mark it, or with none unmark it. */
function fault(control: HTMLElement, line: HTMLElement, text: string): void {
  line.textContent = text;
  if (text === "") {
    control.removeAttribute("aria-invalid");
  } else {
    control.setAttribute("aria-invalid", "true");
  }
}

/** The contract's default where the list names no modes: live in both scopes, and no snapshot. */
function offeredModes(modes: unknown): Modes {
  if (!isObject(modes)) {
    return { personal: ["live"], shared: ["live"] };
  }
  const of = (scope: Scope): readonly Mode[] => {
    const listed: unknown = modes[scope];
    return Array.isArray(listed) ? MODES.filter((mode) => listed.includes(mode)) : [];
  };
  return { personal: of("personal"), shared: of("shared") };
}

function readSaved(body: unknown): Saved | null {
  if (!isObject(body) || typeof body["id"] !== "string") {
    return null;
  }
  const scope = SCOPES.find((name) => name === body["scope"]);
  const mode = MODES.find((name) => name === body["mode"]);
  if (scope === undefined || mode === undefined) {
    return null;
  }
  return {
    id: body["id"],
    scope,
    mode,
    frozen: named(body["paths"], "path", "frozen"),
    unbound: named(body["actions"], "name", "unbound"),
  };
}

/** The `key` of each entry of `entries` with that `binding`. */
function named(entries: unknown, key: string, binding: string): readonly string[] {
  return (Array.isArray(entries) ? entries : []).flatMap((entry: unknown) =>
    isObject(entry) && entry["binding"] === binding && typeof entry[key] === "string"
      ? [entry[key]]
      : [],
  );
}

/** The browser's IANA zone, or UTC where it cannot tell: `Etc/Unknown` names none. */
function timezone(): string {
  const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
  return !timeZone || timeZone === "Etc/Unknown" ? "UTC" : timeZone;
}

/** The save control's shadow styles; only the --_* aliases, never a public token. */
const SAVE_STYLES: string = `
[part~="a2ui-save"] {
  box-sizing: border-box;
  min-width: 0;
  margin-top: 8px;
  color: var(--_fg);
  font-size: var(--_text-sm);
  overflow-wrap: anywhere;
}
[part~="a2ui-save"] p,
[part~="a2ui-save"] ul {
  margin: 0;
}
[part~="a2ui-save"] ul {
  padding-inline-start: 18px;
}
[part~="a2ui-save-button"],
[part~="a2ui-save-submit"],
[part~="a2ui-save-close"],
[part~="a2ui-save-offer"] {${BUTTON_BOX}
  max-width: 100%;
  border-radius: var(--_control-radius, 6px);
}
[part~="a2ui-save-submit"] {${PRIMARY_LOOK}
}
/* Inside a sentence. */
[part~="a2ui-save-offer"] {
  min-height: var(--_control-size-sm);
  padding-block: 1px;
}
[part~="a2ui-save"] button:hover:not(:disabled, [aria-disabled="true"]) {${HOVER_LOOK}
}
[part~="a2ui-save-form"] {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 6px;
  padding: 10px;
  border: 1px solid var(--_line-strong);
  border-radius: 8px;
}
[part~="a2ui-save-fields"],
[part~="a2ui-save-group"] {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}
[part~="a2ui-save-group"] {
  margin-top: 6px;
}
[part~="a2ui-save-fields"]:disabled {
  opacity: var(--_disabled-opacity);
}
[part~="a2ui-save-label"] {
  padding: 0;
  color: var(--_ink-2);
  font-weight: 600;
}
[part~="a2ui-save-input"] {
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  padding: 6px 10px;
  border: 1px solid var(--_border);
  border-radius: 6px;
  background: var(--_input-bg);
  color: var(--_fg);
  font: inherit;
}
[part~="a2ui-save-input"][aria-invalid="true"] {
  border-color: var(--_danger);
}
[part~="a2ui-save-option"] {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  min-width: 0;
  cursor: pointer;
}
[part~="a2ui-save-option"] input {
  flex: none;
  margin: 0;
  /* Centred on the first line of the words: 1lh reads the inherited line, 13px is the radio. */
  margin-block-start: calc((1lh - 13px) / 2);
  font: inherit;
  accent-color: var(--_accent);
}
[part~="a2ui-save-option"] span {
  min-width: 0;
}
[part~="a2ui-save-error"],
[part~="a2ui-save-status"][data-failed] {
  color: var(--_danger-text);
}
[part~="a2ui-save-error"]:empty,
[part~="a2ui-save-note"]:empty {
  display: none;
}
[part~="a2ui-save-buttons"] {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
[part~="a2ui-save-status"] p,
[part~="a2ui-save"] > p {
  margin-top: 6px;
}
[part~="a2ui-save"] :is(button, input):focus-visible {
  outline: 2px solid var(--_ring);
  outline-offset: 1px;
}
[part~="a2ui-save"][hidden],
[part~="a2ui-save"] [hidden] {
  display: none !important;
}
@media (forced-colors: active) {
  [part~="a2ui-save-submit"]:not(:disabled) {${FORCED_CHOSEN}
  }
  [part~="a2ui-save-submit"]:hover:not(:disabled, [aria-disabled="true"]) {${FORCED_HOVER}
  }
  /* A busy Save keeps the pair, so its spinner is drawn in the text's colour and the gap shows the
     fill: the ground's colour, which the gap has elsewhere, is not what is behind it here. */
  [part~="a2ui-save-submit"] > .busy-spinner {
    border-color: currentColor;
    border-top-color: transparent;
  }
}
`;
