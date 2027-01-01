import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { validateBody } from "../src/conformance/validate.js";
import { WIDGET_ERROR_EVENT, WIDGETS_TAG } from "../src/constants.js";
import type { AgUiWidget } from "../src/widget/ag_ui_widget.js";
import type { AgUiWidgets } from "../src/widget/ag_ui_widgets.js";
import { defineWidgets } from "../src/widget/define_widgets.js";
import recorded from "./fixtures/widget_sharing.json";
import widgets from "./fixtures/widgets.json";

/**
 * Share and Stop sharing on a card of `<ag-ui-widgets>`, over the list and the moves a
 * released django-ag-ui answered (`scripts/record_widget_sharing_fixture.py`). In that list
 * 1, 2 and 3 can be shared, 5 can be taken back, and 4, 6 and 7 cannot be moved: 4 for a
 * frozen path. 5, 6 and 7 are shared, and 6 is the one this viewer may not delete.
 */

interface Answer {
  readonly status: number;
  readonly body: unknown;
}

type Row = Record<string, unknown> & { readonly id: string };

const A = recorded.answers;
const BASE = "/agent/widgets/";
const LIST = `GET ${BASE}`;
const CATALOG = { catalogId: widgets.detail.body.catalogId, components: {}, renderers: {} };
const ANSWERED = "ag-ui-widgets-loaded";
const CANNOT = "It cannot be shared: some of its data stays as it was saved.";

const patch = (id: string) => `PATCH ${BASE}${id}/`;

/** A recorded list with rows changed or dropped. */
function list(change: (row: Row) => Row | null, from: Answer = A.list): Answer {
  const { widgets: rows } = from.body as { widgets: Row[] };
  return { status: 200, body: { widgets: rows.flatMap((row) => change({ ...row }) ?? []) } };
}

/** The list of a server older than the route, which sends no `scopes` and says nothing of rights. */
const olderList = (): Answer =>
  list(({ scopes: _, deletable: _deletable, shareRefused: _why, ...row }) => row as Row);

let sent: { route: string; init: RequestInit }[];
let routes: Record<string, Answer[]>;
let held: (() => void)[];
let holding: string | null;

const asked = (route: string) => sent.filter((each) => each.route === route).length;
const settle = () => vi.advanceTimersByTimeAsync(0);

async function mount(attributes: Record<string, string> = {}): Promise<AgUiWidgets> {
  const element = document.createElement(WIDGETS_TAG) as AgUiWidgets;
  for (const [name, value] of Object.entries({ "data-widgets-url": BASE, ...attributes })) {
    element.setAttribute(name, value);
  }
  element.catalog = CATALOG;
  document.body.append(element);
  await settle();
  return element;
}

const find = (element: HTMLElement, part: string) =>
  element.shadowRoot?.querySelector(`[part~="${part}"]`) as HTMLElement;
const cards = (element: AgUiWidgets) => [...find(element, "widgets").children] as AgUiWidget[];
const ids = (element: AgUiWidgets) => cards(element).map((card) => card.getAttribute("widget-id"));
const card = (element: AgUiWidgets, id: string) =>
  cards(element).find((each) => each.getAttribute("widget-id") === id) as AgUiWidget;
const heard = (element: AgUiWidgets) => element.shadowRoot?.querySelector(".heard")?.textContent;

/** What a part says, or null where it is not there or does not show. */
function seen(each: AgUiWidget, name: string): string | null {
  const element = find(each, name);
  return element === null || element.closest("[hidden]") !== null ? null : element.textContent;
}

const said = (element: AgUiWidgets, name: string) => cards(element).map((each) => seen(each, name));
const buttons = (element: AgUiWidgets) => said(element, "share");
const asks = (each: AgUiWidget) =>
  ["share-prompt", "share-who", "share-check", "share-snapshot"].map((name) => seen(each, name));

