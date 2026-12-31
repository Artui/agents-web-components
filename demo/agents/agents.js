// The agents home demo: one <ag-ui-agents> provider over two agents, a button
// per directory entry switching its chat, an <ag-ui-inbox> badge in the header
// (its own icon and a "See all" footer) and its list in the rail (what waits on the
// user, every agent, with each row's time and toggles for a host-drawn row and a host-worded time), and an
// <ag-ui-threads> bound through the provider, and the chat as placement="page".
// alone.html?piece=inbox|threads|chat imports each piece by itself. /agents/?stream watches the
// inbox by SSE instead of polling. /agents/?inbox=slow and ?inbox=failing start with an inbox that
// takes its time or answers 500, which "The inbox answers" under Demo tools changes at any time.
import { registerA2ui } from "/agents-web-components/demo/a2ui.bundle.js";
import { defineChat } from "/agents-web-components/demo/bundle.js";
import {
  AGENT_CHANGE_EVENT,
  AGENTS_CHANGE_EVENT,
  AGENTS_ERROR_EVENT,
  defineAgents,
  INBOX_CHANGE_EVENT,
} from "/agents-web-components/demo/root.bundle.js";
import { defineInbox, INBOX_ANSWER_EVENT, INBOX_SELECT_EVENT } from "/agents-web-components/demo/inbox.bundle.js";
import { defineThreads } from "/agents-web-components/demo/threads.bundle.js";

const home = document.getElementById("home");
const query = new URLSearchParams(location.search);
if (query.has("stream")) {
  home.setAttribute("data-inbox-transport", "stream");
}

// Read at each request, so a choice made here applies from the next poll or Try again.
const answers = document.getElementById("inbox-answers");
const setAnswers = (how) => {
  answers.value = how;
  home.headers = how === "" ? {} : { "X-Demo-Inbox": how };
};
answers.addEventListener("change", () => setAnswers(answers.value));

const log = (text) => {
  const item = document.createElement("li");
  item.textContent = text;
  document.getElementById("log").prepend(item);
};

const drawAgents = () => {
  const group = document.getElementById("agents");
  group.replaceChildren(
    ...home.agents.map((agent) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = agent.name;
      button.title = agent.description;
      button.setAttribute("aria-pressed", String(agent.id === home.agent));
      button.addEventListener("click", () => {
        home.agent = agent.id;
      });
      return button;
    }),
  );
};

home.addEventListener(AGENTS_CHANGE_EVENT, (event) => {
  log(`ag-ui-agents-change: ${event.detail.agents.map((agent) => agent.id).join(", ")}`);
  drawAgents();
});
home.addEventListener(AGENT_CHANGE_EVENT, (event) => {
  log(`ag-ui-agent-change: ${event.detail.agent.id} (${event.detail.agent.endpoint})`);
  drawAgents();
});
home.addEventListener(INBOX_CHANGE_EVENT, (event) => {
  log(`ag-ui-inbox-change: ${event.detail.threads.length} rows`);
});
home.addEventListener(AGENTS_ERROR_EVENT, (event) => {
  log(`ag-ui-agents-error: ${event.detail.during} (${event.detail.status})`);
});
home.addEventListener(INBOX_SELECT_EVENT, (event) => {
  log(`ag-ui-inbox-select: ${event.detail.agentId}/${event.detail.threadId}`);
});

home.addEventListener(INBOX_ANSWER_EVENT, (event) => {
  const { agentId, threadId, approved, outcome, status } = event.detail;
  log(
    `ag-ui-inbox-answer: ${agentId}/${threadId} ${approved ? "approved" : "denied"} -> ${outcome} (${status})`,
  );
});

// A host's own row: the title over a muted agent id, in place of the built-in
// content. Approve and Deny stay, since the row still carries its actions.
const railInbox = document.getElementById("rail-inbox");
document.getElementById("render-row").addEventListener("change", (event) => {
  railInbox.renderRow = event.target.checked
    ? (row) => {
        const node = document.createElement("span");
        node.style.display = "grid";
        const title = document.createElement("strong");
        title.textContent = row.title || "Untitled";
        const agent = document.createElement("small");
        agent.textContent = row.agentId;
        agent.style.opacity = "0.6";
        node.append(title, agent);
        return node;
      }
    : null;
});

// The host's words for the built-in rows' times. Rows already drawn take them by the
// next minute's update, so this sets renderRow again, which draws the rows at once.
const rowDate = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });
document.getElementById("row-dates").addEventListener("change", (event) => {
  railInbox.formatRelativeTime = event.target.checked
    ? (timestamp) => (Number.isFinite(timestamp) ? rowDate.format(timestamp) : "")
    : null;
  const { renderRow } = railInbox;
  railInbox.renderRow = renderRow;
});

// A widget of another agent: go to its agent and chat about it, in one go. The chip
// stays when Echo's conversation arrives, and the composer keeps focus when its
// capabilities do.
document.getElementById("about-widget").addEventListener("click", () => {
  home.agent = "echo";
  document
    .querySelector("ag-ui-chat")
    .chatAbout({ id: "42", title: "Open invoices", include: "both" });
});

// Before the element is defined, and kept: its first inbox read has the headers this sets.
setAnswers(["slow", "failing"].includes(query.get("inbox")) ? query.get("inbox") : "");
defineAgents();
defineChat();
// "show me an a2ui surface" draws one. Save under it follows the agent in front: the
// directory gives Echo a widgets_url, and Status null.
registerA2ui(document.querySelector("ag-ui-chat"));
defineThreads();
defineInbox();
