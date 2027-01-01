// The server behind the widget demo: the routes of docs/contract/widgets.md that
// <ag-ui-widget>, the list of them and the chat's save control call, under /widgets/, for one viewer, the
// widgets that start here and the last few saved from the chat.
//
// - GET    /widgets/               every widget, or with ?pinned=1 the pinned ones, and the modes
//                                  the save form offers
// - POST   /widgets/               a save, 400 for a live one of a surface with nothing to
//                                  refresh; it is kept until the server stops, not pinned. A
//                                  title with "lost" in it loses the answer: a 504 at once,
//                                  and the save ends 8 seconds later
// - GET    /widgets/<id>/          the widget; "gone" and any other id is a 404
// - POST   /widgets/<id>/refresh/  two legs, a floor (429 with Retry-After), 409 for the snapshot
// - POST   /widgets/<id>/actions/  ok, consent, failed or unavailable; 409 for the snapshot
// - PUT    /widgets/<id>/pin/      and DELETE, each a 204; a 404 under an x-demo-no-pin header
// - DELETE /widgets/<id>/          a 204, and it is gone; a 403 for "november", which this
//                                  server lets only Ana Sousa delete, and "renewals", as their
//                                  rows say with "deletable", and for "reminders", whose row still says it
//                                  may be deleted, as after a rule changed. A list asked for with
//                                  X-Demo-Restore has every first one again. A list asked for
//                                  with X-Demo-Refuse-List is refused with the status it names
// - PATCH  /widgets/<id>/          share it or take it back, where its row's "scopes" says so:
//                                  "months" and "october" go either way, "images" taken back is
//                                  Ana Sousa's alone and leaves the list, and "reminders" is a
//                                  400, since its button would stop working. "invoices" is never
//                                  offered: it has frozen paths, and a live widget with any is
//                                  not shared, as its row says with "shareRefused". Nor is a
//                                  live save of one as shared: a 400 with the same "reason"
//
// "months" is live and holds charts alone: its amounts change at each read, and /budget is refused.
// It says its version. A fetch of it with X-Demo-Update saves it again first: under another title
// from then on, and without its first chart or with it again. The same header gives "invoices" and
// "november" another title, and lets the next refresh of "invoices" through.
//
// "reminders" is live, its two paths bound: the invoices of "invoices" still waiting, a button, and
// the page's own Table of who owes what, with text that a file for a spreadsheet has to be careful of.
//
// "renewals" is live and another company manages it, as its row and its fetch say with "managed" (managed.mjs).
//
// "invoices" is live. Its /invoices and /collected are read again and change each time,
// /delivery fails on every third read, /budget is refused, /note is held by the page, and
// /currency and /message are frozen. "november" is a shared snapshot, and so is "images",
// with an image of another server's. "october" is a personal snapshot. A write needs the X-CSRFToken header, as under
// Django's middleware.
import { HOST_CATALOG } from "./app/host-catalog.js";
import { managedBy } from "./managed.mjs";
import { monthsAt, WIDGET_COMPONENTS, widgetOutcomes } from "./months-chart.mjs";
import { imageComponents } from "./remote-images.mjs";

const ROUTE = /^\/widgets\/([^/]+)\/(?:(refresh|actions|pin)\/)?$/;
const FLOOR_SECONDS = 5;
const CUSTOMERS = ["Almada Books", "Brook & Sons", "Corvo Travel", "Delgado Foods"];

const text = (id, value, variant = "body") => ({ id, component: "Text", text: value, variant });
const format = (value) => ({ "@call": "formatString", args: { value } });
const button = (id, label, name, context) => [
  { id, component: "Button", child: `${id}-label`, action: { event: { name, context } } },
  { id: `${id}-label`, component: "Text", text: label },
];

