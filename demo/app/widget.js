// The widget demo: the list of the pinned widgets, a live widget, a shared snapshot and one that is gone, with the
// host's catalog, its headers, a tool that reads the page, and a log of every request
// the elements send and every event they fire.
import { defineChat } from "/agents-web-components/demo/bundle.js";
import {
  CHAT_ABOUT_EVENT,
  chartComponent,
  defineWidgets,
  WIDGET_ACTED_EVENT,
  WIDGET_DELETED_EVENT,
  WIDGET_ERROR_EVENT,
  WIDGET_LOADED_EVENT,
  WIDGET_PINNED_EVENT,
  WIDGET_REFRESHED_EVENT,
  WIDGET_SHARED_EVENT,
  WIDGETS_LOADED_EVENT,
} from "/agents-web-components/demo/widget.bundle.js";
import { withChart } from "/agents-web-components/demo/app/host-catalog.js";
import { bindPageLang } from "/agents-web-components/demo/app/page-lang.js";
import { bindStateStyles } from "/agents-web-components/demo/app/state-styles.js";

bindStateStyles();
bindPageLang();

const log = document.getElementById("log");
const note = (line) => {
  log.textContent = `${line}\n${log.textContent}`;
};

const send = window.fetch;
window.fetch = async (url, init) => {
  const response = await send(url, init);
  if (!String(url).includes("/agents-web-components/demo/widgets/")) {
    return response; // The chat's own.
  }
  const wait = response.headers.get("Retry-After");
  note(`${init.method} ${url}: ${response.status}${wait === null ? "" : `, Retry-After ${wait}`}`);
  return response;
};

// What was deleted or shared here is back each time the page is loaded.
await send("/agents-web-components/demo/widgets/", { headers: { "X-Demo-Restore": "1" } });

defineWidgets();
defineChat();

// Chat about this: the page decides which chat. It starts a new one first where asked to, since
// a new conversation is about nothing.
const chat = document.querySelector("ag-ui-chat");
document.addEventListener(CHAT_ABOUT_EVENT, ({ detail }) => {
  chat.setCollapsed(false);
  if (document.getElementById("new-chat").checked) {
    chat.newChat();
  }
  chat.chatAbout(detail);
});

for (const type of [
  WIDGET_LOADED_EVENT,
  WIDGET_REFRESHED_EVENT,
  WIDGET_ACTED_EVENT,
  WIDGET_DELETED_EVENT,
  WIDGET_PINNED_EVENT,
  WIDGET_SHARED_EVENT,
  WIDGET_ERROR_EVENT,
  WIDGETS_LOADED_EVENT,
  CHAT_ABOUT_EVENT,
]) {
  document.addEventListener(type, (event) => note(`${type} ${JSON.stringify(event.detail)}`));
}

// A link in a widget, or a button's openUrl: this page opens its own, and lets the rest go to a tab.
document.addEventListener("ag-ui-link", (event) => {
  const { href } = event.detail;
  const own = document.getElementById("route-links").checked && new URL(href).origin === location.origin;
  if (own) {
    event.preventDefault();
  }
  note(`ag-ui-link ${own ? "cancelled" : "let through"}: ${href}`);
});

const READ_PAGE_NOTE = {
  name: "read_page_note",
  description: "Read the note on this page.",
  parameters: { type: "object", properties: { field: { type: "string" } } },
  refreshable: true, // It reads, and changes nothing.
  handler: ({ field }) => ({ note: document.getElementById(field)?.value ?? null }),
};

// A format of this page's own beside CSV and TSV, as a host adds Excel with a library, and one that fails.
const EXPORTERS = [
  {
    id: "json",
    label: "JSON",
    handler: ({ id, title, data, readAt, withheld, unread }) => {
      const link = document.createElement("a");
      link.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
      link.download = `${id}.json`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
      const about = { id, title, item: data.title, rows: data.rows.length, readAt, withheld, unread };
      note(`This page's JSON exporter was given ${JSON.stringify(about)}`);
    },
  },
  {
    id: "broken",
    label: "One that fails",
    handler: async () => {
      throw new Error("this exporter always fails");
    },
  },
];

// One object for every widget: a card keeps what it drew while its catalog stays the same.
const CATALOG = withChart(chartComponent());

// In the task that connects the element, so the widget is fetched once, with all of it. A list
// takes the same and hands it to each of its cards.
function setUp(widget) {
  widget.catalog = CATALOG;
  widget.getHeaders = () => ({
    "X-CSRFToken": "demo-token",
    "X-Demo-Refuse": document.getElementById("refuse").value,
    "X-Demo-Wait": document.getElementById("slow").checked ? "1" : "0",
    "X-Demo-Refuse-List": document.getElementById("refuse-list").value, // Only the list's own request heeds it.
  });
  widget.exporters = EXPORTERS;
  widget.registerTool(READ_PAGE_NOTE);
}

document.querySelectorAll("ag-ui-widgets, ag-ui-widget").forEach(setUp);

