// The editor elements: <ag-ui-routines>, <ag-ui-skills>, <ag-ui-connectors> and <ag-ui-named-agents>
// mounted away from the chat. /editors/ binds both to a chat that hands its editors to the page
// (data-editors="external"); /editors/?alone mounts them with only their URL
// and their own CSRF token, no chat on the page, and &narrow gives each a column of 240px.
// /editors/?down binds them to a chat whose capabilities document cannot be read until
// Let the server answer is pressed. The page hears it as ag-ui-capabilities-error, and
// Read what the server offers again calls the chat's retryCapabilities().
// /editors/?panel leaves the chat's own panels on, beside the same four elements. Their lists can be
// made slow or unreadable there and here, and there the code of the panels too: the chat asks for it
// when a panel first opens, so that box works before then (and not in the hosted demo, whose files
// no server answers for).
// Their writes can be made slow, or slow and refused, to see the buttons busy and a form held.
// Add one of each elsewhere writes to the server as another tab would: the lists show it on the next
// refresh(), and a form that is open then keeps what was typed. The page writes out each
// ag-ui-routines-change, ag-ui-skills-change and ag-ui-named-agents-change it hears.
import { defineChat } from "/agents-web-components/demo/bundle.js";
import { defineConnectors } from "/agents-web-components/demo/connectors.bundle.js";
import { defineNamedAgents } from "/agents-web-components/demo/named-agents.bundle.js";
import { defineRoutines } from "/agents-web-components/demo/routines.bundle.js";
import { defineSkills } from "/agents-web-components/demo/skills.bundle.js";

const params = new URLSearchParams(location.search);
const alone = params.has("alone");
const narrow = params.has("narrow");
const down = params.has("down");
const panel = params.has("panel");
const main = document.getElementById("main");
document.getElementById(narrow ? "nav-narrow" : alone ? "nav-alone" : down ? "nav-down" : panel ? "nav-panel" : "nav-bound").setAttribute("aria-current", "page");

const routines = document.createElement("ag-ui-routines");
const skills = document.createElement("ag-ui-skills");
const connectors = document.createElement("ag-ui-connectors");
// The page's stylesheet sizes the first two; these take the same share of its card.
connectors.style.flex = "1 1 auto";
const namedAgents = document.createElement("ag-ui-named-agents");
namedAgents.style.flex = "1 1 auto";

if (alone) {
  main.classList.add("alone");
  main.classList.toggle("narrow", narrow);
  routines.setAttribute("data-routines-url", "/agents-web-components/demo/routines/routines/");
  skills.setAttribute("data-skill-editor-url", "/agents-web-components/demo/skills/editor/");
  skills.setAttribute("data-csrf-token", "demo-token");
  connectors.setAttribute("data-connectors-url", "/agents-web-components/demo/connectors/");
  namedAgents.setAttribute("data-named-agents-url", "/agents-web-components/demo/named-agents/");
  namedAgents.setAttribute("data-routines-url", "/agents-web-components/demo/routines/routines/");
  document.getElementById("hint").textContent =
    "No chat on this page: each element has only its URL, and the skills one its own CSRF token. " +
    "Make this a routine and Draft one with the agent are absent, and a routine's last result " +
    "fires ag-ui-routines-open-thread, logged to the console.";
} else {
  const chat = document.createElement("ag-ui-chat");
  chat.id = "chat";
  for (const [name, value] of Object.entries({
    endpoint: "/agents-web-components/demo/agent/",
    placement: "embedded",
    "data-start-open": "",
    "data-routines-url": "/agents-web-components/demo/routines/routines/",
    "data-threads-url": "/agents-web-components/demo/routines/threads/",
    "data-skills-url": "/agents-web-components/demo/skills/",
    "data-skill-editor-url": "/agents-web-components/demo/skills/editor/",
    "data-skill-editor-button": "",
    "data-slash-commands": "true",
    "data-connectors-url": "/agents-web-components/demo/connectors/",
    "data-named-agents-url": "/agents-web-components/demo/named-agents/",
    ...(panel ? {} : { "data-editors": "external" }),
  })) {
    chat.setAttribute(name, value);
  }
  if (down) {
    chat.setAttribute("data-capabilities-url", "/agents-web-components/demo/capabilities/editors/");
    await fetch("/agents-web-components/demo/capabilities/down/", { method: "POST" });
    const up = document.getElementById("up");
    up.hidden = false;
    up.addEventListener("click", () => fetch("/agents-web-components/demo/capabilities/up/", { method: "POST" }));
    document.getElementById("unread").hidden = false;
    const said = document.getElementById("unread-said");
    let failures = 0;
    chat.addEventListener("ag-ui-capabilities-error", (event) => {
      failures += 1;
      const { url, status } = event.detail;
      said.textContent = `ag-ui-capabilities-error, ${failures} so far: ${url} answered ${status}.`;
    });
    document.getElementById("again").addEventListener("click", async () => {
      if ((await chat.retryCapabilities()) !== undefined) {
        said.textContent = "The chat has read it. Pressed again, the button asks nothing.";
      }
    });
  }
  document.getElementById("code").hidden = !panel;
  // Set before the class is there, and kept.
  chat.getHeaders = () => ({ "X-CSRFToken": "demo-token" });
  main.append(chat);
  routines.setAttribute("for", "chat");
  skills.setAttribute("for", "chat");
  connectors.setAttribute("for", "chat");
  namedAgents.setAttribute("for", "chat");
  document.getElementById("hint").textContent = down
    ? "The chat's capabilities document answers 503, so each element says it could not be loaded, " +
      "and the chat has no Routines or Skills button. " +
      "Try again fails until Let the server answer is pressed, then one press opens all four, " +
      "here or in an element. " +
      "Write a draft, scroll up or start a run first: all are kept."
    : panel
      ? "The chat opens its own panels here. Set their lists to take 4 seconds or to be unreadable, or " +
        "stop the code of the panels, then press Skills or Routines in the chat's header, or Connectors " +
        "in its More menu: the title and Back are there at once, and a failure has Try again. " +
        "Open all four again does the same for the elements."
      : "All four are bound by for=\"chat\", and the chat carries data-editors=\"external\": its " +
    "Routines and Skills buttons, More's Connectors and Agents rows, Make this a routine and the palette's " +
    "Manage skills land here " +
    "instead of in its panel. Send a turn, and Make this a routine appears at the foot of the list.";
  defineChat();
}