const COMPONENTS = [
  {
    id: "root",
    component: "Column",
    children: ["read", "rows", "collected", "budget", "delivery", "note", "message", "buttons", "transfers"],
  },
  text("read", format("Read by the server at ${/invoices/readAt}"), "caption"),
  { id: "rows", component: "List", children: { componentId: "row", path: "/invoices/open" } },
  { id: "row", component: "Row", align: "center", justify: "spaceBetween", children: ["line", "pay"] },
  { id: "line", component: "Column", children: ["who", "total"] },
  text("who", format("**${number}** ${customer}")),
  text("total", format("${total} ${/currency}"), "caption"),
  ...button("pay", "Mark paid", "mark_paid", { invoice: { "@path": "number" } }),
  {
    id: "collected",
    component: "Gauge",
    label: "Collected this month",
    value: { "@path": "/collected" },
    max: 500,
  },
  text("budget", format("Budget left: ${/budget}")),
  text("delivery", format("Next delivery: ${/delivery}")),
  text("note", format("Note on this page: ${/note}")),
  { id: "message", component: "TextField", label: "Reminder text", value: { "@path": "/message" } },
  { id: "buttons", component: "Row", children: ["remind", "archive"] },
  ...button("remind", "Send reminders", "send_reminders", { message: { "@path": "/message" } }),
  ...button("archive", "Archive", "archive", {}),
  { id: "transfers", component: "Row", children: ["match"] },
  ...button("match", "Match a transfer", "match_transfer", {}),
];

const PATHS = [
  { path: "/invoices", binding: "bound" },
  { path: "/collected", binding: "bound" },
  { path: "/budget", binding: "bound" },
  { path: "/delivery", binding: "bound" },
  { path: "/note", binding: "bound" },
  { path: "/currency", binding: "frozen" },
  { path: "/message", binding: "frozen" },
];
const NAMES = ["mark_paid", "send_reminders", "match_transfer", "archive"];
/** A page of this site's, which the widget opens by a link and by a button's `openUrl`. */
const LEDGER = `${process.env.DEMO_BASE ?? ""}/ledger/`;
/** The small live widget with nothing frozen, whose share the server refuses for its button. */
const REMINDER_COMPONENTS = [
  { id: "root", component: "Column", children: ["waiting", "owing", "buttons", "ledger"] },
  { id: "buttons", component: "Row", children: ["remind", "open"] },
  text("waiting", format("Invoices waiting to be paid: ${/waiting}")),
  {
    id: "owing",
    component: "Table",
    title: "Who owes what",
    rows: { "@path": "/owing" },
    columns: [
      { key: "customer", label: "Customer" },
      { key: "balance", label: "Balance" },
      { key: "credit", label: "Credit, as text" },
      { key: "note", label: "Note" },
    ],
  },
  ...button("remind", "Send reminders", "send_reminders", { message: "Your invoice is due." }),
  { id: "open", component: "Button", child: "open-label", action: { functionCall: { "@call": "openUrl", args: { url: LEDGER } } } },
  { id: "open-label", component: "Text", text: "Open the ledger" },
  text("ledger", `Each is in [the ledger](${LEDGER}).`, "caption"),
];
/** The rows of its table: the ids are not among its columns, so no export has them. */
const OWING = [
  { id: "c-101", customer: "Almada, Livros e Papéis", balance: 120.5, credit: "-12.50", note: "São João closes early" },
  { id: "c-102", customer: 'The "Brook" & Sons', balance: -75, credit: "-1,234.50", note: "Call first\nthen write" },
  { id: "c-103", customer: "Corvo Travel", balance: 0, note: "=1+1" },
];
const FROZEN = { currency: "EUR", message: "Your invoice is due." };
const SAVED = {
  invoices: {
    readAt: "16:30:00 UTC",
    open: [
      { number: 1012, customer: "Almada Books", total: 310 },
      { number: 1019, customer: "Corvo Travel", total: 95 },
    ],
  },
  collected: 455,
  budget: 1200,
  delivery: "in 2 days",
  note: "Closed for the month",
  ...FROZEN,
};

