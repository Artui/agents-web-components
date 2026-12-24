import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import {
  type AgUiWidget,
  type AgUiWidgets,
  defineWidgets,
  WIDGETS_LOADED_EVENT,
  WIDGETS_TAG,
  type WidgetsLoadedDetail,
} from "../../src/widget.js";
import recorded from "../fixtures/widget_sharing.json";
import widgets from "../fixtures/widgets.json";

/**
 * A page's own content in place of the mark on a shared card: which card shows it, that a
 * read of the list leaves it and the focus in it alone, and that it fits. The lists are what
 * a released django-ag-ui answered, in which 5, 6 and 7 are shared.
 */

type Row = Record<string, unknown>;

const BASE = "/agent/widgets/";
const RECORDED = recorded.answers.list.body.widgets as Row[];

let rows: Row[];
let status: Record<string, number>;
let papers: string[];

const part = (element: Element, name: string) =>
  element.shadowRoot?.querySelector(`[part~="${name}"]`) as HTMLElement;
const cards = (list: AgUiWidgets) => [...part(list, "widgets").children] as AgUiWidget[];
const card = (list: AgUiWidgets, id: string) =>
  cards(list).find((each) => each.getAttribute("widget-id") === id) as AgUiWidget;
const words = (list: AgUiWidgets) =>
  cards(list).flatMap((each) =>
    part(each, "shared-mark").checkVisibility() ? [each.getAttribute("widget-id")] : [],
  );
const box = (element: Element) => element.getBoundingClientRect();
const without = (id: string) => rows.filter((row) => row["id"] !== id);

/** An icon and a link that says who sees the widget, as a page writes them. */
function own(id: string, text = `Finance ${id}`): HTMLElement {
  const mark = document.createElement("span");
  mark.slot = `shared-mark-${id}`;
  mark.className = "own";
  mark.innerHTML = '<svg width="12" height="12" aria-hidden="true"></svg> <a href="#who"></a>';
  (mark.lastElementChild as HTMLElement).textContent = text;
  return mark;
}
const link = (mark: HTMLElement) => mark.lastElementChild as HTMLElement;

async function mount(width: number, ...marks: HTMLElement[]): Promise<AgUiWidgets> {
  const list = document.createElement(WIDGETS_TAG) as AgUiWidgets;
  list.setAttribute("data-widgets-url", BASE);
  list.catalog = { catalogId: widgets.detail.body.catalogId, components: {}, renderers: {} };
  list.append(...marks);
  const column = document.createElement("div");
  column.style.width = `${width}px`;
  column.append(list);
  document.body.append(column);
  await vi.waitFor(() => {
    expect(cards(list)).toHaveLength(rows.length);
    for (const each of cards(list)) {
      expect(part(each, "saved").checkVisibility()).toBe(true);
    }
  });
  return list;
}

beforeEach(() => {
  defineWidgets();
  rows = RECORDED;
  status = {};
  papers = [];
  vi.stubGlobal("fetch", async (url: string) => {
    const id = url.slice(BASE.length, -1);
    const body = id === "" ? { widgets: rows } : { ...widgets.detailSnapshot.body, id };
    return new Response(JSON.stringify(body), { status: status[id] ?? 200 });
  });
  vi.stubGlobal("print", () => {
    window.dispatchEvent(new Event("beforeprint"));
    papers.push(
      ...[...document.querySelectorAll("ag-ui-print")].map(
        (paper) => paper.shadowRoot?.textContent ?? "",
      ),
    );
    window.dispatchEvent(new Event("afterprint"));
  });
});

afterEach(() => {
  document.body.replaceChildren();
  document.documentElement.style.colorScheme = "";
  vi.unstubAllGlobals();
});