document.getElementById("routines-card").append(routines);
document.getElementById("skills-card").append(skills);
const card = document.createElement("div");
card.className = "card";
card.id = "connectors-card";
card.append(connectors);
document.getElementById("skills-card").after(card);
const agentsCard = document.createElement("div");
agentsCard.className = "card";
agentsCard.id = "namedAgents-card";
agentsCard.append(namedAgents);
card.after(agentsCard);
document.addEventListener("ag-ui-routines-open-thread", (event) => {
  console.info("ag-ui-routines-open-thread", event.detail);
});
document.addEventListener("ag-ui-open-editor", (event) => {
  const card = document.getElementById(`${event.detail.editor}-card`);
  card?.scrollIntoView({ block: "nearest", behavior: "smooth" });
});
document.getElementById("colleagues").addEventListener("click", async () => {
  await fetch("/agents-web-components/demo/skills/colleagues/", { method: "POST", headers: { "X-CSRFToken": "demo-token" } });
  // The list is read again as if the page were opened now.
  location.reload();
});
const refreshAll = () => Promise.all([routines, skills, connectors, namedAgents].map((one) => one.refresh()));
document.getElementById("refresh").addEventListener("click", refreshAll);
let added = 0;
document.getElementById("elsewhere").addEventListener("click", async () => {
  added += 1;
  const send = (url, body) =>
    fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRFToken": "demo-token" },
      body: JSON.stringify(body),
    });
  await send("/agents-web-components/demo/routines/routines/", {
    name: `Added elsewhere ${added}`,
    prompt: "Summarise the week.",
    schedule: { kind: "weekly", weekdays: [0], at: "09:00" },
    timezone: "UTC",
    enabled: true,
    preapprovedTools: [],
    confirmDestructive: [],
  });
  await send("/agents-web-components/demo/skills/editor/", {
    name: `added-elsewhere-${added}`,
    description: "Written in another tab.",
    body: "Summarise the week.",
    userInvocable: true,
    modelInvocable: true,
  });
  await send("/agents-web-components/demo/connectors/", { name: `Added elsewhere ${added}`, url: "https://mcp.example.com/mcp" });
});
document.getElementById("lists").addEventListener("change", ({ target }) =>
  fetch(`/agents-web-components/demo/editor-lists/${target.value}/`, { method: "POST" }),
);
document.getElementById("writes").addEventListener("change", ({ target }) =>
  fetch(`/agents-web-components/demo/editor-writes/${target.value}/`, { method: "POST" }),
);
document.getElementById("reopen").addEventListener("click", () => {
  for (const one of [routines, skills, connectors, namedAgents]) {
    one.reload();
  }
});
document.getElementById("code-down").addEventListener("change", ({ target }) =>
  fetch(target.checked ? "/agents-web-components/demo/panel-code/down/" : "/agents-web-components/demo/panel-code/up/", { method: "POST" }),
);
let heard = 0;
for (const type of ["ag-ui-routines-change", "ag-ui-skills-change", "ag-ui-named-agents-change"]) {
  document.addEventListener(type, ({ target, detail }) => {
    heard += 1;
    document.getElementById("heard").textContent = `${heard}: ${type} ${JSON.stringify(detail)}`;
    if (document.getElementById("on-change").checked) {
      void target.refresh();
    }
  });
}
// A box checked before a reload left the server that way.
document.getElementById("lists").value = "up";
document.getElementById("writes").value = "up";
document.getElementById("code-down").checked = false;
await Promise.all(
  ["/agents-web-components/demo/editor-lists/up/", "/agents-web-components/demo/editor-writes/up/", "/agents-web-components/demo/panel-code/up/"].map((url) => fetch(url, { method: "POST" })),
);
defineRoutines();
defineSkills();
defineConnectors();
defineNamedAgents();