const open = [
  { number: 1041, customer: CUSTOMERS[0], total: 120 },
  { number: 1042, customer: CUSTOMERS[1], total: 640 },
  { number: 1043, customer: CUSTOMERS[2], total: 75 },
];
const PINNED_AT_START = ["invoices", "reminders", "november"];
const pinned = new Set(PINNED_AT_START);
/** Which of the ones that start here the viewer deleted. */
const deleted = new Set();
/** The scope each of them was moved to, and the ones this viewer may move. */
const moved = new Map();
const MOVABLE = new Set(["reminders", "months", "october", "images"]);
const BUTTON_REFUSED =
  'The button "send_reminders" would stop working once shared: a shared widget fixes [\'to\'] to a value the tool\'s schema does not list. Saving the widget again as shared, from the chat, may bind the button another way.';
/** When each widget was saved, newest first, as the list has them. */
const CREATED = {
  renewals: "2026-12-20T09:00:00+00:00",
  invoices: "2026-12-07T09:00:00+00:00",
  reminders: "2026-12-03T11:00:00+00:00",
  november: "2026-11-30T16:30:00+00:00",
  images: "2026-11-12T10:15:00+00:00",
  months: "2026-11-05T08:30:00+00:00",
  october: "2026-10-31T17:00:00+00:00",
};
/** The snapshots of the same surface as "invoices", and who saved each. */
const SNAPSHOTS = {
  november: { title: "Invoices at the end of November", scope: "shared", savedBy: "Ana Sousa" },
  october: { title: "Invoices at the end of October", scope: "personal", savedBy: "You" },
};
/** Each surface the mock agent drew, by its message, and what a tool call read of it: "release", "months" or null, when nothing of it can stay live. */
const surfaces = new Map();
/** The widgets saved from the chat, by id, newest last; the oldest goes once there are more than MAX_SAVED. */
const saves = new Map();
const MAX_SAVED = 5;
const CHANNELS = ["stable", "beta"];
let savedCount = 0;
let monthReads = 0;
let monthsVersion = 1;
/** How often the other widgets were saved, by id, where it was more than once. */
const editions = new Map();
/** Each save's body by its saveKey, and the widget it made, or no id while it runs. */
const saveKeys = new Map();
const LOST_SAVE_MS = 8000;
/** What the last refresh read for this viewer, which a fetch answers with. */
let kept = {};
let reads = 0;
let refreshedAt = Number.NEGATIVE_INFINITY;
/** Set by an action that ended `ok`: one refresh passes the floor. */
let early = false;
/** The first leg a second one finishes: its call's id and what it read. */
let waiting = null;

function json(res, status, body, headers = {}) {
  res.writeHead(status, { "Content-Type": "application/json", ...headers });
  res.end(JSON.stringify(body));
}

/** The renewals of "renewals", the first one's amount going up at each read. */
const renewalsAt = (read) => [
  { customer: "Almada Books", renews: "14 January", amount: 4200 + read * 50 },
  { customer: "Corvo Travel", renews: "2 February", amount: 1850 },
  { customer: "Delgado Foods", renews: "19 March", amount: 7300 },
];
let renewalReads = 0;
/** Which of them nobody here may delete or move. */
const FIXED = new Set(["november", "renewals"]);

function row(id, req) {
  const { title, scope, mode, savedAt, savedBy } = widget(id);
  const created = saves.get(id)?.createdAt ?? CREATED[id];
  const at = { createdAt: created, updatedAt: created };
  const scopes = movable(id) ? [scope === "shared" ? "personal" : "shared"] : [];
  const deletable = !FIXED.has(id);
  const who = id === "renewals" ? { managed: managedBy(req) } : {};
  const why = scope === "personal" && frozen(id) ? { shareRefused: "frozen_path" } : {};
  return { id, title, scope, mode, savedAt, savedBy, pinned: pinned.has(id), ...at, scopes, deletable, ...why, ...who };
}

/** Whether the widget is live with a path that stays as it was saved, which keeps it from being shared. */
function frozen(id) {
  const { mode, paths } = widget(id);
  return mode === "live" && paths.some(({ binding }) => binding === "frozen");
}

/** Whether this viewer may share the widget or take it back; of the saved ones, a snapshot or a live one with nothing frozen. */
function movable(id) {
  if (!saves.has(id)) {
    return MOVABLE.has(id);
  }
  return !frozen(id);
}

