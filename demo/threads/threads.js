// The thread list demo: one chat, its conversations drawn twice by the host,
// as rows in a rail bound by for="chat" and as pills in the bar bound through
// the chat property.
import { defineChat } from "/agents-web-components/demo/bundle.js";
import { defineThreads } from "/agents-web-components/demo/threads.bundle.js";

const chat = document.getElementById("chat");
// /threads/?status (or ?status=stream) lists threads from a server that reports
// run status, and watches it, so each row carries its mark. Set before the
// element is defined, since data-threads-url is read while it connects.
const params = new URLSearchParams(location.search);
const status = params.get("status");
// /threads/?states lists them from a server whose lists the page can have late or failing, and
// which can refuse a rename or a delete.
const states = params.has("states");
// /threads/?children lists threads some of which are child sessions, so the rail and
// the pills draw them under their parents. It is polled: a message sent in a thread
// starts a child of it, which joins its parent's group on the next list.
if (params.has("children")) {
  document.body.toggleAttribute("data-children", true);
  chat.setAttribute("endpoint", "/agents-web-components/demo/children/agent/");
  chat.setAttribute("data-threads-url", "/agents-web-components/demo/children/threads/");
  chat.setAttribute("data-thread-status", "poll");
} else if (status !== null) {
  chat.setAttribute("endpoint", "/agents-web-components/demo/status/agent/");
  chat.setAttribute("data-threads-url", "/agents-web-components/demo/status/threads/");
  chat.setAttribute("data-thread-status", status === "stream" ? "stream" : "poll");
} else if (states) {
  document.body.toggleAttribute("data-states", true);
  chat.setAttribute("endpoint", "/agents-web-components/demo/checkpoints/agent/");
  chat.setAttribute("data-threads-url", "/agents-web-components/demo/checkpoints/threads/");
  chat.setAttribute("user-key", "ann");
  chat.headers = { "x-demo-person": "ann" };
}

defineChat();
defineThreads();
document.getElementById("pills").chat = chat;

// A host's own row: the title over a muted id, in place of the built-in content.
const rail = document.getElementById("rail");
document.getElementById("render-row").addEventListener("change", (event) => {
  rail.renderRow = event.target.checked
    ? (row) => {
        const node = document.createElement("span");
        node.style.display = "grid";
        const title = document.createElement("strong");
        title.textContent = row.title || "Untitled";
        const id = document.createElement("small");
        id.textContent = row.threadId;
        id.style.opacity = "0.6";
        node.append(title, id);
        return node;
      }
    : null;
});

// A store whose conversations take three seconds to load, as a slow data-threads-url would.
const slow = document.getElementById("slow");
slow.addEventListener(
  "change",
  () => {
    const store = chat.conversationStore;
    const load = store.loadMessages.bind(store);
    store.loadMessages = async (threadId) => {
      if (slow.checked) {
        await new Promise((resolve) => setTimeout(resolve, 3000));
      }
      return load(threadId);
    };
  },
  { once: true },
);

// What the server of ?states is asked for, in a header each.
const ask = (header, how) => {
  const { [header]: _, ...headers } = chat.headers;
  chat.headers = how === "" ? headers : { ...headers, [header]: how };
};
document.getElementById("listing").addEventListener("change", (event) => {
  ask("x-demo-list", event.target.value);
  for (const threads of document.querySelectorAll("ag-ui-threads")) {
    void threads.refresh();
  }
});
document.getElementById("changes").addEventListener("change", (event) => {
  ask("x-demo-change", event.target.value);
});
document.getElementById("person").addEventListener("click", () => {
  const next = chat.userKey === "bob" ? "ann" : "bob";
  ask("x-demo-person", next);
  chat.userKey = next;
});

// The page's own scheme and direction, which the lists take from it.
document.getElementById("dark").addEventListener("change", (event) => {
  document.documentElement.style.colorScheme = event.target.checked ? "dark" : "light";
  chat.setAttribute("theme", event.target.checked ? "dark" : "light");
});
document.getElementById("rtl").addEventListener("change", (event) => {
  document.documentElement.dir = event.target.checked ? "rtl" : "ltr";
});

document.getElementById("new-chat").addEventListener("click", () => chat.newChat());

const SEEDED = [
  { threadId: "demo-invoices", title: "Reconcile the March invoices" },
  { threadId: "demo-drafts", title: "Archive last year's drafts" },
  { threadId: "demo-prices", title: "Import the supplier price list" },
  { threadId: "demo-minutes", title: "Summarise the board minutes" },
  { threadId: "demo-welcome", title: "Draft the welcome email" },
];

document.getElementById("seed").addEventListener("click", async () => {
  for (const row of SEEDED) {
    chat.conversationStore.saveMessages(row.threadId, [
      { id: `u-${row.threadId}`, role: "user", content: row.title },
    ]);
  }
  for (const threads of document.querySelectorAll("ag-ui-threads")) {
    await threads.refresh();
  }
});