const list = document.querySelector("ag-ui-widgets");
for (const name of ["delete", "share", "print", "print-all", "export"]) {
  const box = document.getElementById(`no-${name}`);
  const set = () => list.setAttribute(`data-${name}-button`, String(!box.checked));
  box.addEventListener("change", set);
  set(); // A reload keeps the box as it was.
}
for (const name of ["print-page-header", "print-all-text"]) {
  const choice = document.getElementById(name);
  const set = () => list.setAttribute(`data-${name}`, choice.value); // An empty value keeps everything.
  choice.addEventListener("change", set);
  set(); // A reload keeps the choice as it was.
}
// This page's own mark on a card that is shared, in place of the word: who sees it, with a link to more.
// It is a child of the list, so this page's styles reach it and a read of the list leaves it alone.
const READERS = {
  images: { initials: ["AS", "RC"], text: "2 people" },
  months: { initials: ["FT"], text: "Finance team" },
};
const ownMarks = document.getElementById("own-marks");
const markShared = () => {
  for (const { id, title, shared } of list.widgets) {
    const slot = `shared-mark-${id}`;
    const there = [...list.children].find((each) => each.slot === slot);
    if (!ownMarks.checked || !shared || !(id in READERS)) {
      there?.remove();
    } else if (there === undefined) {
      const { initials, text } = READERS[id];
      const mark = document.createElement("span");
      mark.slot = slot;
      mark.className = "readers";
      const link = document.createElement("a");
      link.href = "#readers";
      link.textContent = text;
      link.setAttribute("aria-label", `${text} can see ${title}`);
      const people = initials.map((each) => {
        const person = document.createElement("i");
        person.textContent = each;
        person.setAttribute("aria-hidden", "true");
        return person;
      });
      mark.append(...people, link);
      list.append(mark);
    }
  }
};
list.addEventListener(WIDGETS_LOADED_EVENT, markShared);
ownMarks.addEventListener("change", markShared);
// This page's own content for a list with nothing on it, in the slot "empty": it knows which list it has by the
// "pinned" attribute it sets itself.
const ownEmpty = document.getElementById("own-empty");
const nothing = document.createElement("p");
nothing.slot = "empty";
const words = document.createElement("span");
const ask = document.createElement("button");
ask.type = "button";
ask.textContent = "Ask the assistant for a chart";
ask.addEventListener("click", () => chat.setCollapsed(false));
nothing.append(words, " ", ask);
const offerEmpty = () => {
  words.textContent = list.hasAttribute("pinned") ? "You have pinned no chart." : "Nobody has saved a chart.";
  if (ownEmpty.checked) {
    list.append(nothing);
  } else {
    nothing.remove();
  }
};
ownEmpty.addEventListener("change", offerEmpty);
offerEmpty(); // A reload keeps the box as it was.
// How the arguments read on the question: titles and a choice for one tool, this page's own drawing for another.
const DISPLAYS = new Map([
  [
    "set_invoice_status",
    new Map([
      ["invoice", { title: "Invoice number" }],
      ["status", { title: "New status", choices: [{ const: "paid", title: "Paid in full" }] }],
      ["trace_id", { hidden: true }],
    ]),
  ],
]);
const drawReminder = (payload) =>
  payload.kind === "arguments" && payload.toolName === "send_reminders"
    ? `“${payload.args.message}” goes to ${payload.args.to}`
    : null;
const ownArguments = document.getElementById("own-arguments");
const wordArguments = () => {
  for (const element of document.querySelectorAll("ag-ui-widgets, ag-ui-widget")) {
    element.argumentDisplays = ownArguments.checked ? DISPLAYS : null;
    element.formatToolPayload = ownArguments.checked ? drawReminder : null;
  }
};
ownArguments.addEventListener("change", wordArguments);
wordArguments(); // A reload keeps the box as it was.
const headerButtons = document.getElementById("header-buttons");
const placeButtons = () => {
  for (const element of document.querySelectorAll("ag-ui-widgets, ag-ui-widget")) {
    element.setAttribute("data-header-buttons", headerButtons.value);
  }
};
headerButtons.addEventListener("change", placeButtons);
placeButtons(); // A reload keeps the choice as it was.
document.getElementById("pinned").addEventListener("change", ({ target }) => {
  list.toggleAttribute("pinned", target.checked);
  offerEmpty();
});
document.getElementById("reload").addEventListener("click", () => list.reload());
document
  .getElementById("reload-all")
  .addEventListener("click", () => list.reload({ widgets: "all" }));
// What a page does that hears that a widget was saved again, as on "ag-ui-invalidate".
for (const button of document.querySelectorAll(".save-and-load")) {
  const id = button.dataset.of;
  button.addEventListener("click", async () => {
    await send(`/agents-web-components/demo/widgets/${id}/`, { headers: { "X-Demo-Update": "1" } });
    note(`the server saved the widget ${id} again`);
    list.reload({ widgets: [id] });
    for (const widget of document.querySelectorAll(`ag-ui-widget[widget-id="${id}"]`)) {
      widget.reload();
    }
  });
}
// Another URL is another list, so the cards go and it is read as on a page that was just opened.
document.getElementById("anew").addEventListener("click", () => {
  const url = list.getAttribute("data-widgets-url");
  list.removeAttribute("data-widgets-url");
  list.setAttribute("data-widgets-url", url);
});
// As another page would: the card here learns of it at its next refresh.
document.getElementById("update").addEventListener("click", async () => {
  await send("/agents-web-components/demo/widgets/months/", { headers: { "X-Demo-Update": "1" } });
  note("the server saved the widget months again");
});
const blockImages = document.getElementById("block-images");
const setBlocking = () => {
  for (const element of [list, document.getElementById("images")]) {
    element.toggleAttribute("block-remote-images", blockImages.checked);
  }
};
blockImages.addEventListener("change", setBlocking);
setBlocking(); // A reload keeps the box as it was.

// A new element knows nothing of the last one's floor, so the server has to hold it back.
document.getElementById("again").addEventListener("click", () => {
  const live = document.getElementById("live");
  const next = live.cloneNode();
  setUp(next);
  live.replaceWith(next);
});
