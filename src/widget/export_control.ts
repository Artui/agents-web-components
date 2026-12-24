import type { OfferedData } from "../a2ui/core/offered_data.js";
import { fillUiString } from "../ui/fill_ui_string.js";
import { delimitedText } from "./delimited_text.js";
import { exportFileName } from "./export_file_name.js";
import { saveFile } from "./save_file.js";
import type { WidgetExport, WidgetExporter, WidgetStrings } from "./types.js";
import { button, markFailed, part, write } from "./utils.js";
import { DEFAULT_WIDGET_STRINGS } from "./widget_strings.js";

/** What reads the data of one component. */
type Offer = () => OfferedData | null;

/** One table or chart to choose, as it was when it was last read. */
interface Item {
  readonly offer: Offer;
  readonly name: string;
}

/** What came of the last export, said on the card. */
type Said = "exporting" | "exported" | "exportFailed" | null;

/**
 * The Export button of a card, the question it opens and the line that says what came
 * of it. The question asks which table or chart, where there are several, and in which
 * format; pressing a format exports.
 *
 * The data goes to the exporter and nowhere else: no event carries it.
 */
export class ExportControl {
  exporters: readonly WidgetExporter[] = [];
  readonly #root: ShadowRoot;
  readonly #about: () => Omit<WidgetExport, "data">;
  readonly #button = button("export");
  readonly #question = part("div", "export-question");
  readonly #prompt = part("p", "export-prompt");
  readonly #incomplete = part("p", "export-incomplete");
  readonly #choice = part("label", "export-choice");
  readonly #which = document.createElement("span");
  readonly #select = part("select", "export-item");
  readonly #formats = part("div", "export-formats");
  readonly #cancel = button("export-cancel");
  readonly #status = part("p", "export-status");
  /** What the console was told, so that a refresh does not repeat it. */
  readonly #told = new Set<string>();
  #strings: WidgetStrings = DEFAULT_WIDGET_STRINGS;
  #items: readonly Item[] = [];
  #said: Said = null;
  /** The export asked for last, the one the line is about. */
  #last = 0;

