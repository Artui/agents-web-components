import { LazyFeature } from "../../core/lazy_feature.js";
import type { LazyStyles } from "../styles.js";
import type { UiStrings } from "../ui_strings.js";
import type { ComposerMentions } from "./composer_mentions.js";
import type { MentionsMenuView } from "./mentions_menu_view.js";

/** What the mentions menu needs from the element that owns it. */
export interface MentionsMenuHost {
  readonly input: HTMLTextAreaElement;
  /** The references chosen for the text in the composer, which a pick adds to. */
  readonly held: ComposerMentions;
  /** The `data-mentions-url` route, or `null` when unset, empty or undeclared. */
  readonly url: () => string | null;
  /** The open thread, or `null` while nothing was sent in it: no server knows it then. */
  readonly thread: () => string | null;
  /** A GET as the element authenticates, through its `request()`. */
  readonly request: (url: string) => Promise<Response>;
  /** Whether another menu is open over the composer, which this one gives way to. */
  readonly blocked: () => boolean;
  readonly strings: () => UiStrings;
  /** Say something to a screen reader. */
  readonly announce: (message: string) => void;
  /** The menu wrote into the composer: do what typing does. */
  readonly changed: () => void;
  /** Splice the menu's rules into the built-in sheet, once its chunk is here. */
  readonly loaded: (styles: LazyStyles) => void;
}

/**
 * The menu that a trigger character opens over the composer, with what the
 * server offers to mention. All but its empty box is a chunk of its own, loaded
 * the first time there is a route to read; until then it takes no key.
 *
 * Owned one-to-one by an `<ag-ui-chat>`, and holding no state outside the
 * instance.
 */
export class MentionsMenu {
  /** The menu's box; append in the input area. Hidden until opened. */
  readonly palette: HTMLDivElement;

  readonly #host: MentionsMenuHost;
  readonly #view: LazyFeature<MentionsMenuView>;

  constructor(host: MentionsMenuHost) {
    this.#host = host;
    this.palette = document.createElement("div");
    this.palette.className = "skill-palette";
    this.palette.id = "mention-palette";
    this.palette.setAttribute("part", "skill-palette mention-palette");
    this.palette.hidden = true;
    this.#view = new LazyFeature(async () => {
      // import() here: a chat with no mentions route never fetches the menu.
      const { MentionsMenuView } = await import("./mentions_menu_view.js");
      const view = new MentionsMenuView(host, this.palette);
      host.loaded(view.styles);
      return view;
    });
  }

  /** Read the triggers the server offers, or drop them when there is no route to read. */
  async fetch(): Promise<void> {
    if (this.#host.url() === null) {
      this.forget();
      return;
    }
    try {
      await (await this.#view.get()).fetch();
    } catch (error) {
      console.warn("<ag-ui-chat>: loading the mentions menu failed", error);
    }
  }

  /** Drop the triggers and any read in flight: they were the previous principal's. */
  forget(): void {
    this.#view.current?.forget();
  }

  /** Whether Escape is this menu's: it shows something, or a first search is out. */
  isOpen(): boolean {
    return this.#view.current?.isOpen() ?? false;
  }

  /** The person typed: look for a mention before the caret, and search for it. */
  onInput(): void {
    this.#view.current?.onInput();
  }

  /** Handle a keydown while the menu is open. Returns `true` when consumed. */
  onKeydown(event: KeyboardEvent): boolean {
    return this.#view.current?.onKeydown(event) ?? false;
  }

  /** The text was written, by anyone: close a menu for a mention that is no longer there. */
  recheck(): void {
    this.#view.current?.recheck();
  }

  close(): void {
    this.#view.current?.close();
  }
}
