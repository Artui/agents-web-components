import { findMentionQuery } from "../../core/find_mention_query.js";
import type { MentionRef } from "../../core/mention.js";
import type { MentionMatch } from "../../core/mention_match.js";
import type { MentionQuery } from "../../core/mention_query.js";
import type { MentionTrigger } from "../../core/mention_trigger.js";
import { parseMentionMatches } from "../../core/parse_mention_matches.js";
import { parseMentionTriggers } from "../../core/parse_mention_triggers.js";
import { standingMentions } from "../../core/standing_mentions.js";
import { showLate } from "../busy/show_late.js";
import type { LazyStyles } from "../styles.js";
import { AddedSpaces } from "./added_spaces.js";
import type { MentionsMenuHost } from "./mentions_menu.js";
import { PaletteList, type PaletteRow } from "./palette_list.js";
import { SKILLS_MENU_STYLES } from "./skills_menu_styles.js";

/** How long typing pauses before a search goes out. */
const SEARCH_PAUSE_MS = 150;

/** A space or a tab, and no line break, at the start of a text. */
const SPACED = /^[^\S\r\n]/;

/** Punctuation that stands against the word before it, in any script, at the start of a text. */
const CLOSING = /^[\p{Pe}\p{Pf}\p{Terminal_Punctuation}\u2026']/u;

/** `mentions` with each one once: the last of those that name the same thing by the same text. */
function distinct(mentions: readonly MentionRef[]): readonly MentionRef[] {
  const byName = mentions.map(
    (mention) => [JSON.stringify([mention.kind, mention.id, mention.text]), mention] as const,
  );
  return [...new Map(byName).values()];
}

/**
 * What {@link MentionsMenu} loads: the triggers, the search and the drawing.
 * The rules are the `/` menu's own, in the same slot, so the two look alike.
 */
export class MentionsMenuView {
  readonly styles: LazyStyles = { skillsMenu: SKILLS_MENU_STYLES };

  readonly #host: MentionsMenuHost;
  readonly #palette: HTMLElement;
  readonly #list: PaletteList;
  #triggers: readonly MentionTrigger[] = [];
  /** The mention searched for or shown, or `null` when none is. */
  #query: MentionQuery | null = null;
  /** Where a trigger is that was answered, by a pick or Escape: it opens nothing again. */
  #settled = -1;
  /** The field's text when last looked at: `#settled` moves against it, and an undo is read from it. */
  #value = "";
  /** The mentions this menu put in or took out, whose text an undo or a redo may bring back. */
  #known: readonly MentionRef[] = [];
  /** The spaces this menu put after a name, which closing punctuation may replace. */
  readonly #spaces = new AddedSpaces();
  /** Where the selection began before the edit under way. */
  #from = 0;
  /** No search for this mention has been answered yet, and Escape is the menu's already. */
  #awaited = false;
  /** The route the triggers were last read from. */
  #route = "";
  // Bumped by every read and every search: only the newest of each may land.
  #reads = 0;
  #searches = 0;
  #pause: ReturnType<typeof setTimeout> | undefined;
  /** Ends the line that says a search is out, or is `null` while none is due. */
  #waited: (() => void) | null = null;

  constructor(host: MentionsMenuHost, palette: HTMLElement) {
    this.#host = host;
    this.#palette = palette;
    this.#list = new PaletteList(palette, ["Enter", "Tab"], host.input);
    // A press on a row would take focus out of the composer, and the caret with it.
    palette.addEventListener("mousedown", (event) => event.preventDefault());
    const { input } = host;
    input.addEventListener("beforeinput", (event) => this.#onBeforeInput(event));
    // Capturing, so that the references are right before the element looks at the text.
    input.addEventListener("input", (event) => this.#onEdit(event as InputEvent), true);
    // Moving the caret is no input event, and the mention it leaves is no longer being typed.
    input.addEventListener("keyup", () => this.recheck());
    input.addEventListener("click", () => this.recheck());
    // Nobody is at the menu once focus left, and a late answer would open one over the page.
    input.addEventListener("blur", () => this.close());
  }

  async fetch(): Promise<void> {
    const url = this.#host.url();
    // Loading the menu took a moment, in which the element may have left the page.
    if (url === null || !this.#host.input.isConnected) {
      return;
    }
    // Another route's triggers are another agent's, whether or not reading it succeeds.
    if (url !== this.#route) {
      this.forget();
      this.#route = url;
    }
    this.#reads += 1;
    const read = this.#reads;
    try {
      const triggers = parseMentionTriggers(await this.#get(url));
      if (read === this.#reads) {
        this.#triggers = triggers;
        this.#onRead();
      }
    } catch (error) {
      console.warn(`<ag-ui-chat>: reading the mentions at ${url} failed`, error);
    }
  }

  forget(): void {
    this.#reads += 1;
    this.#triggers = [];
    this.#known = [];
    this.close();
  }

  /** Whether Escape is this menu's: something is drawn, or a first search is out. */
  isOpen(): boolean {
    return this.#list.isOpen() || this.#awaited;
  }

  onInput(): void {
    const query = this.#find();
    if (query === null) {
      this.close();
      return;
    }
    // The rows of the same mention stay, with none active, so typing on does not flicker.
    if (query.start === this.#query?.start && query.trigger === this.#query.trigger) {
      this.#list.rest();
    } else {
      this.close();
      this.#awaited = true;
    }
    this.#query = query;
    this.#searches += 1;
    const search = this.#searches;
    clearTimeout(this.#pause);
    this.#pause = setTimeout(() => void this.#search(query, search), SEARCH_PAUSE_MS);
  }

  onKeydown(event: KeyboardEvent): boolean {
    // Shift+Enter is a new line and Shift+Tab the way back, with the menu open too.
    if (event.shiftKey && event.key !== "Escape") {
      return false;
    }
    const start = this.#query?.start ?? -1;
    const consumed = this.#list.onKeydown(event) || (this.#awaited && event.key === "Escape");
    if (consumed && event.key === "Escape") {
      this.close();
      this.#settled = start;
    }
    return consumed;
  }

  recheck(): void {
    // Text the page wrote ends the browser's undo, so nothing from before it comes back.
    const { value } = this.#host.input;
    if (value !== this.#value) {
      this.#known = [];
      this.#spaces.clear();
      // As with the held mentions: an append keeps the answered trigger, other text replaces it.
      if (!value.startsWith(this.#value)) {
        this.#settled = -1;
      }
    }
    const query = this.#find();
    if (query?.start !== this.#query?.start || query?.text !== this.#query?.text) {
      this.close();
    }
  }

  close(): void {
    clearTimeout(this.#pause);
    this.#endWait();
    this.#searches += 1;
    this.#query = null;
    this.#awaited = false;
    this.#list.close();
  }

  /** Look at the text as it is now, and keep `#settled` at its trigger, or drop it with that. */
  #follow(): void {
    const { value, selectionEnd } = this.#host.input;
    // An edit ends where the selection now does: a trigger at or past its old end moved with it.
    const grown = value.length - this.#value.length;
    this.#value = value;
    if (this.#settled >= Math.max(0, selectionEnd - grown)) {
      this.#settled += grown;
    }
    if (!this.#triggers.some(({ trigger }) => value.startsWith(trigger, this.#settled))) {
      this.#settled = -1;
    }
  }

  /** The mention being typed before the caret, unless it was answered already. */
  #find(): MentionQuery | null {
    this.#follow();
    const { value, selectionStart, selectionEnd } = this.#host.input;
    if (selectionStart !== selectionEnd || this.#host.blocked()) {
      return null;
    }
    const before = value.slice(0, selectionStart);
    const query = findMentionQuery(before, this.#triggers);
    if (query === null || query.start === this.#settled) {
      return null;
    }
    // The caret is back at the end of a chosen one.
    const chosen = this.#chosenBefore(value, before);
    return chosen.length >= before.length - query.start ? null : query;
  }

  /** The text of the chosen mention that ends `before`, the longest where several do. */
  #chosenBefore(value: string, before: string): string {
    return this.#host.held
      .standing(value)
      .map(({ text }) => text)
      .filter((text) => before.endsWith(text))
      .reduce((longest, text) => (text.length > longest.length ? text : longest), "");
  }

  /** The triggers landed: a mention typed while they were read is searched for now. */
  #onRead(): void {
    const { input } = this.#host;
    if ((input.getRootNode() as ShadowRoot).activeElement === input) {
      this.onInput();
    }
  }

  async #get(url: string): Promise<unknown> {
    const response = await this.#host.request(url);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    return response.json();
  }

  async #search(query: MentionQuery, search: number): Promise<void> {
    const { name, label } = query.trigger;
    this.#wait();
    let matches: readonly MentionMatch[] | null = null;
    try {
      const url = this.#host.url() as string;
      const asked = new URLSearchParams({ trigger: name, q: query.text });
      const thread = this.#host.thread();
      if (thread !== null) {
        asked.set("thread", thread);
      }
      matches = parseMentionMatches(
        await this.#get(`${url}${url.includes("?") ? "&" : "?"}${asked}`),
      );
    } catch {
      // Said in the menu below, as an answer that is no list is.
    }
    if (search !== this.#searches) {
      return;
    }
    this.#awaited = false;
    this.#endWait();
    const { mentionsFailed, mentionsNone } = this.#host.strings();
    if (matches === null) {
      this.#say(mentionsFailed);
    } else if (matches.length === 0) {
      this.#say(mentionsNone);
    } else {
      this.#palette.setAttribute("role", "listbox");
      this.#palette.setAttribute("aria-label", label);
      this.#list.show(matches.map((match) => this.#row(match)));
    }
  }

  /** Say that a search is out once it has taken a moment, unless the last rows are still there. */
  #wait(): void {
    if (this.#waited !== null || this.#list.hasRows()) {
      return;
    }
    const { mentionsSearching } = this.#host.strings();
    const note = this.#note();
    this.#waited = showLate(note, mentionsSearching, () => this.#show(note, mentionsSearching));
  }

  #endWait(): void {
    this.#waited?.();
    this.#waited = null;
  }

  #note(): HTMLElement {
    const note = document.createElement("div");
    note.className = "mention-note";
    note.setAttribute("part", "mention-note");
    return note;
  }

  /**
   * Say `text` in the menu, which closes for a string a host emptied. What it says already is not
   * announced again at each pause in typing.
   */
  #say(text: string): void {
    if (text === "") {
      this.#list.close();
      return;
    }
    if (this.#palette.textContent === text) {
      return;
    }
    const note = this.#note();
    note.textContent = text;
    this.#show(note, text);
  }

  /** Open on `note` alone. It is no option, so the box is no list, and its `text` is announced. */
  #show(note: HTMLElement, text: string): void {
    this.#palette.removeAttribute("role");
    this.#palette.removeAttribute("aria-label");
    this.#list.showNote(note);
    this.#host.announce(text);
  }

  #row(match: MentionMatch): PaletteRow {
    const item = PaletteList.item("skill-item");
    item.setAttribute("part", "skill-item mention-item");
    // Reached from the composer by the arrows; Tab chooses, so it never lands here.
    item.tabIndex = -1;
    const label = document.createElement("span");
    label.className = "skill-item-title";
    label.setAttribute("part", "skill-item-title mention-item-label");
    label.dir = "auto";
    label.textContent = match.label;
    item.appendChild(label);
    if (match.description !== undefined) {
      const desc = document.createElement("span");
      desc.className = "skill-item-desc";
      desc.setAttribute("part", "skill-item-desc mention-item-desc");
      desc.dir = "auto";
      desc.textContent = match.description;
      item.appendChild(desc);
    }
    return { item, choose: () => this.#pick(match) };
  }

  /** Whether `text` starts with closing punctuation that opens no mention. */
  #closes(text: string): boolean {
    return CLOSING.test(text) && !this.#triggers.some(({ trigger }) => text.startsWith(trigger));
  }

  /**
   * Put `match` where the mention was being typed, and the caret after it and a space. The space is
   * added unless one is there, closing punctuation follows, or it would leave a field with a limit
   * no room for a mark after it.
   */
  #pick({ id, kind, label }: MentionMatch): void {
    const { input, held } = this.#host;
    const { start, trigger } = this.#query as MentionQuery;
    const { value, selectionStart } = input;
    // One line: the field rewrites a line break its own way, and the text would not be found again.
    const text = `${trigger.trigger}${label.replace(/\s+/g, " ").trim()}`;
    const mention = { id, kind, label, text };
    this.#known = distinct([...this.#known, mention]);
    const rest = value.slice(selectionStart);
    held.add(mention, `${value.slice(0, start)}\n${rest}`);
    const end = start + text.length;
    const limit = Number(input.getAttribute("maxlength") ?? Number.POSITIVE_INFINITY);
    const isSpaced = SPACED.test(rest);
    // A straight quote opens as well as closes, and right after the name it can only close.
    const isClosed = this.#closes(rest) || rest.startsWith('"');
    if (isSpaced || isClosed || end + rest.length + 1 >= limit) {
      this.#write(text, start, selectionStart);
    } else {
      this.#write(`${text} `, start, selectionStart);
      this.#spaces.add(input.value, end);
    }
    if (isSpaced) {
      input.setSelectionRange(end + 1, end + 1);
    }
    this.#settled = start;
  }

  /**
   * Backspace at the end of a chosen mention takes all of it out, and its reference. Closing
   * punctuation typed after a space this menu added takes the place of that space, and a space typed
   * there is that space.
   */
  #onBeforeInput(event: InputEvent): void {
    const { input, held } = this.#host;
    const { value, selectionStart, selectionEnd } = input;
    this.#from = selectionStart;
    // A selection over the settled trigger takes it out, whatever is typed in its place.
    if (selectionStart <= this.#settled && this.#settled < selectionEnd) {
      this.#settled = -1;
    }
    // The menu's own deletion comes here too in WebKit, over the selection it made.
    if (selectionStart !== selectionEnd) {
      return;
    }
    const { inputType, data } = event;
    const isAfterAdded = inputType === "insertText" && this.#spaces.has(value, selectionStart - 1);
    if (isAfterAdded && data === " ") {
      event.preventDefault();
      this.#spaces.claim(selectionStart - 1);
      return;
    }
    if (isAfterAdded && data?.length === 1 && this.#closes(data)) {
      event.preventDefault();
      this.#write(data, selectionStart - 1, selectionStart);
      return;
    }
    if (inputType !== "deleteContentBackward") {
      return;
    }
    const { length } = this.#chosenBefore(value, value.slice(0, selectionStart));
    if (length === 0) {
      return;
    }
    event.preventDefault();
    this.#known = distinct([...this.#known, ...held.standing(value)]);
    this.#write("", selectionStart - length, selectionStart);
    held.replace(held.standing(input.value));
  }

  /**
   * Put `text` in place of `start` to `end`, as typing does. `execCommand` is deprecated, and is
   * the only way for a script to edit a field that Undo takes back: `setRangeText` ends the undo
   * of all that was typed before it.
   */
  #write(text: string, start: number, end: number): void {
    const { input, changed } = this.#host;
    const limit = input.getAttribute("maxlength");
    input.focus();
    input.setSelectionRange(start, end);
    // The limit would cut a name short, and what is left of it is no mention.
    input.removeAttribute("maxlength");
    // Its input event does what `changed` does. A document without the command has no undo either.
    if (!document.execCommand?.(text === "" ? "delete" : "insertText", false, text)) {
      input.setRangeText(text, start, end, "end");
      this.#onTyped();
      changed();
    }
    if (limit !== null) {
      input.setAttribute("maxlength", limit);
    }
    // Chromium adds what is typed next to this step unless the selection is set, even to where the
    // caret already is, and Undo would then take both back at once.
    const caret = start + text.length;
    input.setSelectionRange(caret, caret);
  }

  #onEdit({ inputType }: InputEvent): void {
    const { value } = this.#host.input;
    if (inputType === "historyUndo") {
      this.#spaces.undone(value);
      this.#onHistory();
    } else if (inputType === "historyRedo") {
      this.#spaces.redone(value);
      this.#onHistory();
    } else {
      this.#onTyped();
    }
  }

  #onTyped(): void {
    const { value, selectionEnd } = this.#host.input;
    this.#spaces.edited(this.#value, value, this.#from, selectionEnd);
  }

  /** After an undo or a redo, hold the references of the text that is there now. */
  #onHistory(): void {
    const { input, held } = this.#host;
    const { value, selectionStart, selectionEnd } = input;
    const before = this.#value;
    const kept = held.standing(before);
    const known = distinct([...this.#known, ...held.standing(value), ...kept]);
    const stood = standingMentions(before, known);
    // A text that came back is whole again, unless two were chosen by it: either could be meant.
    const standing = standingMentions(value, known).filter((mention) =>
      stood.includes(mention)
        ? kept.includes(mention)
        : known.every((other) => other === mention || other.text !== mention.text),
    );
    held.replace(standing);

    // A space this menu added goes with the name before it.
    const isAfterSpace = this.#spaces.has(value, selectionEnd - 1);
    const end = isAfterSpace ? selectionEnd - 1 : selectionEnd;
    const typed = value.slice(0, end);
    const { length } = this.#chosenBefore(value, typed);
    const start = length > 0 ? end - length : findMentionQuery(typed, this.#triggers)?.start;
    // The browser selects what the edit replaced, and the person had the caret after it.
    if (start === selectionStart || end === selectionStart) {
      input.setSelectionRange(selectionEnd, selectionEnd);
    }

    const isSettled = (mentions: readonly MentionRef[]) =>
      mentions.some(({ text }) => this.#value.startsWith(text, this.#settled));
    const wasSettled = isSettled(kept);
    this.#follow();
    if (length > 0) {
      this.#settled = end - length;
    } else if (wasSettled && !isSettled(standing)) {
      // The pick was taken back: its mention is being typed again.
      this.#settled = -1;
    }
  }
}