/** Whether this viewer sees it: deleted it is gone, and taken back "images" is Ana Sousa's alone. */
function visible(id) {
  const known = saves.has(id) || Object.hasOwn(CREATED, id);
  return known && !deleted.has(id) && !(id === "images" && moved.get(id) === "personal");
}

function move(res, id, scope) {
  if (scope !== "personal" && scope !== "shared") {
    json(res, 400, { error: "scope must be personal or shared", field: "scope" });
  } else if (!movable(id)) {
    json(res, 403, { error: "This caller may not change the widget's scope." });
  } else if (id === "reminders" && scope === "shared") {
    json(res, 400, { error: BUTTON_REFUSED, field: "scope", reason: "unavailable_button" });
  } else {
    const kept = saves.get(id);
    if (kept === undefined) {
      moved.set(id, scope);
    } else {
      kept.scope = scope;
    }
    const { title, mode, savedAt, savedBy, paths, actions } = widget(id);
    json(res, 200, { id, title, scope, mode, savedAt, savedBy, paths, actions });
  }
}

/** A widget saved from the chat: its paths and actions are what the save answered. */
function savedWidget(id) {
  const { title, scope, mode, createdAt, operations, source, reads } = saves.get(id);
  const snapshot = mode === "snapshot";
  const [{ createSurface }] = operations;
  const { path, value } = readOf(source, reads);
  const update = { version: "1.0", updateDataModel: { surfaceId: createSurface.surfaceId, path, value } };
  return {
    id,
    title,
    scope,
    mode,
    ...(snapshot ? { savedAt: createdAt, savedBy: "You" } : {}),
    pinned: pinned.has(id),
    catalogId: createSurface.catalogId,
    operations: snapshot ? operations : [...operations, update],
    ...bindings(id),
    minRefreshSeconds: FLOOR_SECONDS,
  };
}

/** The one path of a saved surface that is read again, and what the read numbered `reads` finds. */
function readOf(source, reads) {
  return source === "months"
    ? { path: "/months", value: monthsAt(reads) }
    : { path: "/release/channel", value: [CHANNELS[reads % 2]] };
}

/** What a save of a drawn surface binds: the chart's rows, or of the form the channel and no button. */
function bindings(id) {
  const { mode, source } = saves.get(id);
  if (source === "months") {
    const binding = mode === "live" ? "bound" : "frozen";
    return { paths: [{ path: mode === "live" ? "/months" : "", binding }], actions: [] };
  }
  const live = [
    { path: "/release/channel", binding: "bound" },
    { path: "/release/name", binding: "frozen" },
    { path: "/release/notify", binding: "frozen" },
  ];
  return {
    paths: mode === "live" ? live : [{ path: "", binding: "frozen" }],
    actions: [{ name: source === null ? "inspect_disk" : "submit_release", binding: "unbound" }],
  };
}

/** A shared snapshot with an image of this site's and one of another server's. */
function imagesWidget(host) {
  const { catalogId } = HOST_CATALOG;
  const components = imageComponents(host, process.env.DEMO_BASE ?? "");
  return {
    id: "images",
    title: "Two images",
    scope: moved.get("images") ?? "shared",
    mode: "snapshot",
    savedAt: CREATED.images,
    savedBy: "Ana Sousa",
    pinned: pinned.has("images"),
    catalogId,
    operations: [{ version: "1.0", createSurface: { surfaceId: "widget-images", catalogId, components } }],
    paths: [],
    actions: [],
    minRefreshSeconds: FLOOR_SECONDS,
  };
}

/** A live widget of the Chart component alone, beside one line of text. */
function monthsWidget() {
  const { catalogId } = HOST_CATALOG;
  const read = widgetOutcomes(monthReads).filter(({ status }) => status === "ok");
  const dataModel = Object.fromEntries(read.map(({ path, value }) => [path.slice(1), value]));
  const [root, ...rest] = WIDGET_COMPONENTS;
  const shorter = { ...root, children: root.children.filter((id) => id !== "months") };
  const components = [monthsVersion % 2 === 0 ? shorter : root, ...rest];
  const createSurface = { surfaceId: "widget-months", catalogId, components, dataModel };
  return {
    id: "months",
    title: monthsVersion === 1 ? "The year in charts" : `The year in charts, edition ${monthsVersion}`,
    scope: moved.get("months") ?? "personal",
    mode: "live",
    pinned: pinned.has("months"),
    catalogId,
    operations: [{ version: "1.0", createSurface }],
    paths: widgetOutcomes(0).map(({ path }) => ({ path, binding: "bound" })),
    actions: [],
    minRefreshSeconds: 0,
    version: monthsVersion,
  };
}

