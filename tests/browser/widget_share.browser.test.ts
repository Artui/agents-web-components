import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import {
  type AgUiWidget,
  type AgUiWidgets,
  defineWidgets,
  WIDGET_ERROR_EVENT,
  WIDGETS_LOADED_EVENT,
  WIDGETS_TAG,
} from "../../src/widget.js";
import recorded from "../fixtures/widget_sharing.json";
import widgets from "../fixtures/widgets.json";

/**
 * Share and Stop sharing on a card of the list in a real engine: whether the control shows,
 * where focus goes, and that it fits its card. The list and the moves are what a released
 * django-ag-ui answered; the cards draw the recorded snapshot.
 */

interface Answer {
  readonly status: number;
  readonly body: unknown;
}

type Row = Record<string, unknown>;

const A = recorded.answers;
const BASE = "/agent/widgets/";
const LIST = "GET ";

let sent: { route: string; body: unknown }[];
let routes: Record<string, Answer[]>;

const part = (element: HTMLElement, name: string) =>
  element.shadowRoot?.querySelector(`[part="${name}"]`) as HTMLElement;
const cards = (list: AgUiWidgets) => [...part(list, "widgets").children] as AgUiWidget[];
const card = (list: AgUiWidgets, id: string) =>
  cards(list).find((each) => each.getAttribute("widget-id") === id) as AgUiWidget;
/** Each card's share button as a viewer sees it: null where nothing of it is laid out. */
const shares = (list: AgUiWidgets) =>
  cards(list).map((each) => {
    const button = part(each, "share");
    return button?.checkVisibility() ? button.textContent : null;
  });
const moves = () => sent.filter(({ route }) => route.startsWith("PATCH"));

function changed(from: Answer, change: (row: Row) => Row): Answer {
  const { widgets: rows } = from.body as { widgets: Row[] };
  return { status: 200, body: { widgets: rows.map((row) => change({ ...row })) } };
}

/** The recorded list as a server older than the route sends it: no row has `scopes`. */
const older = changed(A.list, ({ scopes: _, ...row }) => row);

async function mount(width: number, attributes: Record<string, string> = {}): Promise<AgUiWidgets> {
  const element = document.createElement(WIDGETS_TAG) as AgUiWidgets;
  element.setAttribute("data-widgets-url", BASE);
  for (const [name, value] of Object.entries(attributes)) {
    element.setAttribute(name, value);
  }
  element.catalog = {
    catalogId: widgets.detail.body.catalogId,
    components: {},
    renderers: {},
  };
  const column = document.createElement("div");
  column.style.width = `${width}px`;
  column.append(element);
  const loaded = new Promise((resolve) =>
    element.addEventListener(WIDGETS_LOADED_EVENT, resolve, { once: true }),
  );
  document.body.append(column);
  await loaded;
  await vi.waitFor(() => {
    for (const each of cards(element)) {
      expect(part(each, "saved").checkVisibility()).toBe(true);
    }
  });
  return element;
}

beforeEach(() => {
  defineWidgets();
  sent = [];
  routes = { [LIST]: [A.list] };
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const route = `${init.method} ${url.slice(BASE.length)}`;
    sent.push({ route, body: init.body ? JSON.parse(String(init.body)) : undefined });
    const queue = routes[route] ?? [];
    const { body } = widgets.detailSnapshot;
    const answer = (queue.length > 1 ? queue.shift() : queue[0]) ?? {
      status: 200,
      body: { ...body, id: url.slice(BASE.length, -1) },
    };
    return new Response(JSON.stringify(answer.body), { status: answer.status });
  });
});

afterEach(() => {
  document.body.replaceChildren();
  document.documentElement.style.colorScheme = "";
  vi.unstubAllGlobals();
});

