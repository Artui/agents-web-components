import type { Skill } from "../../skills/skill.js";
import type { LazyStyles } from "../styles.js";
import { PaletteList, type PaletteRow } from "./palette_list.js";
import { SKILLS_MENU_STYLES } from "./skills_menu_styles.js";

/**
 * The two skill surfaces over a single catalog, drawn into the chips row and
 * the palette {@link SkillsMenu} mounted: a chips row (the `chip: true` subset)
 * and a slash-command palette (all skills, filtered). The module the menu's
 * chunk starts from, so the drawing and its rules arrive together.
 */
export class SkillsMenuView {
  /** Chips row. Hidden unless chips are enabled and present. */
  readonly chips: HTMLDivElement;
  /** The `/`-command dropdown. Hidden until opened. */
  readonly palette: HTMLDivElement;
  /** The menu's rules, for the built-in sheet's slot. */
  readonly styles: LazyStyles = { skillsMenu: SKILLS_MENU_STYLES };

  readonly #onPick: (skill: Skill) => void;
  readonly #list: PaletteList;
  #skills: readonly Skill[] = [];
  #chipsEnabled = false;
  #slashEnabled = false;
  #manage: { readonly label: string; readonly onManage: () => void } | null = null;

  constructor(
    onPick: (skill: Skill) => void,
    input: HTMLTextAreaElement,
    chips: HTMLDivElement,
    palette: HTMLDivElement,
  ) {
    this.#onPick = onPick;
    this.chips = chips;
    this.palette = palette;
    this.#list = new PaletteList(palette, ["Enter"], input);
  }

  /** Replace the catalog (both surfaces re-derive from it). */
  setSkills(skills: readonly Skill[]): void {
    this.#skills = skills;
    this.#renderChips();
  }

  enableChips(enabled: boolean): void {
    this.#chipsEnabled = enabled;
    this.#renderChips();
  }

  enableSlash(enabled: boolean): void {
    this.#slashEnabled = enabled;
  }

  /**
   * Put a row at the palette's foot that leaves it for the skill editor, or
   * take it away with `null`. With the row the palette opens on `/` even when
   * no skill matches, so a caller with none yet still finds where to add one.
   */
  setManage(label: string | null, onManage: () => void): void {
    this.#manage = label === null ? null : { label, onManage };
  }

  /** Whether the palette is currently open. */
  isOpen(): boolean {
    return this.#list.isOpen();
  }

  /**
   * React to an input value change: open + filter the palette when slash mode
   * is on and the value starts with `/`, otherwise close it.
   */
  onInput(value: string): void {
    if (this.#slashEnabled && value.startsWith("/")) {
      this.#open(value.slice(1));
    } else {
      this.close();
    }
  }

  /**
   * Handle a keydown while the palette is open. Returns ``true`` when consumed
   * (the host should `preventDefault` and skip its own handling).
   */
  onKeydown(event: KeyboardEvent): boolean {
    return this.#list.onKeydown(event);
  }

  /** Close the palette. */
  close(): void {
    this.#list.close();
  }

  #open(query: string): void {
    const needle = query.trim().toLowerCase();
    const matches = this.#skills.filter(
      (skill) =>
        skill.name.toLowerCase().includes(needle) || skill.title.toLowerCase().includes(needle),
    );
    // Unmatched text is a message to send, so the row stands alone only under a bare `/`.
    if (matches.length === 0 && (this.#manage === null || needle !== "")) {
      this.close();
      return;
    }
    this.#list.show([...matches.map((skill) => this.#row(skill)), ...this.#manageRow()]);
  }

  #renderChips(): void {
    this.chips.replaceChildren();
    const chipSkills = this.#chipsEnabled
      ? this.#skills.filter((skill) => skill.chip === true)
      : [];
    this.chips.hidden = chipSkills.length === 0;
    for (const skill of chipSkills) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "skill-chip";
      button.setAttribute("part", "skill-chip");
      button.textContent = skill.title;
      // The chip stays a label — it is a one-click affordance, not something to
      // memorise — but naming the command it stands for makes the two
      // discoverable as the same thing.
      button.title = `/${skill.name}`;
      button.addEventListener("click", () => {
        this.close();
        this.#onPick(skill);
      });
      this.chips.appendChild(button);
    }
  }

  #row(skill: Skill): PaletteRow {
    const item = PaletteList.item("skill-item");
    item.setAttribute("part", "skill-item");
    const title = document.createElement("span");
    title.className = "skill-item-title";
    title.setAttribute("part", "skill-item-title");

    // The token leads, because it is the thing the user has to type. A row
    // showing only the label taught the label and not the command, so the
    // palette could not be used to learn its own vocabulary.
    const token = document.createElement("code");
    token.className = "skill-item-token";
    token.setAttribute("part", "skill-item-token");
    token.textContent = `/${skill.name}`;
    title.append(token, document.createTextNode(` ${skill.title}`));
    item.appendChild(title);

    if (skill.description !== undefined) {
      const desc = document.createElement("span");
      desc.className = "skill-item-desc";
      desc.setAttribute("part", "skill-item-desc");
      desc.textContent = skill.description;
      item.appendChild(desc);
    }
    return { item, choose: () => this.#onPick(skill) };
  }

  /** The row that leaves for the skill editor, or nothing without one. */
  #manageRow(): PaletteRow[] {
    if (this.#manage === null) {
      return [];
    }
    const { label, onManage } = this.#manage;
    const item = PaletteList.item("skill-item skill-item--manage");
    item.setAttribute("part", "skill-item skill-manage");
    item.textContent = label;
    return [{ item, choose: onManage }];
  }
}