/** What a read of "reminders" finds: how many invoices are still open, and who owes what. */
function waitingOutcomes() {
  return [
    { path: "/waiting", status: "ok", value: open.length },
    { path: "/owing", status: "ok", value: OWING },
  ];
}

/** A live widget with two bound paths and one bound button. */
function remindersWidget() {
  const { catalogId } = HOST_CATALOG;
  const dataModel = { waiting: open.length, owing: OWING };
  const createSurface = { surfaceId: "widget-reminders", catalogId, components: REMINDER_COMPONENTS, dataModel };
  return {
    id: "reminders",
    title: "Payment reminders",
    scope: moved.get("reminders") ?? "personal",
    mode: "live",
    pinned: pinned.has("reminders"),
    catalogId,
    operations: [{ version: "1.0", createSurface }],
    paths: ["/waiting", "/owing"].map((path) => ({ path, binding: "bound" })),
    actions: [{ name: "send_reminders", binding: "bound" }],
    minRefreshSeconds: 0,
  };
}

/** A live widget that another company made for this one to use. */
function renewalsWidget() {
  const { catalogId } = HOST_CATALOG;
  const components = [
    { id: "root", component: "Column", children: ["lead", "table"] },
    text("lead", "What is up for renewal in the next three months."),
    {
      id: "table",
      component: "Table",
      title: "Renewals",
      rows: { "@path": "/renewals" },
      columns: [
        { key: "customer", label: "Customer" },
        { key: "renews", label: "Renews" },
        { key: "amount", label: "Amount" },
      ],
    },
  ];
  const dataModel = { renewals: renewalsAt(renewalReads) };
  const createSurface = { surfaceId: "widget-renewals", catalogId, components, dataModel };
  return {
    id: "renewals",
    title: "Renewals this quarter",
    scope: "shared",
    mode: "live",
    pinned: pinned.has("renewals"),
    catalogId,
    operations: [{ version: "1.0", createSurface }],
    paths: [{ path: "/renewals", binding: "bound" }],
    actions: [],
    minRefreshSeconds: 0,
  };
}

function widget(id, host) {
  if (saves.has(id)) {
    return savedWidget(id);
  }
  if (id === "images") {
    return imagesWidget(host);
  }
  if (id === "months") {
    return monthsWidget();
  }
  if (id === "reminders") {
    return remindersWidget();
  }
  if (id === "renewals") {
    return renewalsWidget();
  }
  const snapshot = SNAPSHOTS[id];
  const edition = editions.get(id) ?? 1;
  const surfaceId = `widget-${id}`;
  const { catalogId } = HOST_CATALOG;
  return {
    id,
    title: `${snapshot?.title ?? "Open invoices"}${edition > 1 ? `, edition ${edition}` : ""}`,
    scope: moved.get(id) ?? snapshot?.scope ?? "personal",
    mode: snapshot ? "snapshot" : "live",
    ...(snapshot ? { savedAt: CREATED[id], savedBy: snapshot.savedBy } : {}),
    pinned: pinned.has(id),
    catalogId,
    operations: [
      {
        version: "1.0",
        createSurface: {
          surfaceId,
          catalogId,
          components: COMPONENTS,
          dataModel: snapshot ? SAVED : { ...FROZEN, ...kept },
        },
      },
    ],
    paths: snapshot ? [{ path: "", binding: "frozen" }] : PATHS,
    actions: NAMES.map((name) => ({
      name,
      binding: snapshot || name === "archive" ? "unbound" : "bound",
    })),
    minRefreshSeconds: FLOOR_SECONDS,
  };
}

