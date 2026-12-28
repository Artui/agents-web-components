// The editor elements: <ag-ui-routines>, <ag-ui-skills> and <ag-ui-connectors>
// mounted away from the chat. /editors/ binds both to a chat that hands its editors to the page
// (data-editors="external"); /editors/?alone mounts them with only their URL
// and their own CSRF token, no chat on the page, and &narrow gives each a column of 240px.
// /editors/?down binds them to a chat whose capabilities document cannot be read until
// Let the server answer is pressed.
import { defineChat } from "/agents-web-components/demo/bundle.js";
import { defineConnectors } from "/agents-web-components/demo/connectors.bundle.js";
import { defineRoutines } from "/agents-web-components/demo/routines.bundle.js";
import { defineSkills } from "/agents-web-components/demo/skills.bundle.js";

const params = new URLSearchParams(location.search);
const alone = params.has("alone");
const narrow = params.has("narrow");
const down = params.has("down");
const main = document.getElementById("main");
document.getElementById(narrow ? "nav-narrow" : alone ? "nav-alone" : down ? "nav-down" : "nav-bound").setAttribute("aria-current", "page");

const routines = document.createElement("ag-ui-routines");
const skills = document.createElement("ag-ui-skills");
const connectors = document.createElement("ag-ui-connectors");
// The page's stylesheet sizes the other two; this one takes the same share of its card.
connectors.style.flex = "1 1 auto";

if (alone) {
  main.classList.add("alone");
  main.classList.toggle("narrow", narrow);
  routines.setAttribute("data-routines-url", "/agents-web-components/demo/routines/routines/");
  skills.setAttribute("data-skill-editor-url", "/agents-web-components/demo/skills/editor/");
  skills.setAttribute("data-csrf-token", "demo-token");
  connectors.setAttribute("data-connectors-url", "/agents-web-components/demo/connectors/");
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
    "data-editors": "external",
  })) {
    chat.setAttribute(name, value);
  }
  if (down) {
    chat.setAttribute("data-capabilities-url", "/agents-web-components/demo/capabilities/editors/");
    await fetch("/agents-web-components/demo/capabilities/down/", { method: "POST" });
    const up = document.getElementById("up");
    up.hidden = false;
    up.addEventListener("click", () => fetch("/agents-web-components/demo/capabilities/up/", { method: "POST" }));
  }
  chat.getHeaders = () => ({ "X-CSRFToken": "demo-token" });
  main.append(chat);
  routines.setAttribute("for", "chat");
  skills.setAttribute("for", "chat");
  connectors.setAttribute("for", "chat");
  document.getElementById("hint").textContent = down
    ? "The chat's capabilities document answers 503, so each element says it could not be loaded. " +
      "Try again fails until Let the server answer is pressed, then one press opens all three. " +
      "Write a draft or start a run first: both are kept."
    : "All three are bound by for=\"chat\", and the chat carries data-editors=\"external\": its " +
    "Routines and Skills buttons, More's Connectors row, Make this a routine and the palette's " +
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
defineRoutines();
defineSkills();
defineConnectors();