function press(each: AgUiWidget, ...names: string[]): void {
  for (const name of names) {
    expect(seen(each, name), name).not.toBeNull();
    find(each, name).click();
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  defineWidgets();
  sent = [];
  held = [];
  holding = null;
  routes = { [LIST]: [A.list] };
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const route = `${init.method} ${url}`;
    sent.push({ route, init });
    const queue = routes[route] ?? [];
    const id = new RegExp(`${BASE}(\\w+)/$`).exec(url)?.[1];
    const answer = (queue.length > 1 ? queue.shift() : queue[0]) ?? {
      status: 200,
      body: { ...widgets.detailSnapshot.body, id },
    };
    if (route === holding) {
      await new Promise<void>((resolve) => held.push(resolve));
    }
    return new Response(answer.status === 204 ? null : JSON.stringify(answer.body), {
      status: answer.status,
    });
  });
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("sharing a widget from the list", () => {
  it("is recorded from the releases the script names, in the contract's shapes", () => {
    expect([recorded.djangoAgUi, recorded.djangoSpecAgents]).toEqual(["0.151.0", "0.82.0"]);
    for (const { body } of [A.list, A.listShared, A.listUnseen]) {
      expect(validateBody("widgets.schema.json", "list", body).errors).toEqual([]);
    }
    for (const { body } of [A.shared, A.takenBack, A.snapshotShared, A.takenBackUnseen]) {
      expect(validateBody("widgets.schema.json", "saved", body).errors).toEqual([]);
    }
    const refused = [A.buttonRefused, A.frozenRefused, A.hostRefused, A.saveFrozenRefused];
    for (const { body } of refused) {
      expect(validateBody("widgets.schema.json", "error", body).errors).toEqual([]);
    }
    expect(refused.map(({ body }) => body.reason)).toEqual([
      "unavailable_button",
      "frozen_path",
      "no_viewer",
      "frozen_path",
    ]);
  });

  it("offers a card the scope its row names, and nothing where it names none", async () => {
    const element = await mount();
    const shares = ["Share", "Share", "Share", null, "Stop sharing", null, null];
    expect(buttons(element)).toEqual(shares);
    // Only the move the widget does not have already.
    routes[LIST] = [list((row) => ({ ...row, scopes: [row["scope"]] }))];
    await element.reload();
    expect(buttons(element)).toEqual(shares.map(() => null));
    routes[LIST] = [list((row) => ({ ...row, scopes: "shared" }))];
    await element.reload();
    expect(buttons(element)).toEqual(shares.map(() => null));
  });

  it("offers nothing where the rows have no scopes, as an older server's have not", async () => {
    const element = await mount();
    expect(buttons(element)).toContain("Share");
    routes[LIST] = [olderList()];
    await element.reload();
    expect(buttons(element)).toEqual(ids(element).map(() => null));
    expect(seen(card(element, "1"), "delete")).toBe("Delete");
  });

  it("asks first: who will see it, and that the title and labels reach them as written", async () => {
    const element = await mount();
    const one = card(element, "1");
    press(one, "share");
    expect(asks(one)).toEqual([
      'Share "Open invoices"?',
      "Everyone who sees shared widgets here will see it.",
      "Its title and labels reach them as they are written, so check those first.",
      null,
    ]);
    const question = find(one, "share-question");
    const text = (attribute: string) =>
      (question.getAttribute(attribute) ?? "")
        .split(" ")
        .map((id) => one.shadowRoot?.getElementById(id)?.textContent);
    expect(text("aria-labelledby")).toEqual(['Share "Open invoices"?']);
    expect(text("aria-describedby")).toEqual([...asks(one).slice(1, 3), ""]);
    press(one, "share-cancel");
    await settle();
    expect(seen(one, "share-question")).toBeNull();
    expect(asked(patch("1"))).toBe(0);
  });

  it("says of a snapshot that everyone sees its saver's data, and only when sharing it", async () => {
    routes[LIST] = [A.list, A.listUnseen];
    routes[patch("3")] = [A.snapshotShared];
    const element = await mount();
    const snapshot = card(element, "3");
    press(snapshot, "share");
    expect(asks(snapshot)[3]).toBe(
      "It keeps the data of the person who saved it, and everyone will see that data.",
    );
    press(snapshot, "share-agree");
    await settle();
    press(snapshot, "share");
    expect(asks(snapshot)).toEqual([
      'Stop sharing "Invoices at the end of March"?',
      "The others will no longer see it, and it may go from your list too.",
      null,
      null,
    ]);
  });

  it("asks before it takes a widget back, and says it may go from this list", async () => {
    const element = await mount();
    const five = card(element, "5");
    press(five, "share");
    expect(asks(five)).toEqual([
      'Stop sharing "Team pipeline"?',
      "The others will no longer see it, and it may go from your list too.",
      null,
      null,
    ]);
    expect(seen(five, "share-agree")).toBe("Stop sharing");
    expect(asked(patch("5"))).toBe(0);
  });

  it("gives the card its new scope on a 200, then what the list says it may do", async () => {
    routes[LIST] = [A.list, A.listShared, A.list];
    routes[patch("1")] = [A.shared, A.takenBack];
    const errors = vi.fn();
    const element = await mount({ "data-csrf-token": "token" });
    element.addEventListener(WIDGET_ERROR_EVENT, errors);
    const one = card(element, "1");
    press(one, "share", "share-agree");
    expect(seen(one, "share-status")).toBe("Sharing...");
    const spinner = () => find(one, "share-status").querySelector('[part="spinner"]');
    expect(spinner()).not.toBeNull();
    expect(find(one, "share-agree").getAttribute("aria-disabled")).toBe("true");
    press(one, "share-agree", "share-cancel", "share");
    expect(seen(one, "share-question")).not.toBeNull();
    holding = LIST;
    await settle();

    const { init } = sent.find(({ route }) => route === patch("1")) as { init: RequestInit };
    expect(asked(patch("1"))).toBe(1);
    expect(JSON.parse(String(init.body))).toEqual({ scope: "shared" });
    expect((init.headers as Headers).get("Content-Type")).toBe("application/json");
    expect((init.headers as Headers).get("X-CSRFToken")).toBe("token");
    // Until the list is read again, only the scope is known, not what may follow it.
    expect([seen(one, "share"), seen(one, "share-question")]).toEqual([null, null]);
    expect(seen(one, "share-status")).toBe("Open invoices is shared.");
    expect(spinner()).toBeNull();
    expect(find(one, "share-status").hasAttribute("data-failed")).toBe(false);
    press(one, "delete");
    expect(seen(one, "delete-shared")).toContain("It is shared");
    press(one, "delete-cancel");
    held.pop()?.();
    holding = null;
    await settle();
    expect(seen(one, "share")).toBe("Stop sharing");
    expect(seen(one, "share-status")).toBe("Open invoices is shared.");

    press(one, "share", "share-agree");
    expect(seen(one, "share-status")).toBe("Taking it back...");
    await settle();
    expect(card(element, "1")).toBe(one);
    expect(seen(one, "share")).toBe("Share");
    expect(seen(one, "share-status")).toBe("Open invoices is no longer shared.");
    // The card says it, and it is still there: once is enough.
    expect(heard(element)).toBe("");
    expect([asked(LIST), errors.mock.calls.length]).toEqual([3, 0]);
  });

  it("drops the card of a widget taken back once the list no longer has it, and says so", async () => {
    routes[LIST] = [A.list, A.listUnseen];
    routes[patch("5")] = [A.takenBackUnseen];
    const element = await mount();
    press(card(element, "5"), "share", "share-agree");
    holding = LIST;
    await settle();
    expect(ids(element)).toContain("5");
    held.pop()?.();
    await settle();
    expect(ids(element)).toEqual(["1", "2", "3", "4", "6", "7"]);
    expect(heard(element)).toBe("Team pipeline is no longer shared.");
  });

  it("does not say a widget just shared is no longer shared, when the next read lacks it", async () => {
    const without = list((row) => (row.id === "1" ? null : row), A.listShared);
    routes[LIST] = [A.list, without];
    routes[patch("1")] = [A.shared];
    const element = await mount();
    press(card(element, "1"), "share", "share-agree");
    await settle();

    expect(ids(element)).not.toContain("1");
    expect(heard(element)).toBe("");
  });

  it.each([
    ["2", A.buttonRefused, A.buttonRefused.body.error],
    ["5", A.hostRefused, A.hostRefused.body.error],
    ["1", A.frozenRefused, CANNOT],
    ["1", { status: 400, body: { reason: "frozen_path" } }, CANNOT],
    ["1", { status: 400, body: { error: "No.", reason: "new_reason" } }, "No."],
    ["1", { status: 400, body: { error: "No.", reason: 7 } }, "No."],
    ["1", A.forbidden, "You may not share this widget."],
    ["5", A.forbidden, "You may not stop sharing this widget."],
    ["1", { status: 400, body: { error: 7 } }, "Could not share the widget."],
    ["1", { status: 400, body: ["no"] }, "Could not share the widget."],
    ["5", { status: 500, body: null }, "Could not stop sharing the widget."],
    ["1", { status: 200, body: { scope: "everyone" } }, "Could not share the widget."],
    ["1", { status: 200, body: null }, "Could not share the widget."],
  ])("leaves card %s as it was where the answer is %j", async (id, answer, why) => {
    routes[patch(id)] = [answer];
    const element = await mount();
    const errors: unknown[] = [];
    element.addEventListener(WIDGET_ERROR_EVENT, (event) =>
      errors.push((event as CustomEvent).detail),
    );
    const before = buttons(element);
    const one = card(element, id);
    press(one, "share", "share-agree");
    await settle();
    expect(seen(one, "share-status")).toBe(why);
    expect(find(one, "share-status").hasAttribute("data-failed")).toBe(true);
    expect(seen(one, "share-question")).toBeNull();
    expect(buttons(element)).toEqual(before);
    expect(errors).toEqual([{ id, during: "share", status: answer.status }]);
    expect(asked(LIST)).toBe(1);
    await element.reload();
    expect(seen(one, "share-status")).toBe(why);
    press(one, "share");
    expect(seen(one, "share-status")).toBe("");
  });

  it("gives up on a move that is never answered after a minute", async () => {
    const element = await mount();
    holding = patch("1");
    const one = card(element, "1");
    press(one, "share", "share-agree");
    await vi.advanceTimersByTimeAsync(59_999);
    expect(seen(one, "share-status")).toBe("Sharing...");
    await vi.advanceTimersByTimeAsync(1);
    expect(seen(one, "share-status")).toBe("Could not share the widget.");
  });

  it("takes the card away where the server has no such widget any more", async () => {
    routes[patch("1")] = [A.notFound];
    const errors = vi.fn();
    const element = await mount();
    element.addEventListener(WIDGET_ERROR_EVENT, errors);
    press(card(element, "1"), "share", "share-agree");
    await settle();
    expect(ids(element)).toEqual(["2", "3", "4", "5", "6", "7"]);
    expect(heard(element)).toBe("Open invoices could not be found, so it is off the list.");
    expect(errors).not.toHaveBeenCalled();
  });

  it("closes a question the list has answered meanwhile, rather than ask the other one", async () => {
    routes[LIST] = [A.list, A.listShared];
    const element = await mount();
    const one = card(element, "1");
    press(one, "share");
    await element.reload();
    expect([seen(one, "share"), seen(one, "share-question")]).toEqual(["Stop sharing", null]);
  });

  it("closes a question whose move the list no longer offers", async () => {
    const element = await mount();
    const one = card(element, "1");
    press(one, "share");
    routes[LIST] = [olderList()];
    await element.reload();
    expect([seen(one, "share"), seen(one, "share-question")]).toEqual([null, null]);
    expect(one.shadowRoot?.activeElement).toBe(find(one, "widget"));
  });

  it("keeps what it asked while a move is on its way, whatever a read finds", async () => {
    routes[LIST] = [A.list, A.listShared];
    routes[patch("1")] = [{ status: 504, body: null }];
    const element = await mount();
    const one = card(element, "1");
    holding = patch("1");
    press(one, "share", "share-agree");
    await element.reload();
    expect(seen(one, "share-prompt")).toBe('Share "Open invoices"?');
    expect(seen(one, "share-status")).toBe("Sharing...");
    held.pop()?.();
    await settle();
    // It was moved after all, as the read had found.
    expect([seen(one, "share"), seen(one, "share-question"), seen(one, "share-status")]).toEqual([
      "Stop sharing",
      null,
      "",
    ]);
  });

  it("reads the list again after a move that a read was already on its way for", async () => {
    routes[LIST] = [A.list, A.list, A.listShared];
    routes[patch("1")] = [A.shared];
    const element = await mount();
    const one = card(element, "1");
    holding = LIST;
    void element.reload();
    await settle();
    press(one, "share", "share-agree");
    await settle();
    holding = null;
    held.forEach((answer) => {
      answer(); // The first was read before the move, so it has the old scope.
    });
    await settle();
    expect([asked(LIST), seen(one, "share")]).toEqual([3, "Stop sharing"]);
  });

  it("leaves the list as it is where a read took the card away before the answer", async () => {
    routes[LIST] = [A.list, A.listUnseen];
    routes[patch("5")] = [A.takenBackUnseen];
    const element = await mount();
    const loaded = vi.fn();
    element.addEventListener(ANSWERED, loaded);
    holding = patch("5");
    press(card(element, "5"), "share", "share-agree");
    await element.reload();
    held.pop()?.();
    await settle();
    expect(ids(element)).not.toContain("5");
    expect([heard(element), loaded.mock.calls.length]).toEqual(["", 1]);
  });

  it("is turned off and on by the host, which leaves Delete as it is", async () => {
    const element = await mount({ "data-share-button": "false" });
    const none = ids(element).map(() => null);
    expect(buttons(element)).toEqual(none);
    element.removeAttribute("data-share-button");
    expect(buttons(element)).toContain("Share");
    press(card(element, "1"), "share");
    element.setAttribute("data-share-button", "false");
    expect(buttons(element)).toEqual(none);
    expect(seen(card(element, "1"), "share-question")).toBeNull();
    expect(seen(card(element, "1"), "delete")).toBe("Delete");
    element.setAttribute("data-share-button", "");
    expect(buttons(element)).toContain("Stop sharing");
    element.setAttribute("data-delete-button", "false");
    expect(buttons(element)).toContain("Stop sharing");
    expect(asked(LIST)).toBe(1);
  });

  it("is on a card that could not be drawn, whose row under the surface holds nothing else", async () => {
    routes[`GET ${BASE}5/`] = [{ status: 500, body: null }];
    routes[`GET ${BASE}6/`] = [{ status: 500, body: null }];
    const element = await mount({ "data-delete-button": "false" });
    const [five, six] = [card(element, "5"), card(element, "6")];
    expect(["title", "pin", "share"].map((name) => seen(five, name))).toEqual([
      null,
      null,
      "Stop sharing",
    ]);
    expect([find(five, "footer").hidden, find(six, "footer").hidden]).toEqual([false, true]);
    expect([find(five, "header").hidden, find(six, "header").hidden]).toEqual([true, true]);
  });

  it("says it all in the host's words, changed while the question is open too", async () => {
    routes[patch("1")] = [A.forbidden, A.shared];
    const element = await mount();
    const one = card(element, "1");
    press(one, "share");
    element.strings = {
      share: "Partilhar",
      sharePrompt: "Partilhar {title}?",
      shareWho: "Todos.",
      shareCheck: "Verifique.",
      shareCancel: "Cancelar",
      shareForbidden: "Sem permissao.",
      shared: "{title}: partilhado.",
    };
    expect(seen(one, "share-question")).toBe(
      "Partilhar Open invoices?Todos.Verifique.CancelarPartilhar",
    );
    press(one, "share-agree");
    await settle();
    expect(seen(one, "share-status")).toBe("Sem permissao.");
    routes[LIST] = [A.listShared];
    press(one, "share", "share-agree");
    await settle();
    expect(seen(one, "share-status")).toBe("Open invoices: partilhado.");
  });
});