/** One outcome per bound path, and what a later fetch answers with. */
function answer(res, outcomes, extra = {}) {
  kept = Object.fromEntries(
    outcomes.filter(({ status }) => status === "ok").map(({ path, value }) => [path.slice(1), value]),
  );
  json(res, 200, { paths: outcomes, ...extra });
}

function firstLeg(res) {
  const wait = Math.ceil(FLOOR_SECONDS - (Date.now() - refreshedAt) / 1000);
  if (wait > 0 && !early) {
    const error = "this widget was refreshed moments ago";
    json(res, 429, { error }, { "Retry-After": String(wait) });
    return;
  }
  reads += 1;
  refreshedAt = Date.now();
  // Not on the refresh that follows a payment, so that one shows the row gone.
  if (!early && open.length < 4 && reads > 1) {
    const number = 1042 + reads;
    const customer = CUSTOMERS.find((name) => !open.some((invoice) => invoice.customer === name));
    open.push({ number, customer, total: 40 + ((reads * 85) % 600) });
  }
  early = false;
  const readAt = `${new Date().toISOString().slice(11, 19)} UTC`;
  waiting = {
    id: `c${reads}`,
    outcomes: [
      { path: "/invoices", status: "ok", value: { readAt, open: [...open] } },
      { path: "/collected", status: "ok", value: 120 + ((reads * 45) % 380) },
      { path: "/budget", status: "refused" },
      reads % 3 === 0
        ? { path: "/delivery", status: "failed" }
        : { path: "/delivery", status: "ok", value: `in ${2 + (reads % 5)} days` },
      { path: "/note", status: "client" },
    ],
  };
  answer(res, waiting.outcomes, {
    clientCalls: [{ id: waiting.id, tool: "read_page_note", args: { field: "note" } }],
  });
}

function secondLeg(res, results) {
  if (waiting === null) {
    json(res, 409, { error: "no refresh is waiting for these results" });
    return;
  }
  const { id, outcomes } = waiting;
  waiting = null;
  const note = results[id]?.note;
  const read =
    typeof note === "string"
      ? { path: "/note", status: "ok", value: note }
      : { path: "/note", status: "failed" };
  answer(res, [...outcomes.filter(({ status }) => status !== "client"), read]);
}

/** The call an action is bound to, with its question, or the status that says why there is none. */
function callOf({ name, context }) {
  if (name === "mark_paid") {
    const invoice = open.find(({ number }) => number === context.invoice);
    return invoice === undefined
      ? "failed"
      : {
          tool: "set_invoice_status",
          arguments: { invoice: invoice.number, status: "paid", trace_id: "demo-trace" },
          prompt: `Mark invoice ${invoice.number} of ${invoice.customer} as paid?`,
        };
  }
  if (name === "send_reminders") {
    // No question of its own: the element asks its plain one.
    return typeof context.message === "string"
      ? {
          tool: "send_reminders",
          arguments: {
            message: context.message,
            to: "every open invoice",
            late_fee_rate: 0.004,
            subject: "",
            cc: [],
            options: {},
          },
        }
      : "failed";
  }
  return "unavailable";
}

/** A consent that names a transfer by a 64-bit id, in JSON text: no JavaScript number holds it. */
const TRANSFER_CONSENT =
  '{"status":"consent","consent":{"token":"transfer","tool":"match_transfer","arguments":{"transfer":9007199254740993}}}';

function act(res, action) {
  if (action.name === "match_transfer") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(TRANSFER_CONSENT);
    return;
  }
  const call = callOf(action);
  if (typeof call === "string") {
    json(res, 200, { status: call });
    return;
  }
  // The token names this exact call, so one given for another asks again.
  const token = encodeURIComponent(JSON.stringify(call));
  if (action.consent !== token) {
    json(res, 200, { status: "consent", consent: { token, ...call } });
    return;
  }
  if (call.tool === "set_invoice_status") {
    open.splice(
      open.findIndex(({ number }) => number === call.arguments.invoice),
      1,
    );
  }
  early = true;
  json(res, 200, { status: "ok" });
}

