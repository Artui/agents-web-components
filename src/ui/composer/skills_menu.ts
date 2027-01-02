import type { Skill } from "../../skills/skill.js";
import type { LazyStyles } from "../styles.js";
import type { SkillsMenuView } from "./skills_menu_view.js";

/** What the skills menu needs from the element that owns it. */
export interface SkillsMenuHost {
  /** Act on a picked skill. */
  readonly pick: (skill: Skill) => void;
  /** Splice the menu's rules into the built-in sheet, once its chunk is here. */
  readonly loaded: (styles: LazyStyles) => void;
  /** The composer, which names the palette's active row while it is open. */
  readonly input: HTMLTextAreaElement;
}

/**
 * The two skill surfaces over a single catalog: a chips row (the `chip: true`
 * subset) and a slash-command palette (all skills, filtered). Both opt-in.
 * The host appends {@link chips} and {@link palette} at once, feeds input via
 * {@link onInput} / {@link onKeydown}; the drawing is its own chunk, loaded
 * the first time either surface is enabled, and until it lands both stay
 * hidden and consume no key.
 *
 * Owned one-to-one by an `<ag-ui-chat>`, and holding no state outside the
 * instance.
 */
export class SkillsMenu {
  /** Chips row — append above the input. Hidden unless chips are enabled and present. */
  readonly chips: HTMLDivElement;
  /** The `/`-command dropdown — append in the input area. Hidden until opened. */
  readonly palette: HTMLDivElement;

  readonly #host: SkillsMenuHost;
  #view: SkillsMenuView | null = null;
  #loading = false;
  #skills: readonly Skill[] = [];
  #chipsEnabled = false;
  #slashEnabled = false;
  #manage: readonly [label: string | null, onManage: () => void] | null = null;
  /** Whether the composer changed before the drawing landed, with no close since. */
  #typed = false;

  constructor(host: SkillsMenuHost) {
    this.#host = host;
    this.chips = document.createElement("div");
    this.chips.className = "skill-chips";
    this.chips.setAttribute("part", "skill-chips");
    this.chips.hidden = true;
    this.palette = document.createElement("div");
    this.palette.className = "skill-palette";
    this.palette.id = "skill-palette";
    this.palette.setAttribute("part", "skill-palette");
    this.palette.setAttribute("role", "listbox");
    this.palette.hidden = true;
  }

  /** Replace the catalog (both surfaces re-derive from it). */
  setSkills(skills: readonly Skill[]): void {
    this.#skills = skills;
    this.#view?.setSkills(skills);
  }

  enableChips(enabled: boolean): void {
    this.#chipsEnabled = enabled;
    this.#view?.enableChips(enabled);
    this.#loadIf(enabled);
  }

  enableSlash(enabled: boolean): void {
    this.#slashEnabled = enabled;
    this.#view?.enableSlash(enabled);
    this.#loadIf(enabled);
  }

  /**
   * Put a row at the palette's foot that leaves it for the skill editor, or
   * take it away with `null`. With the row the palette opens on `/` even when
   * no skill matches, so a caller with none yet still finds where to add one.
   */
  setManage(label: string | null, onManage: () => void): void {
    this.#manage = [label, onManage];
    this.#view?.setManage(label, onManage);
  }

  /** Whether typing `/` lists a skill. */
  get offers(): boolean {
    return this.#slashEnabled && this.#skills.length > 0;
  }

  /** Whether the palette is currently open. */
  isOpen(): boolean {
    return this.#view?.isOpen() ?? false;
  }

  /**
   * React to an input value change: open + filter the palette when slash mode
   * is on and the value starts with `/`, otherwise close it. Before the
   * drawing lands, it reads what the composer holds then instead.
   */
  onInput(value: string): void {
    this.#typed = this.#view === null;
    this.#view?.onInput(value);
  }

  /**
   * Handle a keydown while the palette is open. Returns ``true`` when consumed
   * (the host should `preventDefault` and skip its own handling).
   */
  onKeydown(event: KeyboardEvent): boolean {
    return this.#view?.onKeydown(event) ?? false;
  }

  /** Close the palette, or keep one still loading from opening. */
  close(): void {
    this.#typed = false;
    this.#view?.close();
  }

  /** Load the drawing the first time a surface is enabled; a failed load waits for the next. */
  #loadIf(enabled: boolean): void {
    if (!enabled || this.#view !== null || this.#loading) {
      return;
    }
    this.#loading = true;
    // The one import() here: the menu is off by default, so a chat without it never fetches it.
    import("./skills_menu_view.js").then(
      ({ SkillsMenuView }) => {
        const { pick, input } = this.#host;
        this.#land(new SkillsMenuView(pick, input, this.chips, this.palette));
      },
      (error: unknown) => {
        this.#loading = false;
        console.warn("<ag-ui-chat>: loading the skills menu failed", error);
      },
    );
  }

  /** Hand the landed drawing everything set while it loaded. */
  #land(view: SkillsMenuView): void {
    this.#view = view;
    this.#host.loaded(view.styles);
    if (this.#manage !== null) {
      view.setManage(...this.#manage);
    }
    view.enableSlash(this.#slashEnabled);
    view.enableChips(this.#chipsEnabled);
    view.setSkills(this.#skills);
    if (this.#typed) {
      this.#typed = false;
      view.onInput(this.#host.input.value);
    }
  }
}
