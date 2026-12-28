import type { Context } from "@ag-ui/core";
import { ICON_CLOSE, ICON_WIDGET, WIDGET_CONTEXT, WIDGET_INCLUDES } from "../../constants.js";
import { fillUiString } from "../fill_ui_string.js";
import { DEFAULT_UI_STRINGS, type UiStrings } from "../ui_strings.js";
import { includeOf } from "./include_of.js";
import type { WidgetInclude, WidgetReference } from "./widget_reference.js";

/** What each choice of the chip says. */
const CHOICES = {
  both: "referenceBoth",
  widget: "referenceWidget",
  data: "referenceData",
} as const satisfies Record<WidgetInclude, keyof UiStrings>;

/**
 * The saved widget the conversation is about, beside the place chip, and the
 * context entry it stands for: both say the same three things of it, and none
 * of its data.
 *
 * It holds from turn to turn until the person removes it, or the element says
 * the conversation or the user is another one. Nothing persists.
 */
export class ReferenceChip {
  readonly element: HTMLElement = document.createElement("div");
  readonly #icon: HTMLElement = document.createElement("span");
  readonly #label: HTMLElement = document.createElement("span");
  readonly #include: HTMLSelectElement = document.createElement("select");
  readonly #remove: HTMLButtonElement = document.createElement("button");
  #reference: WidgetReference | null = null;
  #user = "";
  #strings: UiStrings = DEFAULT_UI_STRINGS;

  constructor() {
    this.element.className = "reference";
    this.element.setAttribute("part", "reference");
    this.element.setAttribute("role", "group");
    this.#icon.className = "reference-icon";
    this.#icon.setAttribute("part", "reference-icon");
    this.#icon.innerHTML = ICON_WIDGET;
    this.#label.className = "reference-label";
    this.#label.setAttribute("part", "reference-label");
    this.#include.className = "reference-include";
    this.#include.setAttribute("part", "reference-include");
    this.#include.append(
      ...WIDGET_INCLUDES.map((include) => {
        const option = document.createElement("option");
        option.value = include;
        return option;
      }),
    );
    this.#remove.className = "reference-remove";
    this.#remove.setAttribute("part", "reference-remove");
    this.#remove.type = "button";
    this.#remove.innerHTML = ICON_CLOSE;
    this.element.append(this.#icon, this.#label, this.#include, this.#remove);
  }

  /** Stand after `place` and wire the controls for one connection, with the strings it resolved. */
  mount(place: HTMLElement, signal: AbortSignal, strings: UiStrings, onRemoved: () => void): void {
    this.#strings = strings;
    place.after(this.element);
    this.#include.addEventListener(
      "change",
      () => {
        const include = includeOf(this.#include.value);
        this.#reference = { ...(this.#reference as WidgetReference), include };
      },
      { signal },
    );
    this.#remove.addEventListener(
      "click",
      () => {
        this.show(null);
        onRemoved();
      },
      { signal },
    );
    this.#render();
  }

  /** Show `reference` in place of any other; null hides the chip and sends nothing. */
  show(reference: WidgetReference | null): void {
    this.#reference =
      reference === null ? null : { ...reference, include: includeOf(reference.include) };
    this.#render();
  }

  /** Take who uses the chat now: another person's reference goes, one given before they were known stays. */
  heldFor(user: string): void {
    if (this.#user !== "" && this.#user !== user) {
      this.show(null);
    }
    this.#user = user;
  }

  /** The round's context entry: which widget, and what of it, never its data. */
  context(): Context[] {
    if (this.#reference === null) {
      return [];
    }
    const { id, title, include } = this.#reference;
    return [{ description: WIDGET_CONTEXT, value: JSON.stringify({ id, title, include }) }];
  }

  #render(): void {
    const reference = this.#reference;
    const strings = this.#strings;
    this.element.hidden = reference === null;
    // The row it stands in may take a second line while it is there.
    this.element.parentElement?.toggleAttribute("data-reference", reference !== null);
    const title = reference?.title ?? "";
    const about = fillUiString(strings.referenceShared, { title });
    this.element.title = about;
    this.element.setAttribute("aria-label", about);
    this.#label.textContent = title;
    for (const option of this.#include.options) {
      option.text = strings[CHOICES[includeOf(option.value)]];
    }
    this.#include.value = includeOf(reference?.include ?? null);
    this.#include.setAttribute("aria-label", strings.referenceInclude);
    const remove = fillUiString(strings.referenceRemove, { title });
    this.#remove.title = remove;
    this.#remove.setAttribute("aria-label", remove);
  }
}