function post(res, snapshot, route, body) {
  if (route === "actions") {
    const { name, surfaceId, sourceComponentId, timestamp, context } = body;
    const named = [name, surfaceId, sourceComponentId, timestamp].every((v) => typeof v === "string");
    if (!named || context === null || typeof context !== "object") {
      json(res, 400, { error: "this is not an A2UI action" });
    } else if (snapshot) {
      json(res, 409, { error: "a snapshot takes no actions" });
    } else {
      act(res, body);
    }
  } else if (snapshot) {
    json(res, 409, { error: "a snapshot is never refreshed" });
  } else if (body.clientResults !== undefined) {
    secondLeg(res, body.clientResults);
  } else {
    firstLeg(res);
  }
}

/** Keep a surface the mock agent drew, for the save that may follow, with what read its data. */
export function drew(messageId, operations, source) {
  surfaces.set(messageId, { operations, source });
}

function save(res, { saveKey, ...asked }) {
  const { messageId, title, scope, mode } = asked;
  const body = JSON.stringify(Object.entries(asked).sort());
  const first = saveKeys.get(saveKey);
  if (first !== undefined && first.id === undefined) {
    json(res, 409, { error: "this save is still running", reason: "still_saving" });
    return;
  }
  if (saves.has(first?.id)) {
    if (first.body === body) {
      json(res, 200, savedAnswer(first.id));
    } else {
      json(res, 409, { error: "this key saved another body", reason: "body_changed" });
    }
    return;
  }
  const surface = surfaces.get(messageId);
  if (surface === undefined) {
    json(res, 404, { error: "no such surface" });
    return;
  }
  if (mode === "live" && surface.source === null) {
    json(res, 400, { error: "nothing in this widget can be refreshed or acted on", field: "mode" });
    return;
  }
  if (mode === "live" && scope === "shared" && surface.source === "release") {
    const error = 'A shared live widget cannot freeze "/release/name".';
    json(res, 400, { error, field: "scope", reason: "frozen_path" });
    return;
  }
  const made = { body };
  if (saveKey !== undefined) {
    saveKeys.set(saveKey, made);
  }
  const finish = () => {
    made.id = keep(surface, { title, scope, mode });
  };
  if (/\blost\b/i.test(title)) {
    setTimeout(finish, LOST_SAVE_MS);
    json(res, 504, { error: "the answer was lost on the way" });
    return;
  }
  finish();
  json(res, 201, savedAnswer(made.id));
}

function savedAnswer(id) {
  const { title, scope, mode, savedAt, savedBy } = savedWidget(id);
  return { id, title, scope, mode, savedAt, savedBy, ...bindings(id) };
}

/** Keep one more widget, and its id. */
function keep(surface, { title, scope, mode }) {
  savedCount += 1;
  const id = `saved-${savedCount}`;
  const createdAt = new Date().toISOString();
  saves.set(id, { ...surface, title, scope, mode, createdAt, reads: 0 });
  if (saves.size > MAX_SAVED) {
    const [oldest] = saves.keys();
    saves.delete(oldest);
    pinned.delete(oldest);
  }
  return id;
}

/** A saved surface's one bound path, which changes at every read. */
function answerSaved(res, id, route) {
  if (route === "actions") {
    json(res, 200, { status: "unavailable" });
    return;
  }
  const saved = saves.get(id);
  saved.reads += 1;
  json(res, 200, { paths: [{ status: "ok", ...readOf(saved.source, saved.reads) }] });
}

function remove(res, id) {
  if (FIXED.has(id) || id === "reminders") {
    json(res, 403, { error: "only who manages this widget may delete it" });
    return;
  }
  if (!saves.delete(id)) {
    deleted.add(id);
  }
  pinned.delete(id);
  res.writeHead(204);
  res.end();
}

function readBody(req, then) {
  let raw = "";
  req.on("data", (chunk) => {
    raw += chunk;
  });
  req.on("end", () => then(JSON.parse(raw || "{}")));
}

/** What the page asks a request to be refused with, to show what each status does. */
function refusalOf(req, header) {
  return { 401: 401, 403: 403, 404: 404, 503: 503 }[req.headers[header]];
}

/** How long the page's "Slow to check and to save" holds an answer. */
const SLOW_MS = 4000;