describe("what a row says of its viewer's rights", () => {
  it("offers no Delete where the row says the viewer may not, and offers it without the key", async () => {
    const element = await mount();
    const deletes = () => said(element, "delete");
    expect(deletes()).toEqual(["Delete", "Delete", "Delete", "Delete", "Delete", null, "Delete"]);
    routes[LIST] = [olderList()];
    await element.reload();
    expect(deletes()).toEqual(ids(element).map(() => "Delete"));
    // Only a plain false is a refusal.
    routes[LIST] = [list((row) => ({ ...row, deletable: null }))];
    await element.reload();
    expect(deletes()).toEqual(ids(element).map(() => "Delete"));
  });

  it("closes the delete question of a widget the viewer may no longer delete", async () => {
    const element = await mount();
    const one = card(element, "1");
    press(one, "delete");
    routes[LIST] = [list((row) => ({ ...row, deletable: false }))];
    await element.reload();
    expect([seen(one, "delete"), seen(one, "delete-question")]).toEqual([null, null]);
  });

  it("says why a widget cannot be shared, in the host's words, and names no path", async () => {
    const element = await mount();
    const why = () => said(element, "share-refused");
    expect(why()).toEqual([null, null, null, CANNOT, null, null, null]);
    element.strings = { shareFrozenPath: "Tem dados fixos." };
    expect(why()[3]).toBe("Tem dados fixos.");
    element.setAttribute("data-share-button", "false");
    expect(why()).toEqual(ids(element).map(() => null));
  });

  it.each([
    ["an unknown reason", { shareRefused: "new_reason" }],
    ["no reason", { shareRefused: undefined }],
    ["a reason that is no text", { shareRefused: ["frozen_path"] }],
    ["a widget that is shared", { shareRefused: "frozen_path", scope: "shared" }],
    ["a widget the viewer may share", { shareRefused: "frozen_path", scopes: ["shared"] }],
  ])("says nothing of sharing for %s", async (_name, row) => {
    routes[LIST] = [list((from) => ({ ...from, ...row }))];
    const element = await mount();
    expect(said(element, "share-refused")).toEqual(ids(element).map(() => null));
  });

  it("says it once where the list learns it after the refusal", async () => {
    const frozen = list((row) =>
      row.id === "1" ? { ...row, scopes: [], shareRefused: "frozen_path" } : row,
    );
    routes[LIST] = [A.list, frozen];
    routes[patch("1")] = [A.frozenRefused];
    const element = await mount();
    const one = card(element, "1");
    press(one, "share", "share-agree");
    await settle();
    expect([seen(one, "share-status"), seen(one, "share-refused")]).toEqual([CANNOT, null]);
    await element.reload();
    expect([seen(one, "share-status"), seen(one, "share-refused")]).toEqual(["", CANNOT]);
  });

  it("keeps the answer to a later move, though an earlier one was refused for that reason", async () => {
    const shared = list((row) =>
      row.id === "1" ? { ...row, scope: "shared", scopes: ["personal"] } : row,
    );
    const frozen = list((row) =>
      row.id === "1" ? { ...row, scopes: [], shareRefused: "frozen_path" } : row,
    );
    routes[LIST] = [A.list, shared, frozen];
    routes[patch("1")] = [A.frozenRefused, A.shared, A.takenBack];
    const element = await mount();
    const one = card(element, "1");
    for (const _ of [1, 2, 3]) {
      press(one, "share", "share-agree");
      await settle();
    }
    expect([seen(one, "share-status"), seen(one, "share-refused")]).toEqual([
      expect.stringContaining("is no longer shared."),
      CANNOT,
    ]);
  });

  it("keeps another answer beside the reason", async () => {
    const frozen = list((row) =>
      row.id === "5" ? { ...row, scope: "personal", scopes: [], shareRefused: "frozen_path" } : row,
    );
    routes[LIST] = [A.list, frozen];
    routes[patch("5")] = [A.takenBackUnseen];
    const element = await mount();
    const five = card(element, "5");
    press(five, "share", "share-agree");
    await settle();
    expect([seen(five, "share-status"), seen(five, "share-refused")]).toEqual([
      "Team pipeline is no longer shared.",
      CANNOT,
    ]);
  });

  it("marks a shared widget, as the list has it and as a move leaves it", async () => {
    routes[LIST] = [A.list, A.listShared, A.list];
    routes[patch("1")] = [A.shared, A.takenBack];
    const element = await mount({ "data-share-button": "false" });
    const marks = () => said(element, "shared-mark");
    expect(marks()).toEqual([null, null, null, null, "Shared", "Shared", "Shared"]);
    element.strings = { sharedMark: "Partilhado" };
    expect(marks()[4]).toBe("Partilhado");
    element.removeAttribute("data-share-button");
    const one = card(element, "1");
    holding = LIST;
    press(one, "share", "share-agree");
    await settle();
    // Before the list is read again.
    expect(marks()[0]).toBe("Partilhado");
    held.pop()?.();
    holding = null;
    await settle();
    press(one, "share", "share-agree");
    await settle();
    expect(marks()[0]).toBeNull();
  });
});
