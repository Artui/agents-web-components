import type { PanelView } from "../shell/panel_view.js";
import { textButton } from "../shell/text_button.js";
import { interceptLinks } from "../transcript/intercept_links.js";
import type { UiStrings } from "../ui_strings.js";
import { factList } from "../welcome/fact_list.js";

/** A part of the chat that the panel has a line for. */
export type HowFeature = "skills" | "routines" | "widgets" | "connectors";

/** What opens a feature: a call, an address, or `null` where this chat knows neither. */
export type HowOpens = (() => void) | string | null;

/** What the panel needs from the element that owns it. */
export interface HowItWorksHost {
  readonly view: PanelView;
  /** The element itself, which fires `ag-ui-link` and whose children the slot takes. */
  readonly element: HTMLElement;
  readonly strings: () => UiStrings;
  /** What a new person is told of the chat; with `needed`, never nothing. */
  readonly facts: (needed: boolean) => readonly string[];
  /** Each feature this chat has, with what opens it. */
  readonly features: () => ReadonlyMap<HowFeature, HowOpens>;
}

/**
 * How this works: what the welcome tells a new person, then a line and an Open button for each
 * feature this chat has, then what the host adds in `slot="how-it-works"`.
 */
export class HowItWorksView {
  readonly #host: HowItWorksHost;
  #open = false;

  constructor(host: HowItWorksHost) {
    this.#host = host;
  }

  /** Whether the panel shows this. */
  get isOpen(): boolean {
    return this.#open;
  }

  /** Draw it in the panel as the chat is now. */
  open(): void {
    const { view, element, strings, facts, features } = this.#host;
    const has = features();
    const added = [...element.children].some((child) => child.slot === "how-it-works");
    const told = factList(facts(has.size === 0 && !added));
    const slot = document.createElement("slot");
    slot.name = "how-it-works";
    const rows = has.size === 0 ? null : this.#rows(has);
    this.#open = true;
    view.show({
      title: strings().howItWorks,
      body: [told, rows, slot].filter((node) => node !== null),
    });
  }

  /** The panel holds something else, or nothing. */
  reset(): void {
    this.#open = false;
  }

  #rows(has: ReadonlyMap<HowFeature, HowOpens>): HTMLElement {
    const rows = box("ul", "how-rows");
    for (const [feature, opens] of has) {
      const row = box("li", "how-row");
      const words = box("div", "how-words");
      const name = box("div", "how-name");
      const text = box("div", "how-text");
      const strings = this.#host.strings();
      const said = {
        skills: [strings.skills, strings.howItWorksSkills],
        routines: [strings.routines, strings.howItWorksRoutines],
        widgets: [strings.widgets, strings.howItWorksWidgets],
        connectors: [strings.connectors, strings.howItWorksConnectors],
      }[feature];
      name.id = `ag-ui-how-${feature}`;
      [name.textContent, text.textContent] = said as [string, string];
      words.append(name, text);
      row.append(words);
      if (opens !== null) {
        row.append(this.#opener(opens, name.id));
      }
      rows.append(row);
    }
    // The page may route the one link there is, as it may a link in an answer.
    interceptLinks(rows, this.#host.element, () => null);
    return rows;
  }

  /** The Open button of the feature that the element `named` names, which its own name ends with. */
  #opener(opens: Exclude<HowOpens, null>, named: string): HTMLElement {
    const { howItWorksOpen } = this.#host.strings();
    let opener: HTMLElement = textButton("how-open", "how-open", howItWorksOpen);
    if (typeof opens === "string") {
      const link = document.createElement("a");
      link.className = opener.className;
      link.setAttribute("part", "how-open");
      link.textContent = howItWorksOpen;
      link.href = opens;
      opener = link;
    } else {
      opener.addEventListener("click", opens);
    }
    opener.id = `${named}-open`;
    opener.setAttribute("aria-labelledby", `${opener.id} ${named}`);
    return opener;
  }
}

function box(tag: string, name: string): HTMLElement {
  const el = document.createElement(tag);
  el.className = name;
  el.setAttribute("part", name);
  return el;
}