describe("Share on a card of <ag-ui-widgets>", () => {
  it("shows where a row names the scope, and nowhere for a server or a row with no scopes", async () => {
    const list = await mount(900);
    expect(shares(list)).toEqual(["Share", "Share", "Share", null, "Stop sharing", null, null]);
    routes[LIST] = [
      changed(A.list, ({ scopes, ...row }) => (row["id"] === "1" ? row : { ...row, scopes })),
    ];
    await list.reload();
    expect(shares(list)).toEqual([null, "Share", "Share", null, "Stop sharing", null, null]);
    routes[LIST] = [older];
    await list.reload();
    expect(shares(list)).toEqual(cards(list).map(() => null));
    const unasked = await mount(900);
    expect(shares(unasked)).toEqual(cards(unasked).map(() => null));
  });

  it("changes nothing of a card where no row has scopes", async () => {
    routes[LIST] = [older];
    const list = await mount(320);
    const boxes = () =>
      cards(list).flatMap((each) =>
        [...(each.shadowRoot?.querySelectorAll("[part]") ?? [])]
          .filter((element) => !element.getAttribute("part")?.startsWith("share"))
          .map((element) => {
            const { x, y, width, height } = element.getBoundingClientRect();
            return [element.getAttribute("part"), x, y, width, height];
          }),
      );
    const before = boxes();
    let taken = 0;
    for (const each of cards(list)) {
      for (const element of each.shadowRoot?.querySelectorAll('[part^="share"]') ?? []) {
        element.remove();
        taken += 1;
      }
    }
    expect(taken).toBeGreaterThan(cards(list).length);
    expect(boxes()).toEqual(before);
  });

  it("asks first and sends nothing on Cancel or Escape, then shares and keeps the focus on the card", async () => {
    const list = await mount(400);
    const one = card(list, "1");
    const inCard = () => one.shadowRoot?.activeElement;
    for (const leave of [
      () => userEvent.click(part(one, "share-cancel")),
      () => userEvent.keyboard("{Escape}"),
    ]) {
      await userEvent.click(part(one, "share"));
      expect(part(one, "share-question").checkVisibility()).toBe(true);
      // The question itself, so a key still held down answers nothing.
      expect(inCard()).toBe(part(one, "share-question"));
      await leave();
      expect(part(one, "share-question").checkVisibility()).toBe(false);
      expect(inCard()).toBe(part(one, "share"));
    }
    expect(moves()).toEqual([]);

    routes["PATCH 1/"] = [A.shared];
    routes[LIST] = [A.listShared];
    await userEvent.click(part(one, "share"));
    await userEvent.click(part(one, "share-agree"));
    await vi.waitFor(() => expect(shares(list)[0]).toBe("Stop sharing"));
    expect(moves()).toEqual([{ route: "PATCH 1/", body: { scope: "shared" } }]);
    expect(card(list, "1")).toBe(one);
    expect(part(one, "share-question").checkVisibility()).toBe(false);
    expect(part(one, "share-status").textContent).toBe("Open invoices is shared.");
    expect(inCard()).toBe(part(one, "widget"));
  });

  it("moves the focus on from a widget taken back that the list no longer has", async () => {
    routes["PATCH 5/"] = [A.takenBackUnseen];
    const list = await mount(400);
    routes[LIST] = [A.listUnseen];
    await userEvent.click(part(card(list, "5"), "share"));
    await userEvent.click(part(card(list, "5"), "share-agree"));
    await vi.waitFor(() => expect(cards(list)).toHaveLength(6));
    expect(moves()).toEqual([{ route: "PATCH 5/", body: { scope: "personal" } }]);
    const next = card(list, "6");
    expect([list.shadowRoot?.activeElement, next.shadowRoot?.activeElement]).toEqual([
      next,
      part(next, "widget"),
    ]);
  });

  it("keeps the card and says the server's own message where it refuses", async () => {
    routes["PATCH 2/"] = [A.buttonRefused];
    const list = await mount(400);
    const errors: unknown[] = [];
    list.addEventListener(WIDGET_ERROR_EVENT, (event) =>
      errors.push((event as CustomEvent).detail),
    );
    const two = card(list, "2");
    await userEvent.click(part(two, "share"));
    await userEvent.click(part(two, "share-agree"));
    const status = part(two, "share-status");
    await vi.waitFor(() => expect(status.textContent).toBe(A.buttonRefused.body.error));
    expect(status.checkVisibility()).toBe(true);
    expect(shares(list)[1]).toBe("Share");
    expect(two.shadowRoot?.activeElement).toBe(part(two, "share"));
    expect(errors).toEqual([{ id: "2", during: "share", status: 400 }]);
  });

  it("is turned off by data-share-button, and Delete stays", async () => {
    const list = await mount(400, { "data-share-button": "false" });
    expect(shares(list)).toEqual(cards(list).map(() => null));
    expect(part(card(list, "1"), "delete").checkVisibility()).toBe(true);
    list.removeAttribute("data-share-button");
    expect(shares(list)[0]).toBe("Share");
  });

  it.each([
    ["light", 280],
    ["dark", 280],
    ["light", 335],
  ] as const)("fits its question and answer in the %s theme at %ipx", async (theme, width) => {
    document.documentElement.style.colorScheme = theme;
    const word = "unbroken".repeat(12);
    routes[LIST] = [changed(A.list, (row) => ({ ...row, title: word }))];
    routes["PATCH 3/"] = [A.buttonRefused];
    const list = await mount(width, { "chat-about": "" });
    const [three, five] = [card(list, "3"), card(list, "5")];
    const inside = (each: AgUiWidget, ...names: string[]) => {
      const frame = part(each, "widget").getBoundingClientRect();
      const boxes = names.map((name) => part(each, name).getBoundingClientRect());
      boxes.forEach((box, at) => {
        expect(box.width, names[at]).toBeGreaterThan(0);
        expect(box.left, names[at]).toBeGreaterThanOrEqual(frame.left);
        expect(box.right, names[at]).toBeLessThanOrEqual(frame.right);
        expect(box.bottom, names[at]).toBeLessThanOrEqual(frame.bottom);
        for (const other of boxes.slice(at + 1)) {
          const apart =
            box.right <= other.left ||
            other.right <= box.left ||
            box.bottom <= other.top ||
            other.bottom <= box.top;
          expect(apart, `${names[at]} over another`).toBe(true);
        }
      });
      expect(each.scrollWidth).toBeLessThanOrEqual(each.clientWidth);
    };
    const header = ["title", "pin", "print", "chat-about", "share", "delete"];
    inside(three, ...header);
    inside(five, ...header);
    const height = part(three, "widget").offsetHeight;
    await userEvent.click(part(three, "share"));
    const asked = ["share-prompt", "share-who", "share-check", "share-snapshot"];
    inside(three, ...header, "share-question");
    inside(three, ...asked, "share-cancel", "share-agree");
    await userEvent.click(part(three, "share-cancel"));
    // With nothing to ask or say, it takes no room.
    expect(part(three, "widget").offsetHeight).toBe(height);
    await userEvent.click(part(three, "share"));
    await userEvent.click(part(three, "share-agree"));
    await vi.waitFor(() => inside(three, ...header, "share-status"));
    const danger = document.createElement("i");
    danger.style.color = "var(--_danger)";
    part(three, "widget").append(danger);
    expect(getComputedStyle(part(three, "share-status")).color).toBe(
      getComputedStyle(danger).color,
    );
  });
});