describe("a page's own mark on a shared card of <ag-ui-widgets>", () => {
  it("stands in place of the word on the card of its widget, in the page's own style", async () => {
    const sheet = document.createElement("style");
    sheet.textContent = ".own a { color: rgb(1, 2, 3); }";
    const [five, one, none] = [own("5"), own("1"), own("50")];
    const list = await mount(400, sheet, five, one, none);
    await vi.waitFor(() => expect(words(list)).toEqual(["6", "7"]));
    // Not on a widget that is not shared, nor for one the list does not have.
    expect([five, one, none].map((each) => each.checkVisibility())).toEqual([true, false, false]);
    expect(getComputedStyle(link(five)).color).toBe("rgb(1, 2, 3)");
    const [title, mark, pin] = [part(card(list, "5"), "title"), five, part(card(list, "5"), "pin")];
    expect(box(mark).left).toBeGreaterThanOrEqual(box(title).right);
    expect(box(mark).right).toBeLessThanOrEqual(box(pin).left);

    const seven = own("7");
    list.append(seven);
    five.remove();
    await vi.waitFor(() => expect(words(list)).toEqual(["5", "6"]));
    expect(seven.checkVisibility()).toBe(true);
  });

  it("can be given for what the list says it has", async () => {
    const shared: string[] = [];
    document.addEventListener(
      WIDGETS_LOADED_EVENT,
      (event) => {
        const { detail } = event as CustomEvent<WidgetsLoadedDetail>;
        for (const { id, title, shared: isShared } of detail.widgets) {
          if (isShared) {
            shared.push(title);
            (event.target as Element).append(own(id));
          }
        }
      },
      { once: true },
    );
    const list = await mount(900);
    expect(shared).toEqual(["Team pipeline", "Budget, locked", "Left by someone"]);
    await vi.waitFor(() => expect(words(list)).toEqual([]));
  });

  it("leaves the word as it was where the page gives nothing", async () => {
    const list = await mount(280);
    const five = card(list, "5");
    const all = () =>
      ["header", "title", "shared-mark", "pin", "surface"].map((name) => {
        const { x, y, width, height } = box(part(five, name));
        return [name, x, y, width, height];
      });
    const before = all();
    const word = part(five, "shared-mark");
    expect([word.textContent, word.checkVisibility()]).toEqual(["Shared", true]);
    // As in 0.57.0: the word right after the title, with no slot around it.
    part(five, "title").after(word);
    expect(all()).toEqual(before);
  });

  it.each(["", " \n\u00a0"])(
    "leaves out the word that is %j, and not the page's own",
    async (blank) => {
      const mark = own("5");
      const list = await mount(400, mark);
      await vi.waitFor(() => expect(words(list)).toEqual(["6", "7"]));
      const [six, seven] = [card(list, "6"), card(list, "7")];
      const word = part(seven, "shared-mark");
      // A page that lays the word out does not bring back what is left of it.
      const sheet = document.createElement("style");
      sheet.textContent = "ag-ui-widgets::part(shared-mark) { display: inline-flex; }";
      document.body.append(sheet);
      list.strings = { sharedMark: blank };
      expect(word.checkVisibility()).toBe(false);
      expect(part(seven, "header").textContent).not.toContain("Shared");
      expect(mark.checkVisibility()).toBe(true);
      // One given while there is no word shows too, and nothing is back once it goes.
      const late = own("6");
      list.append(late);
      await vi.waitFor(() => expect(late.checkVisibility()).toBe(true));
      late.remove();
      await list.reload();
      expect(part(six, "shared-mark")).toBeNull();

      // Strings that say nothing of it have the word it had.
      list.strings = { pin: "Keep" };
      expect(part(seven, "shared-mark")).toBe(word);
      expect([word.textContent, word.checkVisibility()]).toEqual(["Shared", true]);
    },
  );

  it("comes with the list's other settings on a card that a later read adds", async () => {
    const mark = own("5");
    rows = without("5");
    const list = await mount(400, mark);
    const format = () => null;
    const displays = new Map([["send", new Map([["to", { title: "Recipient" }]])]]);
    list.formatToolPayload = format;
    list.argumentDisplays = displays;
    expect(list.widgets.map(({ id }) => id)).not.toContain("5");
    rows = RECORDED;
    await list.reload();
    const five = card(list, "5");
    expect(five.formatToolPayload).toBe(format);
    expect(five.argumentDisplays).toBe(displays);
    expect(list.widgets).toContainEqual({ id: "5", title: "Team pipeline", shared: true });
    await vi.waitFor(() => expect(mark.checkVisibility()).toBe(true));
    expect(words(list)).toEqual(["6", "7"]);
  });

  it("is taken off one card, with its word, by a hidden element", async () => {
    const none = own("5");
    none.hidden = true;
    const list = await mount(400, none);
    await vi.waitFor(() => expect(words(list)).toEqual(["6", "7"]));
    expect(none.checkVisibility()).toBe(false);
  });

  it("is the same element with the focus in it after the list is read again", async () => {
    const mark = own("5");
    const list = await mount(400, mark);
    const five = card(list, "5");
    link(mark).focus();
    const changes = new MutationObserver(() => {});
    changes.observe(list, { childList: true, subtree: true, attributes: true });
    for (const next of [RECORDED, [...RECORDED].reverse(), without("4"), RECORDED]) {
      rows = next;
      await list.reload();
      await new Promise(requestAnimationFrame);
      expect(cards(list).map((each) => each.getAttribute("widget-id"))).toEqual(
        next.map((row) => row["id"]),
      );
      expect(card(list, "5")).toBe(five);
      expect(document.activeElement).toBe(link(mark));
      expect(mark.checkVisibility()).toBe(true);
    }
    expect(changes.takeRecords()).toEqual([]);
  });

  it("hands the focus on when its card goes, and to the card when the mark does", async () => {
    const marks = [own("5"), own("6"), own("7")] as const;
    const list = await mount(400, ...marks);
    const focused = () => [
      list.shadowRoot?.activeElement?.getAttribute("widget-id"),
      list.shadowRoot?.activeElement?.shadowRoot?.activeElement?.getAttribute("part"),
    ];
    link(marks[0]).focus();
    rows = without("5");
    await list.reload();
    expect(focused()).toEqual(["6", "widget"]);

    link(marks[1]).focus();
    rows = rows.map((row) => (row["id"] === "6" ? { ...row, scope: "personal" } : row));
    await list.reload();
    expect(marks[1].checkVisibility()).toBe(false);
    expect(focused()).toEqual(["6", "widget"]);

    link(marks[2]).focus();
    status["7"] = 404;
    // The card is fetched again, and has no title to stand beside.
    list.catalog = { catalogId: widgets.detail.body.catalogId, components: {}, renderers: {} };
    await vi.waitFor(() => expect(marks[2].checkVisibility()).toBe(false));
    expect(focused()).toEqual(["7", "widget"]);
    // Nothing of the row is left, and with a button of the list's in it still no mark.
    const header = part(card(list, "7"), "header");
    expect(header.checkVisibility()).toBe(false);
    list.setAttribute("data-header-buttons", "pin share delete");
    expect(header.checkVisibility()).toBe(true);
    expect(marks[2].checkVisibility()).toBe(false);
  });

  it("does not take the focus from elsewhere when the mark goes", async () => {
    const mark = own("5");
    const field = document.createElement("input");
    const list = await mount(400, mark);
    document.body.append(field);
    field.focus();
    rows = RECORDED.map((row) => ({ ...row, scope: "personal" }));
    await list.reload();
    expect(mark.checkVisibility()).toBe(false);
    expect(document.activeElement).toBe(field);
  });

  it.each(["light", "dark"])("is reached by Tab as seen, and fits 280px, in %s", async (theme) => {
    document.documentElement.style.colorScheme = theme;
    const mark = own("5", "Finance, Sales and everyone in the Lisbon office");
    rows = RECORDED.filter((row) => row["id"] === "5");
    const list = await mount(280, mark);
    const five = card(list, "5");
    list.setAttribute("data-header-buttons", "pin print share");
    const inHeader = [
      part(five, "title"),
      mark,
      ...["pin", "print", "share"].map((n) => part(five, n)),
    ];
    const header = box(part(five, "header"));
    inHeader.forEach((each, at) => {
      const { left, right, top, bottom, width } = box(each);
      expect(width).toBeGreaterThan(0);
      expect(left).toBeGreaterThanOrEqual(header.left);
      expect(right).toBeLessThanOrEqual(header.right);
      expect(bottom).toBeLessThanOrEqual(header.bottom);
      for (const other of inHeader.slice(at + 1).map(box)) {
        const apart =
          right <= other.left || other.right <= left || bottom <= other.top || other.bottom <= top;
        expect(apart).toBe(true);
      }
    });
    expect(five.scrollWidth).toBeLessThanOrEqual(five.clientWidth);

    part(list, "widgets-print").focus();
    const order: (Element | null | undefined)[] = [];
    for (let tab = 0; tab < 4; tab += 1) {
      await userEvent.keyboard("{Tab}");
      const at = document.activeElement;
      order.push(at === list ? five.shadowRoot?.activeElement : at);
    }
    expect(order).toEqual([link(mark), ...inHeader.slice(2)]);
  });

  it("is not on the paper, and is back in its place after Print and Print all", async () => {
    const mark = own("5");
    const list = await mount(400, mark);
    link(mark).focus();
    for (const button of [part(card(list, "5"), "print"), part(list, "widgets-print")]) {
      const before = papers.length;
      button.click();
      await vi.waitFor(() => expect(papers.length).toBeGreaterThan(before));
      await vi.waitFor(() => expect(document.querySelector("ag-ui-print")).toBeNull());
    }
    // Every title of the snapshots the cards draw is there, and nothing of any mark.
    expect(papers.join()).toContain(widgets.detailSnapshot.body.title);
    expect(papers.join()).not.toMatch(/Finance|Shared/);
    expect(mark.checkVisibility()).toBe(true);
    expect(document.activeElement).toBe(link(mark));
    expect(words(list)).toEqual(["6", "7"]);
  });
});