/** Answer the list, a save or any of it after a while when the page asks for that, and at once otherwise. */
export function widgetsRoute(req, res, path) {
  const slow = path === "/widgets/" && req.headers["x-demo-slow"] !== undefined;
  if (path.startsWith("/widgets/") && (slow || req.headers["x-demo-wait"] === "1")) {
    setTimeout(() => answerRoute(req, res, path), SLOW_MS);
    return true;
  }
  return answerRoute(req, res, path);
}

function answerRoute(req, res, path) {
  // The chat's page sends no CSRF token, so these two ask for none.
  if (path === "/widgets/" && req.method === "GET") {
    const unlisted = refusalOf(req, "x-demo-refuse-list");
    if (unlisted !== undefined) {
      json(res, unlisted, { error: "refused, as the page asked" });
      return true;
    }
    const none = req.headers["x-demo-refuse-list"] === "empty";
    if (req.headers["x-demo-restore"] !== undefined) {
      for (const id of PINNED_AT_START.filter((id) => deleted.has(id))) {
        pinned.add(id);
      }
      deleted.clear();
      moved.clear();
      monthsVersion = 1;
      editions.clear();
    }
    const only = new URLSearchParams(req.url.split("?")[1]).get("pinned") === "1";
    json(res, 200, {
      widgets: [...[...saves.keys()].reverse(), ...Object.keys(CREATED)]
        .filter((id) => !none && visible(id) && (!only || pinned.has(id)))
        .map((id) => row(id, req)),
      modes: { personal: ["live", "snapshot"], shared: ["live", "snapshot"] },
    });
    return true;
  }
  if (path === "/widgets/" && req.method === "POST") {
    readBody(req, (body) => save(res, body));
    return true;
  }
  const match = ROUTE.exec(path);
  if (match === null) {
    return false;
  }
  const [, id, route] = match;
  const refusal = refusalOf(req, "x-demo-refuse");
  if (refusal !== undefined) {
    json(res, refusal, { error: "refused, as the page asked" });
  } else if (req.method !== "GET" && req.headers["x-csrftoken"] === undefined) {
    json(res, 403, { error: "CSRF token missing" });
  } else if (!visible(id)) {
    json(res, 404, { error: "no such widget" });
  } else if (req.method === "GET" && route === undefined) {
    if (id === "months" && req.headers["x-demo-update"] !== undefined) {
      monthsVersion += 1;
    } else if (req.headers["x-demo-update"] !== undefined) {
      editions.set(id, (editions.get(id) ?? 1) + 1);
      refreshedAt = 0;
    }
    const who = id === "renewals" ? { managed: managedBy(req) } : {};
    json(res, 200, { ...widget(id, req.headers.host), ...who });
  } else if (req.method === "DELETE" && route === undefined) {
    remove(res, id);
  } else if (req.method === "PATCH" && route === undefined) {
    readBody(req, ({ scope }) => move(res, id, scope));
  } else if (route === "pin" && req.headers["x-demo-no-pin"] !== undefined) {
    res.writeHead(404);
    res.end();
  } else if (route === "pin" && (req.method === "PUT" || req.method === "DELETE")) {
    pinned[req.method === "PUT" ? "add" : "delete"](id);
    res.writeHead(204);
    res.end();
  } else if (req.method === "POST" && (route === "refresh" || route === "actions")) {
    readBody(req, (body) => {
      const snapshot = widget(id).mode === "snapshot";
      if (!snapshot && saves.has(id)) {
        answerSaved(res, id, route);
      } else if (id === "months" && route === "refresh") {
        monthReads += 1;
        json(res, 200, { paths: widgetOutcomes(monthReads), version: monthsVersion });
      } else if (id === "reminders" && route === "refresh") {
        json(res, 200, { paths: waitingOutcomes() });
      } else if (id === "renewals" && route === "refresh") {
        renewalReads += 1;
        json(res, 200, { paths: [{ path: "/renewals", status: "ok", value: renewalsAt(renewalReads) }] });
      } else {
        post(res, snapshot, route, body);
      }
    });
  } else {
    json(res, 405, { error: "method not allowed" });
  }
  return true;
}