  /** `about` says what an exporter is told of the widget now, beside the data. */
  constructor(root: ShadowRoot, about: () => Omit<WidgetExport, "data">) {
    this.#root = root;
    this.#about = about;
    this.#prompt.id = "export-prompt";
    this.#prompt.classList.add("question-prompt");
    this.#incomplete.id = "export-incomplete";
    this.#question.classList.add("consent");
    this.#question.setAttribute("role", "group");
    this.#question.setAttribute("aria-labelledby", this.#prompt.id);
    this.#question.setAttribute("aria-describedby", this.#incomplete.id);
    this.#question.tabIndex = -1;
    this.#question.hidden = true;
    this.#choice.append(this.#which, this.#select);
    const buttons = document.createElement("div");
    buttons.className = "consent-buttons";
    buttons.append(this.#cancel, this.#formats);
    this.#question.append(this.#prompt, this.#incomplete, this.#choice, buttons);
    this.#status.classList.add("question-status");
    this.#status.setAttribute("role", "status");
    // Where they are placed when nothing is set, so that a new card moves nothing.
    const footer = this.#frame.querySelector(".footer") as HTMLElement;
    footer.after(this.#question, this.#status);
    footer.insertBefore(this.#button, footer.querySelector(".chat-about"));
    this.#button.addEventListener("click", () => {
      if (this.#question.hidden) {
        this.#open();
      } else {
        this.#close();
      }
    });
    this.#cancel.addEventListener("click", () => this.#close());
    this.#question.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        // A dialog the card stands in stays open.
        event.stopPropagation();
        event.preventDefault();
        this.#close();
      }
    });
  }

  get #frame(): HTMLElement {
    return this.#root.querySelector(".widget") as HTMLElement;
  }

  /** Draw it for what is offered now: with nothing to export there is no button, and an open question closes. */
  draw(offers: readonly Offer[], strings: WidgetStrings): void {
    this.#strings = strings;
    const chosen = this.#items[this.#select.selectedIndex];
    this.#items = offers.flatMap((offer) => {
      const data = this.#read(offer);
      const name = data && (data.title || data.columns.map(({ label }) => label).join(", "));
      return name === null ? [] : [{ offer, name }];
    });
    this.#button.textContent = strings.export;
    this.#write();
    if (this.#items.length === 0) {
      const held = this.#holds(this.#button);
      this.#button.hidden = true;
      this.#close();
      if (held) {
        this.#frame.focus();
      }
      return;
    }
    this.#button.hidden = false;
    this.#cancel.textContent = strings.exportCancel;
    this.#which.textContent = strings.exportWhich;
    this.#choice.hidden = this.#items.length === 1;
    const names = this.#items.map(({ name }, at) => `${at + 1}. ${name}`);
    keepWhileSame(this.#select, names, () => document.createElement("option"));
    // The one that was chosen stays so, by its name where its component was drawn again.
    const same = (is: (item: Item) => boolean): number => this.#items.findIndex(is);
    const at = same(({ offer }) => offer === chosen?.offer);
    this.#select.selectedIndex = Math.max(
      0,
      at === -1 ? same(({ name }) => name === chosen?.name) : at,
    );
    this.#drawFormats();
    if (!this.#question.hidden) {
      this.#drawLines();
    }
  }

  /** Another widget, or none: nothing said or asked of the last one stays. */
  reset(): void {
    this.#last += 1;
    this.#say(null);
  }

  #drawLines(): void {
    const { title, withheld, unread } = this.#about();
    const strings = this.#strings;
    this.#prompt.textContent = fillUiString(strings.exportPrompt, { title });
    const missing = [withheld && strings.withheld, unread && strings.unread].filter(Boolean);
    this.#incomplete.hidden = missing.length === 0;
    // Emptied too: a line that is hidden still describes the question.
    this.#incomplete.textContent =
      missing.length === 0 ? "" : [strings.exportIncomplete, ...missing].join(" ");
  }

  #drawFormats(): void {
    const labels = this.#all().map(({ label }) => label);
    keepWhileSame(this.#formats, labels, (at) => {
      const format = button("export-format");
      format.addEventListener("click", () => void this.#export(at));
      return format;
    });
  }

  /** The element's own formats, less those a host's take the place of, and the host's. */
  #all(): readonly WidgetExporter[] {
    const own = [
      this.#written("csv", this.#strings.exportCsv, "text/csv", ","),
      this.#written("tsv", this.#strings.exportTsv, "text/tab-separated-values", "\t"),
    ];
    const hosts = this.exporters;
    return [
      ...own.map((each) => hosts.find(({ id }) => id === each.id) ?? each),
      ...hosts.filter(({ id }) => !own.some((each) => each.id === id)),
    ];
  }

  #written(id: string, label: string, type: string, separator: string): WidgetExporter {
    return {
      id,
      label,
      handler: (exported) => {
        const name = exportFileName(exported, this.#strings.exportIncompleteName);
        saveFile(`${name}.${id}`, type, delimitedText(exported.data, separator));
      },
    };
  }

  /** What a component offers, or `null` for none, or for one a host's code cannot give. */
  #read(offer: Offer): OfferedData | null {
    try {
      return dataOf(offer);
    } catch (error) {
      if (!this.#told.has(String(error))) {
        this.#told.add(String(error));
        console.warn("ag-ui-widget: a component's data could not be read", error);
      }
      return null;
    }
  }

  /** Read the item chosen, and hand it over in the task of the press, as a file dialog needs. */
  async #export(at: number): Promise<void> {
    const item = this.#items[this.#select.selectedIndex] as Item;
    const exporter = this.#all()[at] as WidgetExporter;
    this.#last += 1;
    const its = this.#last;
    this.#close();
    this.#say("exporting");
    let said: Said = "exported";
    try {
      const data = dataOf(item.offer);
      if (data === null) {
        throw new Error("there is no data any more");
      }
      await exporter.handler({ ...this.#about(), data });
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        said = null;
      } else {
        said = "exportFailed";
        console.warn(`ag-ui-widget: the exporter "${exporter.id}" failed`, error);
      }
    }
    if (its === this.#last) {
      this.#say(said);
    }
  }

  #open(): void {
    // Hidden on a card with nothing to export, where a script can still click it.
    if (this.#button.hidden) {
      return;
    }
    if (this.#said !== "exporting") {
      this.#say(null);
    }
    this.#drawLines();
    this.#show(true);
    // Not its first button: a key still held down would press it.
    this.#question.focus();
  }

  #close(): void {
    const held = this.#holds(this.#question);
    this.#show(false);
    if (held) {
      (this.#button.hidden ? this.#frame : this.#button).focus();
    }
  }

  /** Whether the focus is on `element` or in it: never in a card taken off the page, which has none to give back. */
  #holds(element: HTMLElement): boolean {
    return (
      !element.hidden && this.#root.host.isConnected && element.contains(this.#root.activeElement)
    );
  }

  #show(open: boolean): void {
    this.#question.hidden = !open;
    this.#button.setAttribute("aria-expanded", String(open));
  }

  #say(said: Said): void {
    this.#said = said;
    this.#status.toggleAttribute("data-failed", said === "exportFailed");
    markFailed(this.#status, "export-status", said === "exportFailed");
    this.#write();
  }

  #write(): void {
    write(this.#status, this.#said && this.#strings[this.#said]);
  }
}

/** Fill `parent` with one child for each text, unless it has them: the focus on one, or a list held open, stays. */
function keepWhileSame(
  parent: HTMLElement,
  texts: readonly string[],
  make: (at: number) => HTMLElement,
): void {
  if (texts.join("\n") !== [...parent.children].map((each) => each.textContent).join("\n")) {
    parent.replaceChildren(
      ...texts.map((text, at) => {
        const child = make(at);
        child.textContent = text;
        return child;
      }),
    );
  }
}

/** What `offer` gives, down to its columns; `null` when no row has a value under one. */
function dataOf(offer: Offer): OfferedData | null {
  const data = offer();
  if (!data) {
    return null;
  }
  const columns = data.columns.map(({ key, label }) => ({ key, label }));
  const rows = data.rows.map((row) =>
    Object.fromEntries(
      columns.flatMap(({ key }) => (Object.hasOwn(row, key) ? [[key, row[key]]] : [])),
    ),
  );
  const some = rows.some((row) => Object.values(row).some((value) => value != null));
  return some ? { title: data.title, columns, rows } : null;
}
