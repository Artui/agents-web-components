// The shapes below are the django-ag-ui profile of the contract (docs/contract/django-ag-ui-profile.md).
// Self-contained demo server. `make demo` installs, builds the vendored bundles
// the pages load, and runs this; then open http://localhost:5173 for the
// scenario index (app/index.html), one page per feature.
//
// It binds every interface, so the addresses it prints are reachable from other
// devices on the same network — which is the only way to look at the
// small-viewport layout on a real phone, keyboard and all, rather than at a
// resized desktop window pretending to be one. It serves a scripted mock agent
// and the demo pages, and holds nothing but what the page puts in the browser's
// own storage. Set HOST=127.0.0.1 to keep it to this machine.
//
// Speaks just enough of the AG-UI wire protocol for @ag-ui/client's HttpAgent:
// a POST of RunAgentInput is answered with an SSE stream of AG-UI events. The
// scripted agent fills an article form via frontend tools, pausing on the
// destructive "save" for the inline confirmation card.
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { childSessionsRoute } from "./child-sessions.mjs";
import { agentsHomeRoute } from "./agents-home.mjs";
import { answerRoute } from "./answer.mjs";
import { detachedRoute } from "./detached-runs.mjs";
import { imagesRoute, imageComponents } from "./remote-images.mjs";
import { mentionsRoute } from "./mentions.mjs";
import { namedAgentsRoute } from "./named-agents.mjs";
import { MODEL_FILES, MODEL_PICTURE } from "./model-files.mjs";
import { readOnlySkills, refusesInclude } from "./managed.mjs";
import { LIMIT_AGENT, roundLimitRoute, storingRun } from "./round-limit.mjs";
import { runCheckpointsRoute } from "./run-checkpoints.mjs";
import { subagentStopRoute } from "./subagent-stop.mjs";
import { taskControlsRoute } from "./task-controls.mjs";
import { statusRoute } from "./thread-status.mjs";
import { chartSurface } from "./months-chart.mjs";
import { drew, widgetsRoute } from "./widgets.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const PORT = Number(process.env.PORT ?? 5173);
// The unspecified IPv6 address, which on a dual-stack host also accepts IPv4 --
// so this reaches the local network and `http://[::1]:5173` still answers.
// Plain "0.0.0.0" is IPv4-only and quietly drops the IPv6 loopback, which is
// what `localhost` resolves to first on most machines.
const HOST = process.env.HOST ?? "::";
// Put before a path the server sends the page; set only where the hosted demo is
// served under a path of its own (demo/pages/).
const DEMO_BASE = process.env.DEMO_BASE ?? "";

const HTML = "text/html; charset=utf-8";
// The scenario index is one page: `/` is the start page and `/scenarios/<name>/` a
// scenario, each its own URL and its own stored conversation (see app/app.js).
// The full page is the chat as a route of its own (see page/index.html), which
// is the layout the greeting on an empty conversation is for.
const APP_PAGE = { path: "app/index.html", contentType: HTML };
const SCENARIO_PATH = /^\/scenarios\/[a-z0-9-]+\/$/;
// Static files are served from these directories only, by extension.
const STATIC_DIRS = ["app", "page", "threads", "agents", "editors", "answer"];
const TYPES = new Map([
  [".html", HTML],
  [".js", "text/javascript"],
  [".css", "text/css; charset=utf-8"],
]);
const PAGE_ASSETS = new Map([
  ["/page/", { path: "page/index.html", contentType: HTML }],
  // The thread list in a host's own chrome: pills in a bar, rows in a rail.
  ["/threads/", { path: "threads/index.html", contentType: HTML }],
  // Several agents under one <ag-ui-agents> provider: its directory and inbox.
  ["/agents/", { path: "agents/index.html", contentType: HTML }],
  // The routines and skill editors as elements of their own, beside a chat or alone.
  ["/editors/", { path: "editors/index.html", contentType: HTML }],
  // One-click answers about a subject, from an answers mount.
  ["/answer/", { path: "answer/index.html", contentType: HTML }],
  // Every page loads it; it does nothing unless the URL carries `?readout`.
  ["/viewport-readout.js", { path: "viewport-readout.js", contentType: "text/javascript" }],
]);
// The vendored bundles the pages import, each under a short name.
const BUNDLES = new Map([
  ["/bundle.js", "agents-web-components.bundle.js"],
  ["/root.bundle.js", "agents-web-components.root.bundle.js"],
  ["/a2ui.bundle.js", "agents-web-components.a2ui.bundle.js"],
  ["/mcp-apps.bundle.js", "agents-web-components.mcp-apps.bundle.js"],
  ["/threads.bundle.js", "agents-web-components.threads.bundle.js"],
  ["/inbox.bundle.js", "agents-web-components.inbox.bundle.js"],
  ["/routines.bundle.js", "agents-web-components.routines.bundle.js"],
  ["/skills.bundle.js", "agents-web-components.skills.bundle.js"],
  ["/answer.bundle.js", "agents-web-components.answer.bundle.js"],
  ["/connectors.bundle.js", "agents-web-components.connectors.bundle.js"],
  ["/named-agents.bundle.js", "agents-web-components.named-agents.bundle.js"],
  ["/widget.bundle.js", "agents-web-components.widget.bundle.js"],
]);

/** The page or file a GET path names, or undefined. */
function pageAsset(path) {
  if (path === "/" || path === "/index.html" || SCENARIO_PATH.test(path)) {
    return APP_PAGE;
  }
  const known = PAGE_ASSETS.get(path);
  if (known !== undefined) {
    return known;
  }
  const match = /^\/([a-z]+)\/([a-z0-9-]+(\.[a-z]+))$/.exec(path);
  if (match === null || !STATIC_DIRS.includes(match[1]) || !TYPES.has(match[3])) {
    return undefined;
  }
  return { path: `${match[1]}/${match[2]}`, contentType: TYPES.get(match[3]) };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Fresh ids per message and per tool call, as a real server issues.
//
// This mattered more than it looks. The scripted answers used to stream under
// fixed ids ("m-done", "tc1"...), and @ag-ui/client keys assistant messages by
// messageId: a TEXT_MESSAGE_START for an id already in the history appends to
// that message rather than starting a new one. So repeating the same prompt
// concatenated every answer onto one entry, which then replayed out of order on
// reload (a single grown message sitting where it was first created, with the
// later prompts after it) and tripped the unfinished-run notice. Three symptoms
// that all read as component bugs, from one line of harness.
const id = (prefix) => `${prefix}-${Math.random().toString(36).slice(2, 10)}`;

// The stored skills behind the skill editor scenario, shaped as django-ag-ui's
// SkillEditorView answers them. A write without a CSRF header is refused as
// Django's middleware refuses it, so the page has to send the live header. A
// skill the user writes is "personal" unless they choose otherwise, the one the
// agent drafts "shared", so the list shows both badges. `by` is who made it, which
// the wire does not say: a skill taken back is that person's alone.
const EDITOR_SKILLS = [];
let editorNextId = 1;

function editorSkill(draft, scope = "personal", by = "me") {
  const skill = { ...draft, id: String(editorNextId), enabled: true, scope, by };
  editorNextId += 1;
  EDITOR_SKILLS.push(skill);
  return skill;
}

const editorVisible = () =>
  EDITOR_SKILLS.filter((skill) => skill.scope === "shared" || skill.by === "me");

// Whether skills move is the policy's say on a real server; here the page asks for one by header:
// "may-not-share", "refuse" (offered, then a 403) or "older" (neither key).
const editorMoves = (req) => req.headers["x-demo-skills"] ?? "both";

function skillEntry({ by: _by, ...skill }, moves) {
  if (moves === "older") {
    return skill;
  }
  const to = skill.scope === "shared" ? "personal" : "shared";
  return { ...skill, scopes: to === "shared" && moves === "may-not-share" ? [] : [to] };
}

/** Whether /editors/?down holds its capabilities document back, for the elements to say so. */
let editorsCapabilitiesDown = false;
/** How the editors' lists answer, as /editors/ asks: "up", "slow" (after 4 seconds) or "down". */
let editorLists = "up";
/** How the editors' writes answer, as /editors/ asks: "up", "slow" (after 4 seconds) or "refused" (then too). */
let editorWrites = "up";
/** Whether the code of the chat's panels cannot be read, as /editors/?panel asks. */
let panelCodeDown = false;
const EDITOR_LISTS = ["/routines/routines/", "/skills/editor/", "/connectors/available/", "/named-agents/"];

// Two shared skills of other people: one of a name the user may want too, and one whose
// maker is not known, which cannot be taken back.
function colleaguesSkills() {
  const flags = { userInvocable: true, modelInvocable: true };
  for (const [name, by] of [["weekly-report", "colleague"], ["house-style", null]]) {
    if (!EDITOR_SKILLS.some((skill) => skill.name === name && skill.by === by)) {
      const description = `A colleague's shared skill, /${name}.`;
      editorSkill({ name, description, body: "Collect the tickets.", ...flags }, "shared", by);
    }
  }
}

function editorNameTaken({ name, scope, by = "me", id }) {
  return EDITOR_SKILLS.some(
    (each) =>
      each.name === name && each.id !== id && each.scope === scope && (scope === "shared" || each.by === by),
  );
}

/** What a move of `skill` to `scope` is refused with, as the released server words it, or null. */
function moveRefusal(skill, scope, moves) {
  if (moves === "refuse") {
    return [403, { error: "This skill may not be written by this caller." }];
  }
  if (scope === "personal" && skill.by === null) {
    return [400, { error: "Nobody made this skill, so turn it off instead.", field: "scope" }];
  }
  return editorNameTaken({ ...skill, scope })
    ? [400, { error: `Another skill in the same scope is already named '${skill.name}'.`, field: "name" }]
    : null;
}

/** What a draft is refused with: the message and the field, or null. */
function editorRefusal(draft) {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(draft.name ?? "")) {
    const error = `Skill name '${draft.name ?? ""}' must be kebab-case: lowercase letters, digits and single hyphens.`;
    return { error, field: "name" };
  }
  if ((draft.description ?? "").trim() === "") {
    return { error: "A skill needs a description.", field: "description" };
  }
  if (editorNameTaken(draft)) {
    return { error: `Another skill in the same scope is already named '${draft.name}'.`, field: "name" };
  }
  return null;
}

function editorRoute(req, res, path) {
  const json = (status, body) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(body));
  };
  const moves = editorMoves(req);
  const readOnly = readOnlySkills(req);
  if (req.method === "GET" && path === "/skills/") {
    json(
      200,
      [...editorVisible(), ...readOnly].filter((skill) => skill.enabled && skill.userInvocable).map((skill) => ({
        name: skill.name,
        title: skill.name,
        description: skill.description,
        ...(skill.managed === undefined ? {} : { managed: skill.managed }),
      })),
    );
    return;
  }
  if (req.method === "GET") {
    const include = new URL(req.url, "http://demo").searchParams.get("include");
    if (include !== null && refusesInclude(req)) {
      json(400, { error: "Unknown parameter 'include'." });
      return;
    }
    const createScopes = moves === "may-not-share" ? ["personal"] : ["personal", "shared"];
    json(200, {
      skills: [
        ...editorVisible().map((skill) => skillEntry(skill, moves)),
        ...(include === "readonly" ? readOnly : []),
      ],
      ...(moves === "older" ? {} : { createScopes }),
    });
    return;
  }
  if (req.headers["x-csrftoken"] === undefined) {
    json(403, { detail: "CSRF Failed: CSRF token missing." });
    return;
  }
  let body = "";
  req.on("data", (chunk) => {
    body += chunk;
  });
  req.on("end", () => {
    const draft = JSON.parse(body || "{}");
    const id = path.slice("/skills/editor/".length).replace(/\/$/, "");
    if (path === "/skills/colleagues/") {
      colleaguesSkills();
      json(200, {});
      return;
    }
    if (req.method === "POST") {
      const { scope = "personal", ...fields } = draft;
      const refusal = editorRefusal({ ...fields, scope });
      if (refusal !== null) {
        json(400, refusal);
        return;
      }
      json(201, skillEntry(editorSkill(fields, scope), moves));
      return;
    }
    if (readOnly.some((skill) => skill.id === id)) {
      json(403, { error: "This skill may not be written by this caller." });
      return;
    }
    const index = EDITOR_SKILLS.findIndex((skill) => skill.id === id);
    if (index < 0) {
      json(404, { error: "not found" });
      return;
    }
    const current = EDITOR_SKILLS[index];
    if (req.method === "PATCH" && draft.scope !== undefined) {
      // Slowly, so that what the form says meanwhile can be read.
      setTimeout(() => {
        const refusal = moveRefusal(current, draft.scope, moves);
        if (refusal !== null) {
          json(...refusal);
          return;
        }
        current.scope = draft.scope;
        const seen = editorVisible().includes(current);
        json(200, { ...skillEntry(current, moves), ...(seen ? {} : { scopes: [] }) });
      }, 900);
      return;
    }
    if (req.method === "PATCH") {
      current.enabled = draft.enabled === true;
      json(200, skillEntry(current, moves));
      return;
    }
    // A replace moves nothing, whatever scope it names.
    const { scope: _scope, ...fields } = draft;
    const refusal = editorRefusal({ ...current, ...fields });
    if (refusal !== null) {
      json(400, refusal);
      return;
    }
    Object.assign(current, fields, { id });
    json(200, skillEntry(current, moves));
  });
}

// The connectors editor (django-ag-ui 0.94.0's connectors/ mount) in memory.
// /connectors/ and /connectors-coop/ share it; the second's consent page sends
// Cross-Origin-Opener-Policy, which cuts the popup off from the chat the way a
// real provider's sign-in page does, so its callback reaches it by the channel alone. GitHub is the
// caller's to edit; Linear (team) and Team wiki an editor added, so the caller
// sees them read only through available/, Team wiki with one shared credential
// and Team drive with one no editor has connected yet.
// Sentry's search now declares an app view nobody approved, so it tests as View
// changed (0.96.0); its credential is everyone's, so its Sign out asks first; Notion's stored sign-in cannot be used, so it answers 409
// needs_sign_in until Connect signs in again. A tool's fourth item is its view.
// GitHub's get_check_runs was always allowed while it only read, which it no longer does (0.139.0).
// Asana and Team CRM may not be used, and say why (0.140.0); Figma says so only once it is turned on,
// as a plan that ended while the list was open does.
const CONNECTOR_TOOLS = {
  "mcp.linear.app": [
    ["search", "Search issues.", true],
    ["create_issue", "Open an issue.", true],
    ["delete_issue", "Delete an issue for good.", false],
  ],
  "api.github.example": [
    ["list_pull_requests", "List open pull requests.", true],
    ["merge_pull_request", "Merge a pull request.", false],
    ["get_check_runs", "Read a pull request's checks, and rerun the failed ones.", true],
  ],
  "wiki.example": [["read_page", "Read a wiki page by its title.", true]],
  "mcp.sentry.example": [
    ["search_issues", "Search error issues.", true, "ui://sentry/issues.html"],
    ["resolve_issue", "Mark an issue resolved.", false],
  ],
  "mcp.notion.example": [["search_pages", "Search the workspace's pages.", true]],
};
// The tools only a connector's view may call, never the model (visibility ["app"]).
const CONNECTOR_APP_TOOLS = {
  "api.github.example": [
    ["approve_pull_request", "Approve a pull request.", "ui://github/pulls.html"],
    ["comment_on_pull_request", "Comment on a pull request.", "ui://github/pulls.html"],
  ],
};
const CONNECTOR_HASHES = { list_pull_requests: "h-list-v2" };
const CONNECTORS = [
  {
    id: "1",
    name: "GitHub",
    url: "https://api.github.example/mcp",
    host: "api.github.example",
    enabled: true,
    authorized: true,
    allowedTools: ["list_pull_requests", "merge_pull_request", "get_check_runs", "approve_pull_request"],
    approvedTools: [
      { name: "list_pull_requests", schemaHash: "h-list-v1" },
      { name: "merge_pull_request", schemaHash: "h-merge_pull_request-v1" },
      { name: "get_check_runs", schemaHash: "h-get_check_runs-v1" },
      { name: "close_issue", schemaHash: "h-close_issue-v1" },
      { name: "approve_pull_request", schemaHash: "h-approve_pull_request-v1", appOnly: true },
    ],
    alwaysAllowedTools: ["get_check_runs"],
    endedTools: ["get_check_runs"],
    editable: true,
    sharedCredential: false,
  },
  {
    id: "2",
    name: "Linear (team)",
    url: "https://mcp.linear.app/mcp",
    host: "mcp.linear.app",
    enabled: true,
    authorized: false,
    allowedTools: ["search", "create_issue", "update_issue"],
    approvedTools: [
      { name: "search", schemaHash: "h-search-v1" },
      { name: "create_issue", schemaHash: "h-create_issue-v1" },
      { name: "update_issue", schemaHash: "h-update_issue-v1", appOnly: true },
    ],
    alwaysAllowedTools: [],
    editable: false,
    sharedCredential: false,
  },
  {
    id: "3",
    name: "Team wiki",
    url: "https://wiki.example/mcp",
    host: "wiki.example",
    enabled: true,
    authorized: true,
    allowedTools: ["read_page"],
    approvedTools: [{ name: "read_page", schemaHash: "h-read_page-v1" }],
    alwaysAllowedTools: [],
    editable: false,
    sharedCredential: true,
  },
  {
    id: "4",
    name: "Sentry",
    url: "https://mcp.sentry.example/mcp",
    host: "mcp.sentry.example",
    enabled: true,
    authorized: true,
    allowedTools: ["search_issues"],
    approvedTools: [
      { name: "search_issues", schemaHash: "h-search_issues-v1" },
      { name: "resolve_issue", schemaHash: "h-resolve_issue-v1" },
    ],
    alwaysAllowedTools: [],
    editable: true,
    sharedCredential: true,
  },
  {
    id: "5",
    name: "Notion",
    url: "https://mcp.notion.example/mcp",
    host: "mcp.notion.example",
    enabled: true,
    authorized: true,
    allowedTools: ["search_pages"],
    approvedTools: [{ name: "search_pages", schemaHash: "h-search_pages-v1" }],
    alwaysAllowedTools: [],
    editable: true,
    sharedCredential: false,
    signInGone: true,
  },
  {
    id: "6",
    name: "Team drive",
    url: "https://mcp.drive.example/mcp",
    host: "mcp.drive.example",
    enabled: true,
    authorized: false,
    allowedTools: [],
    approvedTools: [],
    alwaysAllowedTools: [],
    editable: false,
    sharedCredential: true,
  },
  {
    id: "7",
    name: "Asana",
    url: "https://mcp.asana.example/mcp",
    host: "mcp.asana.example",
    enabled: true,
    authorized: true,
    allowedTools: [],
    approvedTools: [],
    alwaysAllowedTools: [],
    editable: true,
    sharedCredential: false,
    unavailableReason: "The plan of Acme ended on 1 March. <b>Renew it</b> to use this connector.",
  },
  {
    id: "8",
    name: "Team CRM",
    url: "https://mcp.crm.example/mcp",
    host: "mcp.crm.example",
    enabled: true,
    authorized: false,
    allowedTools: ["find_customer"],
    approvedTools: [{ name: "find_customer", schemaHash: "h-find_customer-v1" }],
    alwaysAllowedTools: [],
    editable: false,
    sharedCredential: false,
    unavailableReason:
      "Your administrator paused this connector while its data moves to the new region. It comes back on its own: see https://status.example/incidents/crm-move-to-the-new-region-in-progress.",
  },
  {
    id: "9",
    name: "Figma",
    url: "https://mcp.figma.example/mcp",
    host: "mcp.figma.example",
    enabled: false,
    authorized: true,
    allowedTools: [],
    approvedTools: [],
    alwaysAllowedTools: [],
    editable: true,
    sharedCredential: false,
    endsOnUse: "The plan of Acme ended while this list was open.",
  },
];
let connectorIds = 9;

/** The editor's entry: every field but editable and what the demo keeps to itself. */
function editorEntry({ editable, approvedViews, signInGone, endsOnUse, endedTools, ...entry }) {
  return entry;
}

/** Whether a run may skip the question: an always allow that ended is stored and does not count. */
function alwaysAllows(connector, name) {
  return connector.alwaysAllowedTools.includes(name) && !connector.endedTools?.includes(name);
}

/** A row of available/: the editor's entry for an editable one, no URL for the rest. */
function availableEntry(connector) {
  if (connector.editable) {
    return { ...editorEntry(connector), editable: true };
  }
  const { id, name, host, enabled, sharedCredential, authorized, allowedTools } = connector;
  const held = connector.approvedTools.filter((tool) => allowedTools.includes(tool.name));
  const named = (appOnly) =>
    held.filter((tool) => (tool.appOnly === true) === appOnly).map((tool) => tool.name).sort();
  const tools = named(false);
  const reason = connector.unavailableReason === undefined ? {} : { unavailableReason: connector.unavailableReason };
  return { id, name, host, enabled, editable: false, sharedCredential, authorized, tools, appTools: named(true), ...reason };
}

function connectorTools(connector) {
  const approved = new Map(connector.approvedTools.map((tool) => [tool.name, tool.schemaHash]));
  const offered = CONNECTOR_TOOLS[connector.host] ?? [];
  const views = connector.approvedViews ?? {};
  const tools = offered.map(([name, description, canAlwaysAllow, viewUri = null]) => {
    const schemaHash = CONNECTOR_HASHES[name] ?? `h-${name}-v1`;
    const status = !approved.has(name)
      ? "new"
      : approved.get(name) === schemaHash
        ? "approved"
        : "changed";
    return {
      viewUri,
      viewChanged: status === "approved" && (views[name] ?? null) !== viewUri,
      name,
      description,
      inputSchema: { type: "object" },
      schemaHash,
      status,
      allowed: connector.allowedTools.includes(name),
      alwaysAllowed: alwaysAllows(connector, name),
      canAlwaysAllow,
    };
  });
  const appTools = (CONNECTOR_APP_TOOLS[connector.host] ?? []).map(([name, description, viewUri]) => {
    const schemaHash = `h-${name}-v1`;
    const status = !approved.has(name) ? "new" : approved.get(name) === schemaHash ? "approved" : "changed";
    const allowed = connector.allowedTools.includes(name);
    return {
      viewUri,
      viewChanged: false,
      name,
      description,
      inputSchema: { type: "object" },
      schemaHash,
      status,
      allowed,
      alwaysAllowed: false,
      canAlwaysAllow: false,
    };
  });
  const names = new Set([...offered, ...(CONNECTOR_APP_TOOLS[connector.host] ?? [])].map(([name]) => name));
  return { tools, appTools, removed: [...approved.keys()].filter((name) => !names.has(name)) };
}

function connectorPage(res, title, script, coop) {
  const headers = { "Content-Type": "text/html; charset=utf-8" };
  if (coop) {
    headers["Cross-Origin-Opener-Policy"] = "same-origin";
  }
  res.writeHead(200, headers);
  res.end(
    `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title>` +
      '<style>body{font:15px system-ui;margin:2rem;line-height:1.5}a{margin-right:1rem}</style>' +
      `</head><body>${script}</body></html>`,
  );
}

function connectorsRoute(req, res, match) {
  const [, mount, id, action] = match;
  const base = `${DEMO_BASE}/${mount}/`;
  const coop = mount === "connectors-coop";
  const json = (status, body) => {
    res.writeHead(status, body === null ? {} : { "Content-Type": "application/json" });
    res.end(body === null ? undefined : JSON.stringify(body));
  };
  if (id === "available" && action === undefined) {
    // Matched before any id: "available" is a route, never a connector.
    json(200, { connectors: CONNECTORS.map(availableEntry) });
    return;
  }
  const connector = CONNECTORS.find((one) => one.id === id);
  if (id !== undefined && connector === undefined) {
    json(404, { error: "not found" });
    return;
  }
  if (action === "authorize" && connector.sharedCredential && !connector.editable) {
    json(403, { error: "Only an editor connects a shared credential." });
    return;
  }
  if (req.method === "DELETE" && action === "authorize") {
    // Sign out: the caller's credential goes, or everyone's for an editor, and nothing else.
    connector.authorized = false;
    json(204, null);
    return;
  }
  if (connector !== undefined && !connector.editable && action !== "authorize" && action !== "consent" && action !== "callback") {
    // The editor's routes touch only what the caller may write.
    json(404, { error: "not found" });
    return;
  }
  if (req.method === "GET" && action === "authorize" && connector.unavailableReason !== undefined) {
    json(409, { error: connector.unavailableReason });
    return;
  }
  if (req.method === "GET" && action === "authorize") {
    // The flow's redirect to the provider: here a consent page on this origin.
    res.writeHead(302, { Location: `${base}${id}/consent/` });
    res.end();
    return;
  }
  if (req.method === "GET" && action === "consent") {
    const back = `${base}${id}/callback/`;
    connectorPage(
      res,
      `Sign in to ${connector.name}`,
      `<h1>${connector.name} wants access</h1>` +
        `<p>A stand-in for the provider's consent page${coop ? ", sent with Cross-Origin-Opener-Policy, so the callback reaches the chat by the channel alone" : ""}.</p>` +
        `<a href="${back}">Allow</a><a href="${back}?error=denied">Deny</a>`,
      coop,
    );
    return;
  }
  if (req.method === "GET" && action === "callback") {
    // django-ag-ui's callback page (0.136.0): on the channel, and to its opener from the mount's origin.
    const ok = !(req.url ?? "").includes("error=");
    connector.authorized = connector.authorized || ok;
    connector.signInGone = connector.signInGone && !ok;
    const message = JSON.stringify({ type: "ag_ui.connector_authorized", id, ok });
    const title = ok ? `Connected ${connector.name}` : `${connector.name} was not connected`;
    connectorPage(
      res,
      title,
      `<p>${title}. You can close this window.</p><script>` +
        `new BroadcastChannel("ag_ui.connector_authorized").postMessage(${message});` +
        `if (window.opener) { window.opener.postMessage(${message}, location.origin); }` +
        "window.close();</script>",
      false,
    );
    return;
  }
  if (req.method === "GET" && id === undefined) {
    json(200, { connectors: CONNECTORS.filter((one) => one.editable).map(editorEntry) });
    return;
  }
  if (req.method === "GET") {
    res.writeHead(405, { Allow: "PUT, PATCH, DELETE" });
    res.end();
    return;
  }
  if (req.method === "DELETE") {
    CONNECTORS.splice(CONNECTORS.indexOf(connector), 1);
    json(204, null);
    return;
  }
  let raw = "";
  req.on("data", (chunk) => {
    raw += chunk;
  });
  req.on("end", () => {
    const body = JSON.parse(raw || "{}");
    if (id === undefined) {
      const name = typeof body.name === "string" ? body.name.trim() : "";
      if (name === "") {
        json(400, { error: "A connector needs 'name' as a string.", field: "name" });
        return;
      }
      let host = "";
      try {
        const parsed = new URL(body.url);
        host = parsed.protocol === "https:" ? parsed.hostname : "";
      } catch {}
      if (host === "" || /^(localhost|10\.|192\.168\.|127\.)/.test(host)) {
        json(400, { error: "A private address: only https to a public host.", field: "url" });
        return;
      }
      connectorIds += 1;
      const created = {
        id: String(connectorIds),
        name,
        url: body.url,
        host,
        enabled: true,
        authorized: false,
        allowedTools: [],
        approvedTools: [],
        alwaysAllowedTools: [],
        editable: true,
        sharedCredential: body.sharedCredential === true,
      };
      CONNECTORS.push(created);
      json(201, editorEntry(created));
      return;
    }
    if (action === "authorize") {
      connector.authorized = typeof body.token === "string" && body.token !== "";
      json(200, { id, authorized: connector.authorized });
      return;
    }
    const turningOn = req.method === "PATCH" && body.enabled === true;
    if (turningOn && connector.endsOnUse !== undefined) {
      connector.unavailableReason = connector.endsOnUse;
    }
    if ((action === "test" || turningOn) && connector.unavailableReason !== undefined) {
      json(409, { error: connector.unavailableReason });
      return;
    }
    if (action === "test" && req.headers["x-demo-connector-down"] !== undefined) {
      // Ahead of the sign-in: a server that cannot be reached says nothing about it.
      json(502, { error: "The server did not list its tools.", status: "unreachable" });
      return;
    }
    if ((action === "test" || req.method === "PUT") && connector.signInGone) {
      json(409, { error: "Sign in to this connector again.", status: "needs_sign_in" });
      return;
    }
    if (action === "test") {
      if (connector.host.startsWith("down.")) {
        json(502, { error: "The server did not list its tools.", status: "unreachable" });
      } else if (connector.host.startsWith("refused.")) {
        json(422, { error: "Resolves to a private address.", status: "refused" });
      } else {
        json(200, connectorTools(connector));
      }
      return;
    }
    if (req.method === "PATCH") {
      connector.enabled = body.enabled === true;
      json(200, editorEntry(connector));
      return;
    }
    const tools = Array.isArray(body.tools) ? body.tools : [];
    const badMark = tools.some(
      ({ alwaysAllowed, newAlwaysAllow = false }) =>
        typeof newAlwaysAllow !== "boolean" || (newAlwaysAllow && alwaysAllowed !== true),
    );
    if (badMark) {
      const shape = "{name, schemaHash, allowed, alwaysAllowed[, viewUri, appOnly, newAlwaysAllow]}";
      json(400, { error: `'tools' is a list of ${shape}.`, field: "tools" });
      return;
    }
    const listed = connectorTools(connector);
    const offered = [...listed.tools, ...listed.appTools];
    // The policy refuses what the server lists and it will not always allow; an unlisted one is below.
    const refused = tools.find(
      (tool) => tool.alwaysAllowed && offered.find((one) => one.name === tool.name)?.canAlwaysAllow === false,
    );
    if (refused !== undefined) {
      json(403, { error: `You may not always allow ${refused.name}.`, field: "tools" });
      return;
    }
    // A tool that carries its view approves it only as the server lists it now.
    const viewed = tools.filter((tool) => "viewUri" in tool || tool.appOnly === true);
    const stale = viewed.find((tool) => {
      const live = offered.find((one) => one.name === tool.name);
      return live?.schemaHash !== tool.schemaHash || live.viewUri !== tool.viewUri;
    });
    if (stale !== undefined) {
      json(409, { error: `${stale.name} changed on the server since it was reviewed: test again.`, field: "tools" });
      return;
    }
    // A new always allow is recorded as the server lists the tool now.
    const newYes = (tool) =>
      tool.alwaysAllowed && (tool.newAlwaysAllow === true || !connector.alwaysAllowedTools.includes(tool.name));
    const gone = tools.find((tool) => newYes(tool) && !offered.some((one) => one.name === tool.name));
    if (gone !== undefined) {
      json(409, { error: `${gone.name} is no longer listed by the server: test again.`, field: "tools" });
      return;
    }
    // So an ended one holds again when marked, newly chosen, or sent with its view.
    const renewed = new Set(tools.filter((tool) => newYes(tool) || "viewUri" in tool).map((tool) => tool.name));
    connector.endedTools = connector.endedTools?.filter((name) => !renewed.has(name));
    const modelViews = viewed.filter((tool) => tool.appOnly !== true);
    if (modelViews.length > 0) {
      connector.approvedViews = Object.fromEntries(modelViews.map((tool) => [tool.name, tool.viewUri]));
    }
    Object.assign(connector, {
      name: typeof body.name === "string" ? body.name : connector.name,
      approvedTools: tools.map(({ name, schemaHash, appOnly }) => ({ name, schemaHash, appOnly: appOnly === true })),
      allowedTools: tools.filter((tool) => tool.allowed).map((tool) => tool.name),
      alwaysAllowedTools: tools.filter((tool) => tool.alwaysAllowed).map((tool) => tool.name),
    });
    json(200, editorEntry(connector));
  });
}

function emit(res, event) {
  res.write(`data: ${JSON.stringify(event)}\n\n`);
}

async function streamText(res, messageId, chunks) {
  emit(res, { type: "TEXT_MESSAGE_START", messageId, role: "assistant" });
  for (const delta of chunks) {
    emit(res, { type: "TEXT_MESSAGE_CONTENT", messageId, delta });
    await sleep(110);
  }
  emit(res, { type: "TEXT_MESSAGE_END", messageId });
}

const TOOL_CATALOG = [
  {
    name: "search_orders",
    summary: "Search orders",
    summary_template: "Search orders for {query} in {status}",
    // How each argument reads in the card's list: a title, enum labels, a date
    // format and a hidden key, as django-spec-agents projects them.
    arguments: {
      query: { title: "Customer" },
      status: {
        oneOf: [
          { const: "late", title: "Running late" },
          { const: "open", title: "Awaiting reply" },
        ],
      },
      since: { format: "date" },
      trace_id: { "x-hidden": true },
    },
  },
  { name: "tag_record", summary: "Tag a record", summary_template: "Tag {record} with {tags}" },
  {
    // A list spec's entry: its records are titled by their label, the handle is
    // never read out, and the moment is listed first, as django-spec-agents marks them.
    name: "list_invoices",
    summary: "List invoices",
    result: {
      rows: "items",
      fields: {
        id: { role: "handle" },
        number: { role: "label" },
        due_at: { role: "content", kind: "moment" },
      },
    },
  },
  {
    // The gated call the approvals scenario edits: its titles label the form's
    // fields, its choices fill a select, and the hidden key gets no field.
    name: "create_event",
    summary: "Create an event",
    arguments: {
      title: { title: "Event" },
      day: { title: "Day", format: "date" },
      start_hour: { title: "Starts at (hour)" },
      calendar: {
        title: "Calendar",
        oneOf: [
          { const: "team", title: "Team calendar" },
          { const: "personal", title: "My calendar" },
        ],
      },
      remind: { title: "Remind me" },
      request_id: { "x-hidden": true },
    },
  },
  {
    // Two gated calls with hidden arguments: one at the top, and one in each parcel of a list too.
    name: "pay_invoice",
    summary: "Pay an invoice",
    arguments: {
      supplier: { title: "Supplier" },
      amount: { title: "Amount" },
      due: { title: "Due", format: "date" },
      pay_from: { "x-hidden": true },
    },
  },
  {
    name: "send_parcels",
    summary: "Send parcels",
    arguments: {
      carrier: { title: "Carrier" },
      request_id: { "x-hidden": true },
      parcels: {
        title: "Parcels",
        items: { properties: { to: { title: "To" }, insured_for: { "x-hidden": true } } },
      },
    },
  },
  {
    // The gated call of blank and unseen values: a projection, so that Edit offers its fields.
    name: "send_note",
    summary: "Send a note",
    arguments: { subject: { title: "Subject" } },
  },
  {
    // The gated call whose arguments nest: titles, a date, choice labels and a
    // hidden key inside an object and a list, as django-spec-agents projects them.
    name: "register_group",
    summary: "Register a group",
    arguments: {
      address: { title: "Head office", properties: { address_1: { title: "Street" }, trace_id: { "x-hidden": true } } },
      companies: {
        items: {
          properties: {
            role: { oneOf: [{ const: "own", title: "Owner" }, { const: "gua", title: "Guarantor" }] },
            since: { title: "Member since", format: "date" },
            members: { title: "People", items: { properties: { email: { title: "E-mail" } } } },
          },
        },
      },
    },
  },
];

// Blank strings, a family emoji held together by zero-width joiners, Hebrew with a right-to-left
// mark, and a zero-width space nobody sees: what the cards that ask write out.
const UNSEEN_NOTE = {
  subject: " ",
  footer: "\n",
  byline: "\u{1f468}\u200d\u{1f469}\u200d\u{1f467}",
  greeting: "\u05e9\u05dc\u05d5\u05dd\u200f!",
  reference: "INV\u200b-42",
};

function emitToolCall(res, id, name, args, parentMessageId) {
  emit(res, { type: "TOOL_CALL_START", toolCallId: id, toolCallName: name, parentMessageId });
  emit(res, { type: "TOOL_CALL_ARGS", toolCallId: id, delta: JSON.stringify(args) });
  emit(res, { type: "TOOL_CALL_END", toolCallId: id });
}

// A call whose arguments a slow model writes over `ms`, as render_a2ui's are: the
// chat draws its card at the start, and the arguments in it at the end.
async function streamSlowCall(res, id, name, args, ms) {
  const json = JSON.stringify(args);
  const steps = 16;
  const size = Math.ceil(json.length / steps);
  emit(res, { type: "TOOL_CALL_START", toolCallId: id, toolCallName: name });
  for (let at = 0; at < json.length; at += size) {
    await sleep(ms / steps);
    emit(res, { type: "TOOL_CALL_ARGS", toolCallId: id, delta: json.slice(at, at + size) });
  }
  emit(res, { type: "TOOL_CALL_END", toolCallId: id });
}

/** The calls of "one field at a time", one for each round. */
const FIELD_CALLS = [
  ["fill_field", { field: "title", value: "Hello, AG-UI" }],
  ["fill_field", { field: "slug", value: "hello-ag-ui" }],
  ["select_option", { field: "status", value: "published" }],
  ["toggle_checkbox", { field: "featured", value: true }],
];

/** The turns whose run has failed after its third field, which each does once. */
const FAILED_AT_FIELD = new Set();

// A server-side tool's own result, which is how an approved gated call settles:
// nothing runs in the browser, so the card is waiting on this event.
function emitToolResult(res, toolCallId, content) {
  emit(res, { type: "TOOL_CALL_RESULT", toolCallId, messageId: id("m"), content });
}

// A denied gated call's result, as django-ag-ui streams it. The agent answers
// a denial with a tool return carrying the denial's message, and the server
// stamps how the call ended on both carriers: `metadata` for a 1.0 client, the
// top-level key for a 0.x one. Without it the call has no result at all, so the
// next request answers it as not finished and a reload shows that instead of
// the decline the person made.
function emitDeniedResult(res, toolCallId, content) {
  emit(res, {
    type: "TOOL_CALL_RESULT",
    toolCallId,
    messageId: id("m"),
    content,
    outcome: "denied",
    metadata: { outcome: "denied" },
  });
}

// The message the agent's AG-UI adapter denies an answer with: Deny sends
// `cancelled`, and anything else that is not an approval is denied by default.
function denialMessage(answer) {
  if (answer.status === "cancelled") {
    return "Cancelled by user.";
  }
  const reason = answer.payload?.reason;
  return typeof reason === "string" && reason !== "" ? reason : "The tool call was denied.";
}

// Whether an answer approves its call. The adapter denies by default: only a
// `resolved` answer whose payload says `approved: true` runs the tool.
function isApproval(answer) {
  return answer.status === "resolved" && answer.payload?.approved === true;
}

// A reasoning model's streamed chain-of-thought: the web component
// renders it as a collapsible "thinking" region that folds on the first answer.
async function streamReasoning(res, messageId, chunks) {
  emit(res, { type: "REASONING_START", messageId });
  emit(res, { type: "REASONING_MESSAGE_START", messageId, role: "reasoning" });
  let buffer = "";
  for (const delta of chunks) {
    buffer += delta;
    emit(res, { type: "REASONING_MESSAGE_CONTENT", messageId, delta });
    await sleep(90);
  }
  emit(res, { type: "REASONING_MESSAGE_END", messageId });
  emit(res, { type: "REASONING_END", messageId });
}

/** The most recent user turn, which is what the scripted agent dispatches on. */
function lastUserText(messages) {
  const last = [...messages].reverse().find((m) => m.role === "user");
  return typeof last?.content === "string" ? last.content.trim() : "";
}

/** Action run ids refused once, so the Retry that sends the same run id goes through. */
const REFUSED_ACTIONS = new Set();

/** Prompts that end the run in RUN_ERROR, and the code each sends. */
const RUN_ERROR_PROMPTS = [
  [/\btime ?out\b/i, "timed_out"],
  [/\binterrupted\b/i, "interrupted"],
  [/\btoo long\b/i, "identifier_too_long"],
  [/\bcrash\b/i, "error"],
];

/**
 * The scripted agent.
 *
 * Dispatches on the latest user turn so each scenario can exercise its
 * surface on its own, rather than replaying one canned script for everything.
 */
async function handleAgent(res, body, host) {
  const input = JSON.parse(body);
  const { threadId, runId, messages } = input;
  const prompt = lastUserText(messages);
  const mentions = messages.findLast((message) => message.role === "user")?.metadata?.mentions;

  // A server that fails with nothing to say for itself, and one that hangs up unanswered.
  if (/\bserver error\b/i.test(prompt)) {
    res.writeHead(500, { "Content-Type": "text/html" });
    res.end("<!doctype html><title>Server Error (500)</title><h1>Server Error (500)</h1>");
    return;
  }
  if (/\bno answer\b/i.test(prompt)) {
    res.destroy();
    return;
  }

  // A run POST refused as a lapsed session is, with a 403 and no code.
  if (/\bsigned out\b/i.test(prompt)) {
    res.writeHead(403, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ detail: "Authentication credentials were not provided." }));
    return;
  }

  // A run POST the server refuses before streaming, as a 400 with a JSON body.
  if (/\brefuse\b/i.test(prompt)) {
    res.writeHead(400, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ detail: "thread_id is longer than the 255 characters allowed" }));
    return;
  }

  // A release named "refuse" is refused before streaming the first time its run id is seen, as
  // django-ag-ui refuses one; Retry sends the same run id, and that request goes through.
  if (input.forwardedProps?.name === "refuse" && !REFUSED_ACTIONS.has(runId)) {
    REFUSED_ACTIONS.add(runId);
    res.writeHead(409, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ detail: "Refused once; Retry sends the same action again." }));
    return;
  }

  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  });
  emit(res, { type: "RUN_STARTED", threadId, runId });

  // Four seconds of nothing before the first token, so the pending indicator can be looked at.
  // One link on this site and one off it, for the page's ag-ui-link listener.
  if (/\blinks, please\b/i.test(prompt)) {
    await streamText(res, id("msg"), [
      `Your order is [order 42](${DEMO_BASE}/orders/42), `,
      "and the protocol is in [the AG-UI docs](https://docs.ag-ui.com/).",
    ]);
    emit(res, { type: "RUN_FINISHED", threadId, runId });
    res.end();
    return;
  }

  if (/\bslow start\b/i.test(prompt)) {
    await sleep(4000);
    await streamText(res, id("msg"), ["That took a moment. ", "Here is the answer."]);
    emit(res, { type: "RUN_FINISHED", threadId, runId });
    res.end();
    return;
  }

  // An answer whose connection drops partway: half of it, and then the socket is closed.
  if (/\bhang up midway\b/i.test(prompt)) {
    const messageId = id("msg");
    emit(res, { type: "TEXT_MESSAGE_START", messageId, role: "assistant" });
    for (const delta of ["Here is the first half of an answer, ", "and the second ", "is on its way"]) {
      emit(res, { type: "TEXT_MESSAGE_CONTENT", messageId, delta });
      await sleep(300);
    }
    res.destroy();
    return;
  }

  // A run that started and then went quiet: heartbeat comments until the page hangs up, which
  // data-stall-seconds counts as silence.
  if (/\bgo quiet\b/i.test(prompt)) {
    const beat = setInterval(() => res.write(": heartbeat\n\n"), 1000);
    res.on("close", () => clearInterval(beat));
    return;
  }

  // A server tool that takes forty seconds, sending only heartbeats until its result.
  if (/\bhang on a step\b/i.test(prompt)) {
    const parent = id("msg");
    const call = id("call");
    await streamText(res, parent, ["Asking the slow archive. "]);
    emitToolCall(res, call, "lookup_docs", { query: "archive" }, parent);
    const beat = setInterval(() => res.write(": heartbeat\n\n"), 1000);
    const left = await Promise.race([
      sleep(40_000),
      new Promise((resolve) => res.on("close", () => resolve(true))),
    ]);
    clearInterval(beat);
    if (left === true) {
      return;
    }
    emitToolResult(res, call, "3 records");
    await streamText(res, id("msg"), ["The archive ", "answered."]);
    emit(res, { type: "RUN_FINISHED", threadId, runId });
    res.end();
    return;
  }

  // A server tool whose arguments take six seconds to write, and its result a second more.
  if (/\bwrite a call slowly\b/i.test(prompt)) {
    const call = id("call");
    await streamText(res, id("msg"), ["Looking for ", "late orders. "]);
    await streamSlowCall(res, call, "search_orders", { query: "Acme", status: "late", since: "2026-12-01" }, 6000);
    await sleep(1000);
    emitToolResult(res, call, "2 orders");
    await streamText(res, id("msg"), ["Two orders ", "are late."]);
    emit(res, { type: "RUN_FINISHED", threadId, runId });
    res.end();
    return;
  }

  // A sentence before each of two calls, and an answer after them.
  if (/\bstep by step\b/i.test(prompt)) {
    for (const [said, query] of [["First the index. ", "index"], ["Now the page itself. ", "page"]]) {
      const parent = id("msg");
      const call = id("call");
      await streamText(res, parent, [said]);
      emitToolCall(res, call, "lookup_docs", { query }, parent);
      await sleep(2500);
      emitToolResult(res, call, `found the ${query}`);
    }
    await streamText(res, id("msg"), ["That is ", "all of it."]);
    emit(res, { type: "RUN_FINISHED", threadId, runId });
    res.end();
    return;
  }

  // A run the server cancels: RUN_FINISHED with a cancelled outcome, as
  // an agent's adapter sends when the agent cancels its own run or a deadline
  // passes. The chat ends it as a stop, so the call it streamed never settles.
  if (/\bcancel\b/i.test(prompt)) {
    const parent = id("msg");
    await streamText(res, parent, ["Looking that up… "]);
    emitToolCall(res, id("call"), "lookup_docs", { query: "deadline" }, parent);
    await sleep(900);
    emit(res, { type: "RUN_FINISHED", threadId, runId, outcome: { type: "cancelled" } });
    res.end();
    return;
  }

  // Calls approved with no one asked, as django-ag-ui stamps them: who answered
  // rides in the result's metadata under answered_by, and no interrupt is raised.
  if (/\bapproved without asking\b/i.test(prompt)) {
    const parent = id("msg");
    await streamText(res, parent, ["Running these without asking you. "]);
    for (const [name, answeredBy] of [
      ["book_room", "reviewer:openai:gpt-5"],
      ["send_digest", "routine:42"],
      ["archive_thread", "oracle:x"],
    ]) {
      const call = id("call");
      emitToolCall(res, call, name, { when: "tomorrow" }, parent);
      await sleep(400);
      emit(res, {
        type: "TOOL_CALL_RESULT",
        toolCallId: call,
        messageId: id("m"),
        content: "ok",
        metadata: { answered_by: answeredBy },
      });
    }
    await streamText(res, id("msg"), ["Done."]);
    emit(res, { type: "RUN_FINISHED", threadId, runId });
    res.end();
    return;
  }

  // One call a routine approved, with no arguments and a blank result: the note
  // is the only thing behind a lone step's row.
  if (/\bone pre-approved call\b/i.test(prompt)) {
    const parent = id("msg");
    await streamText(res, parent, ["Sending the digest. "]);
    const call = id("call");
    emitToolCall(res, call, "send_digest", {}, parent);
    await sleep(400);
    emit(res, {
      type: "TOOL_CALL_RESULT",
      toolCallId: call,
      messageId: id("m"),
      content: "",
      metadata: { answered_by: "routine:42" },
    });
    await streamText(res, id("msg"), ["Done."]);
    emit(res, { type: "RUN_FINISHED", threadId, runId });
    res.end();
    return;
  }

  // Two activities: one a host renderer answers with an empty fragment (nothing
  // to draw, by design), one nobody registered, which unhandledActivityTypes names.
  if (/\bnothing to draw\b/i.test(prompt)) {
    emit(res, { type: "ACTIVITY_SNAPSHOT", messageId: id("m"), activityType: "host_marker", content: { at: "nothing-to-draw" } });
    emit(res, { type: "ACTIVITY_SNAPSHOT", messageId: id("m"), activityType: "mystery_widget", content: { shape: "unknown" } });
    await streamText(res, id("msg"), ["Two activities arrived before this line, and neither drew anything."]);
    emit(res, { type: "RUN_FINISHED", threadId, runId });
    res.end();
    return;
  }

  // A connector's view as django-ag-ui 0.96.0 stamps it under ConnectorMount(views=True):
  // the connector, and the connectDomains the host allows it. Drawn through the
  // sandbox proxy, read-only; Notion's read answers -32001, so it asks to connect.
  if (/\bstamped connector view\b/i.test(prompt)) {
    const signIn = /\bsign-in\b/i.test(prompt);
    const connector = signIn
      ? { id: "5", name: "Notion", host: "mcp.notion.example", editable: true }
      : { id: "1", name: "GitHub", host: "api.github.example", editable: true };
    const call = id("call");
    emit(res, { type: "TOOL_CALL_START", toolCallId: call, toolCallName: "list_pull_requests", parentMessageId: id("msg"), metadata: { connector: { ...connector, sharedCredential: false } } });
    emit(res, { type: "TOOL_CALL_ARGS", toolCallId: call, delta: JSON.stringify({ state: "open" }) });
    emit(res, { type: "TOOL_CALL_END", toolCallId: call });
    emitToolResult(res, call, "2 open pull requests");
    const content = {
      resourceUri: `ui://${signIn ? "notion" : "github"}/pulls.html`,
      toolInput: { state: "open" },
      result: { content: [{ type: "text", text: "2 open pull requests: #7 and #9" }] },
      serverId: `connector-${connector.id}`,
      serverHash: `connector-${connector.id}`,
      connector,
      connectDomains: ["https://api.github.example"],
    };
    emit(res, { type: "ACTIVITY_SNAPSHOT", messageId: id("m"), activityType: "mcp-apps", content });
    await streamText(res, id("msg"), ["Two pull requests are open."]);
    emit(res, { type: "RUN_FINISHED", threadId, runId });
    res.end();
    return;
  }

  // A connector's tool call, its start stamped as django-ag-ui 0.94.0 stamps it,
  // so its card names GitHub. Asked for its app view, the view it returned
  // (serverId connector-1) is left out, and the sales view after it is framed.
  if (/\bconnector's (tool|app view)\b/i.test(prompt)) {
    const parent = id("msg");
    const call = id("call");
    const connector = { id: "1", name: "GitHub", host: "api.github.example", editable: true, sharedCredential: false };
    emit(res, { type: "TOOL_CALL_START", toolCallId: call, toolCallName: "list_pull_requests", parentMessageId: parent, metadata: { connector } });
    emit(res, { type: "TOOL_CALL_ARGS", toolCallId: call, delta: JSON.stringify({ state: "open" }) });
    emit(res, { type: "TOOL_CALL_END", toolCallId: call });
    await sleep(400);
    emitToolResult(res, call, "2 open pull requests");
    const result = (text) => ({ content: [{ type: "text", text }] });
    if (/\bapp view\b/i.test(prompt)) {
      emit(res, { type: "ACTIVITY_SNAPSHOT", messageId: id("m"), activityType: "mcp-apps", content: { resourceUri: "ui://github/pulls.html", toolInput: { state: "open" }, result: result("2 open pull requests"), serverId: "connector-1", serverHash: "connector-1" } });
      const sales = id("call");
      emitToolCall(res, sales, "show_sales_app", { week: "current" }, parent);
      emitToolResult(res, sales, "12 orders this week");
      emit(res, { type: "ACTIVITY_SNAPSHOT", messageId: id("m"), activityType: "mcp-apps", content: { resourceUri: "ui://sales/week.html", toolInput: { week: "current" }, result: result("12 orders this week"), serverId: "sales", serverHash: "sales" } });
    }
    await streamText(res, id("msg"), ["Two pull requests are open on GitHub."]);
    emit(res, { type: "RUN_FINISHED", threadId, runId });
    res.end();
    return;
  }

  // An MCP App view, in the mcp-apps activity shape. With a server id the
  // ./mcp-apps entry frames it from /mcp-apps/; without one it is the notice.
  if (/\bmcp app\b/i.test(prompt)) {
    const named = !/\bwithout\b/i.test(prompt);
    // "on load": the view calls its tool as soon as it has its input, before anyone clicks.
    const onLoad = /\bon load\b/i.test(prompt);
    // "slowly": the read takes 3 seconds, and the app 3 more. "in silence": it never says it is initialized.
    const name = /\bslowly\b/i.test(prompt) ? "slow" : /\bin silence\b/i.test(prompt) ? "silent" : "week";
    const content = {
      resourceUri: `ui://sales/${name}.html`,
      toolInput: { week: "current", ...(onLoad ? { refresh: "on load" } : {}) },
      result: { content: [{ type: "text", text: "12 orders this week" }] },
      ...(named ? { serverId: "sales", serverHash: "sales" } : {}),
    };
    await streamText(res, id("msg"), [named ? "The sales app's weekly view:" : "A view from a toolset with no id:"]);
    emit(res, { type: "ACTIVITY_SNAPSHOT", messageId: id("m"), activityType: "mcp-apps", content });
    emit(res, { type: "RUN_FINISHED", threadId, runId });
    res.end();
    return;
  }

  // A RUN_ERROR with each code django-ag-ui sends; the bubble words each one.
  const code = RUN_ERROR_PROMPTS.find(([pattern]) => pattern.test(prompt))?.[1];
  if (code !== undefined) {
    await streamText(res, id("msg"), ["Working on it…"]);
    const message =
      code === "identifier_too_long"
        ? "thread_id is 300 characters long; at most 255 are allowed."
        : "The run failed. The failure has been recorded.";
    emit(res, { type: "RUN_ERROR", message, code });
    res.end();
    return;
  }

  // A surface the page redraws in place, and the run its button starts. The
  // second snapshot reuses the message id after a pause long enough to type.
  if (input.forwardedProps?.action === "submit_release") {
    await streamText(res, id("msg"), [`Release "${input.forwardedProps.name}" noted. `, "No user message came with it: the props carried it."]);
    emit(res, { type: "RUN_FINISHED", threadId, runId });
    res.end();
    return;
  }
  // A round for each field, as a page-driving model takes them. What is left is read
  // off the results posted, so Continue after the round limit goes on with the next one.
  if (/\bone field at a time\b/i.test(prompt)) {
    const asked = messages.map(({ role }) => role).lastIndexOf("user");
    const next = FIELD_CALLS[messages.slice(asked).filter(({ role }) => role === "tool").length];
    await sleep(500);
    // "fail once": the run Continue starts fails, and the one after that goes on.
    if (next === FIELD_CALLS[3] && /\bfail once\b/i.test(prompt) && !FAILED_AT_FIELD.has(messages[asked].id)) {
      FAILED_AT_FIELD.add(messages[asked].id);
      emit(res, { type: "RUN_ERROR", message: "The run failed. The failure has been recorded.", code: "error" });
      res.end();
      return;
    }
    if (next === undefined) {
      await streamText(res, id("msg"), ["All four fields are filled: ", "the title, the slug, the status and the featured box."]);
    } else {
      // An answer begun before the limit, which keeps Copy there and loses Retry.
      if (next === FIELD_CALLS[0]) {
        await streamText(res, id("msg"), ["I will fill the form ", "one field at a time."]);
      }
      emitToolCall(res, id("call"), next[0], next[1], id("msg"));
    }
    emit(res, { type: "RUN_FINISHED", threadId, runId });
    res.end();
    return;
  }

  // A page tool that takes eight seconds, to press Stop during.
  if (/\bsync the library\b/i.test(prompt)) {
    if (messages.at(-1)?.role === "tool") {
      await streamText(res, id("msg"), ["The library is synced."]);
    } else {
      emitToolCall(res, id("call"), "sync_library", { shelf: "fiction" }, id("msg"));
    }
    emit(res, { type: "RUN_FINISHED", threadId, runId });
    res.end();
    return;
  }

  // An A2UI surface in the shape django-ag-ui's render_a2ui sends, for the
  // catalog registerA2ui posts; its button's action comes back as props.
  const a2uiAction = input.forwardedProps?.a2uiAction?.userAction;
  if (a2uiAction !== undefined) {
    const { name, context } = a2uiAction;
    // Long enough to see the surface's buttons wait for the run the press started.
    await sleep(2000);
    await streamText(res, id("msg"), [`Action "${name}" arrived with `, `${JSON.stringify(context)}.`]);
    emit(res, { type: "RUN_FINISHED", threadId, runId });
    res.end();
    return;
  }
  // A surface that breaks the protocol: the renderer reports it to the host's
  // onError, draws a notice, and starts no run.
  if (/\ba2ui\b/i.test(prompt) && /\bbroken\b/i.test(prompt)) {
    await streamText(res, id("msg"), ["This surface speaks the wrong protocol version."]);
    emit(res, {
      type: "ACTIVITY_SNAPSHOT",
      messageId: id("a2ui-surface"),
      activityType: "a2ui-surface",
      replace: true,
      content: { a2ui_operations: [{ version: "0.9", createSurface: { surfaceId: id("broken"), catalogId: "x" } }] },
    });
    emit(res, { type: "RUN_FINISHED", threadId, runId });
    res.end();
    return;
  }
  if (/\ba2ui\b/i.test(prompt)) {
    const gauge = /\bgauge\b/i.test(prompt);
    const images = /\bimages\b/i.test(prompt);
    const chart = /\bchart\b/i.test(prompt);
    const formats = /\bformats\b/i.test(prompt);
    const links = /\blinks\b/i.test(prompt);
    const slow = /\bslow\b/i.test(prompt);
    const silent = /\bsilent\b/i.test(prompt);
    const busy = /\bbusy\b/i.test(prompt);
    const asks = /\bask\b/i.test(prompt);
    const label = /\blabel\b/i.test(prompt);
    const undrawn = /\bundrawn\b/i.test(prompt);
    // The round after the question the form was drawn beside.
    if (asks && messages.at(-1)?.role === "tool") {
      await streamText(res, id("msg"), ["That is settled, so the form takes a press again."]);
      emit(res, { type: "RUN_FINISHED", threadId, runId });
      res.end();
      return;
    }
    const said = undrawn
      ? "Here are three things this page cannot draw."
      : label
      ? "Here is a button whose action has no message of its own."
      : links
      ? "Here is an order, as links and as buttons that call openUrl."
      : formats
      ? "Here are a number, an amount, a day and a plural, in the page's language."
      : chart
      ? "Here is what was invoiced per month, on the Chart component."
      : images
      ? "Here are two images, one of this site's and one of another server's."
      : gauge
        ? "Here is the disk, on this page's own gauge."
        : "Here is a small A2UI form.";
    await streamText(res, id("msg"), [said]);
    const messageId = id("a2ui-surface");
    const operations = undrawn
      ? a2uiUndrawn(postedCatalogId(input.context))
      : label
      ? a2uiLabel(postedCatalogId(input.context))
      : links
      ? a2uiLinks(postedCatalogId(input.context))
      : formats
      ? a2uiFormats(postedCatalogId(input.context))
      : chart
      ? chartSurface(id("year"), postedCatalogId(input.context))
      : images
      ? a2uiImages(postedCatalogId(input.context), host)
      : gauge
        ? a2uiGauge(input.context)
        : a2uiSurface(/\bbasic\b/i.test(prompt) ? BASIC_CATALOG_ID : postedCatalogId(input.context));
    if (slow || silent) {
      const call = id("call");
      await sleep(400);
      if (silent) {
        // Past the 30 seconds after which the chat says that it is still going.
        await sleep(35_000);
      }
      await streamSlowCall(res, call, "render_a2ui", { a2ui_operations: operations }, slow ? 8000 : 800);
      await sleep(1000);
      emitToolResult(res, call, "The form is drawn.");
      await sleep(1500);
    }
    drew(messageId, operations, chart ? "months" : gauge || images || formats || links || label || undrawn ? null : "release");
    emit(res, {
      type: "ACTIVITY_SNAPSHOT",
      messageId,
      activityType: "a2ui-surface",
      replace: true,
      content: { a2ui_operations: operations },
    });
    if (slow || silent) {
      await sleep(2000);
    }
    if (busy) {
      const words = "The answer goes on for eight seconds, and until it ends the button takes no press.".split(" ");
      emit(res, { type: "TEXT_MESSAGE_START", messageId: `${messageId}-after`, role: "assistant" });
      for (const word of words) {
        emit(res, { type: "TEXT_MESSAGE_CONTENT", messageId: `${messageId}-after`, delta: `${word} ` });
        await sleep(8000 / words.length);
      }
      emit(res, { type: "TEXT_MESSAGE_END", messageId: `${messageId}-after` });
    }
    if (asks) {
      emitToolCall(res, id("call"), "click_save", {}, id("msg"));
    }
    emit(res, { type: "RUN_FINISHED", threadId, runId });
    res.end();
    return;
  }
  if (/\brelease form\b/i.test(prompt)) {
    const surface = id("m");
    emit(res, { type: "ACTIVITY_SNAPSHOT", messageId: surface, activityType: "release_form", content: { step: "Step 1 of 2: name the release" } });
    await streamText(res, id("msg"), ["Type a name; the form is redrawn in five seconds."]);
    await sleep(5000);
    emit(res, { type: "ACTIVITY_SNAPSHOT", messageId: surface, activityType: "release_form", replace: true, content: { step: "Step 2 of 2: submit it" } });
    emit(res, { type: "RUN_FINISHED", threadId, runId });
    res.end();
    return;
  }

  // Answers to a previous round's approval interrupts. Every answered call gets
  // a result, as it does from django-ag-ui: an approved one its tool's return,
  // a denied one the denial, marked as such.
  const resume = Array.isArray(input.resume) ? input.resume : [];
  // The *last* message, not any message: a thread that has ever run a tool
  // keeps those results in history forever, so `some()` made every later turn
  // look like a tool follow-up and answer "Done" to everything.
  const isFollowUp = messages.at(-1)?.role === "tool";

  // A connector's call that asks first, as django-ag-ui gates every connector call:
  // its run name is GitHub's prefix and the server's tool name, and the interrupt
  // carries the connector, so the card names it and offers Always allow. Listing
  // pull requests may be always allowed, and once it is a later ask runs straight
  // through; merging may not, so ticking the box shows the editor's 403 rule.
  // A shared connector's call (Linear, which an editor added) is stamped
  // editable: false, so its card offers no box, only the line that it asks. A
  // server that says canAlwaysAllow: false for the call's tool gets the same for
  // GitHub's merge, in place of a box whose save is refused.
  // Capability loads, as pydantic-ai streams load_capability: a run that offered
  // guides names them once first (django-ag-ui 0.100.0's ag_ui.guides_offered),
  // and the chat draws a load of one as reading it. An older server sends no event.
  const guideTurn = resume.length === 0
    ? /\bread a guide and use a skill\b/i.test(prompt)
      ? { offered: ["refund-policy"], loads: ["refund-policy", "summarise"] }
      : /\bload the refund guide again\b/i.test(prompt)
        ? { offered: null, loads: ["refund-policy"] }
        : /\buse a skill from an older server\b/i.test(prompt)
          ? { offered: null, loads: ["refund-policy", "summarise"] }
          : null
    : null;
  if (guideTurn !== null) {
    if (guideTurn.offered !== null) {
      emit(res, { type: "CUSTOM", name: "ag_ui.guides_offered", value: { names: guideTurn.offered } });
    }
    const parent = id("msg");
    for (const name of guideTurn.loads) {
      const call = id("call");
      emit(res, { type: "TOOL_CALL_START", toolCallId: call, toolCallName: "load_capability", parentMessageId: parent });
      emit(res, { type: "TOOL_CALL_ARGS", toolCallId: call, delta: JSON.stringify({ id: name }) });
      emit(res, { type: "TOOL_CALL_END", toolCallId: call });
      emit(res, { type: "TOOL_CALL_RESULT", messageId: id("msg"), toolCallId: call, content: `Loaded ${name}.`, role: "tool" });
    }
    await streamText(res, id("msg"), ["Refunds ", "take ", "five ", "working ", "days."]);
    emit(res, { type: "RUN_FINISHED", threadId, runId });
    res.end();
    return;
  }
  // A run that left connectors out for want of the caller's credential, as
  // django-ag-ui 0.99.0 says once after RUN_STARTED: Linear (team) is the
  // caller's to connect, so its row offers Connect, which opens the panel on it;
  // Team drive connects with the team's credential, which only an editor sets.
  if (resume.length === 0 && /\bwork with an unconnected connector\b/i.test(prompt)) {
    emit(res, {
      type: "CUSTOM",
      name: "ag_ui.connectors_need_connect",
      value: {
        connectors: [
          { id: "2", name: "Linear (team)", host: "mcp.linear.app", editable: false, sharedCredential: false },
          { id: "6", name: "Team drive", host: "mcp.drive.example", editable: false, sharedCredential: true },
        ],
      },
    });
    await streamText(res, id("msg"), ["I answered ", "without ", "Linear ", "or ", "the ", "team ", "drive."]);
    emit(res, { type: "RUN_FINISHED", threadId, runId });
    res.end();
    return;
  }
  if (resume.length === 0 && /\bask about a shared connector's\b/i.test(prompt)) {
    const connector = { id: "2", name: "Linear (team)", host: "mcp.linear.app", editable: false, sharedCredential: false };
    const parent = id("msg");
    const call = id("call");
    const args = { title: "Flaky login test" };
    emit(res, { type: "TOOL_CALL_START", toolCallId: call, toolCallName: "linear_team__create_issue", parentMessageId: parent, metadata: { connector } });
    emit(res, { type: "TOOL_CALL_ARGS", toolCallId: call, delta: JSON.stringify(args) });
    emit(res, { type: "TOOL_CALL_END", toolCallId: call });
    const message = `Approve linear_team__create_issue(${JSON.stringify(args)})?`;
    const interrupts = [{ id: `int-${call}`, reason: "tool_approval", toolCallId: call, message, metadata: { kind: "approval", connector } }];
    emit(res, { type: "RUN_FINISHED", threadId, runId, outcome: { type: "interrupt", interrupts } });
    res.end();
    return;
  }
  const alwaysAsks = /\bask about a connector's call that always asks\b/i.test(prompt);
  const ended = /\bcheck with a connector's call\b/i.test(prompt);
  if (resume.length === 0 && (alwaysAsks || ended || /\b(approve|merge with) a connector's\b/i.test(prompt))) {
    const merge = alwaysAsks || /\bmerge\b/i.test(prompt);
    const tool = ended ? "get_check_runs" : merge ? "merge_pull_request" : "list_pull_requests";
    const github = CONNECTORS.find((one) => one.id === "1");
    const connector = { id: "1", name: "GitHub", host: "api.github.example", editable: true, sharedCredential: false };
    if (alwaysAsks) connector.canAlwaysAllow = false;
    const parent = id("msg");
    const call = id("call");
    const args = tool === "list_pull_requests" ? { state: "open" } : { number: 42 };
    emit(res, { type: "TOOL_CALL_START", toolCallId: call, toolCallName: `github__${tool}`, parentMessageId: parent, metadata: { connector } });
    emit(res, { type: "TOOL_CALL_ARGS", toolCallId: call, delta: JSON.stringify(args) });
    emit(res, { type: "TOOL_CALL_END", toolCallId: call });
    if (github !== undefined && alwaysAllows(github, tool)) {
      emitToolResult(res, call, ended ? "12 checks passed" : "2 open pull requests");
      await streamText(res, id("msg"), [`${ended ? "Checked" : "Listed"} without asking: you always allow it.`]);
      emit(res, { type: "RUN_FINISHED", threadId, runId });
    } else {
      const message = `Approve github__${tool}(${JSON.stringify(args)})?`;
      const interrupts = [{ id: `int-${call}`, reason: "tool_approval", toolCallId: call, message, metadata: { kind: "approval", connector } }];
      emit(res, { type: "RUN_FINISHED", threadId, runId, outcome: { type: "interrupt", interrupts } });
    }
    res.end();
    return;
  }

  if (resume.length > 0) {
    const approved = resume.filter(isApproval);
    for (const answer of resume) {
      const toolCallId = answer.interruptId.replace("int-", "");
      if (!isApproval(answer)) {
        emitDeniedResult(res, toolCallId, denialMessage(answer));
        continue;
      }
      // Echo what was actually approved. A server that accepts `editedArgs`
      // has to run the edited call rather than the one it proposed, and
      // reflecting it here is what makes that visible in the demo.
      const edited = answer.payload?.editedArgs;
      emitToolResult(
        res,
        toolCallId,
        JSON.stringify(edited === undefined ? { created: true } : { created: true, as: edited }),
      );
    }
    await streamText(res, id("msg"), [
      `Added ${approved.length} of ${resume.length}`,
      approved.length === resume.length ? " — all of them." : ", and left the rest alone.",
    ]);
  } else if (aboutWidget(input.context) !== undefined) {
    // The chat is about a saved widget: say which, and what of it, as the entry named it.
    // A real agent reads the rest with a tool of its server's, as the person asking.
    const { id: widget, title, include } = JSON.parse(aboutWidget(input.context).value);
    const what = { both: "the widget and its data", widget: "the widget alone", data: "its data alone" };
    await streamText(res, id("msg"), [
      `You are asking about **${title}** (\`${widget}\`): ${what[include]}. `,
      "I was told only that, and none of the data.",
    ]);
  } else if (/\bwhere am i\b/i.test(prompt)) {
    // The place chip's other half: quote the place entry this round carried,
    // so the chip and what the agent was told can be compared side by side.
    // Withholding the place drops the page map too, which the answer says.
    const context = Array.isArray(input.context) ? input.context : [];
    const entry = context.find((item) => item.description === "place");
    const page = context.some((item) => item.description === "page_map");
    const place = entry === undefined ? null : JSON.parse(entry.value);
    const where =
      place === null
        ? "I was not told where you are"
        : `You are on **${place.label}**${place.detail ? ` (${place.detail})` : ""}` +
          (place.href ? `, at \`${place.href}\`` : "") +
          (place.route_id ? `, route \`${place.route_id}\`` : "");
    await streamText(res, id("msg"), [
      `${where}. `,
      page ? "I was given the page map too." : "I was not given the page map.",
    ]);
  } else if (/\bmove the retro\b/i.test(prompt)) {
    // A drop the page refuses: drag_and_drop returns at dispatch, so the script
    // reads the page after it and quotes the alert the host raised (0.28.0).
    const last = messages.at(-1);
    const parent = id("msg");
    if (!isFollowUp) {
      await streamText(res, parent, ["Moving the retro to Tue 10:00."]);
      emitToolCall(res, id("call"), "drag_and_drop", { from: "#pm-retro", to: "#pm-slot-taken" }, parent);
    } else if (String(last.content).includes('"dragged"')) {
      await streamText(res, parent, ["Checking what the page made of it."]);
      emitToolCall(res, id("call"), "read_page", {}, parent);
    } else {
      const alerts = JSON.parse(String(last.content)).alerts ?? [];
      await streamText(res, parent, [
        alerts.length === 0
          ? "The page shows no alert, so the move stood."
          : `The page refused it: "${alerts[0].text}"`,
      ]);
    }
  } else if (/\bwhat is on this page\b/i.test(prompt) && !isFollowUp) {
    // The walker's map as the run carried it: how many of each kind, and the
    // field labels, so a value that leaked would be visible here.
    const context = Array.isArray(input.context) ? input.context : [];
    const entry = context.find((item) => item.description === "page_map");
    const map = entry === undefined ? {} : JSON.parse(entry.value);
    const kinds = Object.entries(map)
      .filter(([kind]) => kind !== "truncated")
      .map(([kind, list]) => `${list.length} ${kind}`);
    const labels = (map.fields ?? []).map((field) => `${field.label ?? field.name} (${field.type})`);
    await streamText(res, id("msg"), [
      entry === undefined ? "I was not given the page map. " : `I see ${kinds.join(", ")}. `,
      labels.length > 0 ? `The fields are ${labels.join(", ")}.` : "",
    ]);
  } else if (/\bpoint at (deep )?save\b/i.test(prompt) && !isFollowUp) {
    // Scroll to a button by the handle the walker gave it, through scroll_to,
    // which resolves it with the element's resolvePageTarget.
    const deep = /\bdeep\b/i.test(prompt);
    const context = Array.isArray(input.context) ? input.context : [];
    const entry = context.find((item) => item.description === "page_map");
    const buttons = entry === undefined ? [] : (JSON.parse(entry.value).buttons ?? []);
    const button = buttons.find((item) => item.name === (deep ? "Deep save" : "Save"));
    const parent = id("msg");
    if (button === undefined) {
      await streamText(res, parent, ["The page map lists no such button."]);
    } else {
      await streamText(res, parent, [`Scrolling to \`${button.handle}\`.`]);
      emitToolCall(res, id("call"), "scroll_to", { target: button.handle }, parent);
    }
  } else if (mentions !== undefined || /@Ana\b/.test(prompt)) {
    // What the message named in its metadata, so that it is seen arriving.
    const named = (mentions ?? []).map(({ kind, id: named }) => `\`${kind} ${named}\``);
    await streamText(res, id("msg"), [
      named.length === 0
        ? "The message carried no `metadata.mentions`."
        : `\`metadata.mentions\` named ${named.join(" and ")}.`,
    ]);
  } else if (/\bshow context\b/i.test(prompt)) {
    // What this round's context carried, by description, so an entry a host
    // added with registerContext can be seen arriving.
    const context = Array.isArray(input.context) ? input.context : [];
    const clip = (text) => (text.length > 48 ? `${text.slice(0, 48)}…` : text);
    const lines = context.map((item) => `- **${clip(item.description)}**: \`${clip(String(item.value))}\``);
    await streamText(res, id("msg"), [
      `This run carried ${context.length} context entries:\n\n`,
      lines.length === 0 ? "(none)" : lines.join("\n"),
    ]);
  } else if (/\breason\b/i.test(prompt)) {
    // Reasoning first, then an answer in markdown: the thinking region folds
    // when the answer starts, and the answer shows what the renderer draws.
    await streamReasoning(res, id("reasoning"), [
      "A short answer would do, ",
      "but a heading, a list and some code ",
      "show more of the renderer.",
    ]);
    await streamText(res, id("msg"), [
      "### Release checklist\n\n",
      "1. Bump the version in `src/version.ts`\n",
      "2. Fill the **CHANGELOG** section\n",
      "3. Open the PR\n\n",
      "> Merging to main publishes it.\n\n",
      "```bash\nmake release-bump VERSION=0.6.0\n```\n",
    ]);
  } else if (/\becho\b/i.test(prompt)) {
    // A plain answer and nothing else, which is the shape most turns have and
    // the one every other branch here dresses up. Sending, the queue behind a
    // run, ArrowUp recall and Retry are about turns rather than tools, and
    // looking at them through the article script put a confirmation card in
    // the way of every run. The pause keeps the run in flight for over a
    // second, long enough to type and queue a second turn behind it.
    //
    // "note" adds an activity of that type ahead of the answer, which no
    // renderer here draws: a page that registers one for it can look at what
    // a host's renderer does while the element replays a conversation.
    await sleep(1200);
    if (/\bnote\b/i.test(prompt)) {
      emit(res, {
        type: "ACTIVITY_SNAPSHOT",
        messageId: id("note"),
        activityType: "note",
        content: { text: prompt },
      });
    }
    await streamText(res, id("msg"), ["You said: ", ...prompt.split(/\s+/).map((w) => `${w} `)]);
  } else if (/\bweekly routine\b/i.test(prompt)) {
    // A question written over several lines, one of them a word too long for the card.
    const call = id("call");
    const args = { prompt: "Summarise the week's open pull requests.", schedule: "0 9 * * 1" };
    emitToolCall(res, call, "create_routine", args, id("msg"));
    const message = [
      "Create this routine?",
      `Prompt: ${args.prompt}`,
      "Schedule: Mondays at 09:00",
      `Report: https://example.com/${"weekly-pull-request-summary-".repeat(4)}latest`,
    ].join("\n");
    const interrupts = [{ id: `int-${call}`, reason: "tool_call", toolCallId: call, message }];
    emit(res, { type: "RUN_FINISHED", threadId, runId, outcome: { type: "interrupt", interrupts } });
    res.end();
    return;
  } else if (/\bodd note\b/i.test(prompt)) {
    // Values a person could not read as sent, and two keys whose labels would read alike.
    const call = id("call");
    const args = { user_id: 41, userId: 42, "": "a key with no name", ...UNSEEN_NOTE };
    emitToolCall(res, call, "send_note", args, id("msg"));
    const interrupts = [{ id: `int-${call}`, reason: "tool_call", toolCallId: call, message: "Send this note?" }];
    emit(res, { type: "RUN_FINISHED", threadId, runId, outcome: { type: "interrupt", interrupts } });
    res.end();
    return;
  } else if (/\bpublish the digest\b/i.test(prompt)) {
    if (isFollowUp) {
      await streamText(res, id("msg"), ["The digest question is answered."]);
    } else {
      emitToolCall(
        res,
        id("call"),
        "publish_digest",
        {
          send_on: "2026-08-14",
          articles_until: "2026-08-13T17:59:59",
          audience: "team",
          filter: { tag: "release", authors: ["Ana", "Rui"] },
          article_ids: [12, 15],
          open_rate_goal: 0.425,
          min_reading_score: 0.004,
          intro_note: "",
          excluded_tags: [],
          overrides: {},
          ...UNSEEN_NOTE,
          request_id: "req-90",
        },
        id("msg"),
      );
    }
  } else if (/\bimport\b/i.test(prompt)) {
    // Three gated calls in one run: the case a single approval never shows. Each
    // interrupt is answered independently, and every prompt is the same sentence
    // because a confirmation is written per *tool*, so the card has to say which
    // call it belongs to some other way.
    const parent = id("msg");
    await streamText(res, parent, ["Three rows — ", "each needs your approval."]);
    // A choice, a yes/no and a hidden key beside the text, day and number, so
    // the approval form's Edit draws every kind of field it has. The first row's note
    // holds a delete character, which the card's list spells out as its escape.
    const rows = [
      { title: "Design sync", day: "2026-08-14", start_hour: 14, calendar: "team", remind: true, request_id: "req-81", note: "pay\u007f100" },
      { title: "Retro", day: "2026-08-15", start_hour: 10, calendar: "team", remind: false, request_id: "req-82" },
      { title: "One-on-one", day: "2026-08-15", start_hour: 16, calendar: "personal", remind: true, request_id: "req-83" },
    ];
    const interrupts = rows.map((row) => {
      const callId = id("call");
      emitToolCall(res, callId, "create_event", row, parent);
      return {
        id: `int-${callId}`,
        reason: "tool_call",
        toolCallId: callId,
        message: `Approve create_event(${JSON.stringify(row)})?`,
        metadata: { "x-confirm": "Add this event to the board?" },
      };
    });
    emit(res, {
      type: "RUN_FINISHED",
      threadId,
      runId,
      outcome: { type: "interrupt", interrupts },
    });
    res.end();
    return;
  } else if (/\bdelegate\b/i.test(prompt) || /\bsub-?agent\b/i.test(prompt)) {
    // Two delegations, narrated. The point of the scenario is the wait: each
    // sleep below is time a `delegate_task` card used to spend at "running…"
    // with nothing on screen, which is the stall the nested row exists to end.
    //
    // The shape follows the fixture the tests replay, which means **two
    // carriers**: the delegation's own lifetime rides the protocol's
    // SUBAGENT_STARTED / _FINISHED / _ERROR, and each tool call the child makes
    // rides a CUSTOM `ag_ui.subagent` event keyed on the parent's call id.
    //
    // The lifecycle is where the protocol's own client is strict, so this
    // scenario has to be too, or it streams something a browser rejects rather
    // than something a server writes: exactly one open and one close per
    // delegation, no reused subagentRunId, and no RUN_FINISHED while either is
    // still open. The failure carries no exception text on the lifecycle event
    // -- only on the tool result underneath it.
    //
    // `subagentRunId` is derived from the delegation's call id the way the
    // server derives it, rather than minted here, so the id on screen is
    // traceable to the card it belongs to.
    const parent = id("msg");
    await streamText(res, parent, ["Handing this to two sub-agents."]);

    const progress = (value) => emit(res, { type: "CUSTOM", name: "ag_ui.subagent", value });
    const opened = (call, name) =>
      emit(res, {
        type: "SUBAGENT_STARTED",
        subagentRunId: `subagent-${call}`,
        name,
        parentToolCallId: call,
      });
    // Optional fields are omitted rather than sent as null: the protocol's own
    // client refuses an explicit null on every one of them.
    const closed = (call) =>
      emit(res, { type: "SUBAGENT_FINISHED", subagentRunId: `subagent-${call}` });
    const errored = (call, message) =>
      emit(res, { type: "SUBAGENT_ERROR", subagentRunId: `subagent-${call}`, message });

    const first = id("call");
    emitToolCall(res, first, "delegate_task", {
      agent_name: "researcher",
      task: "Find settlement passages.",
    });
    opened(first, "researcher");
    for (const [step, outcome] of [
      ["sub-1", true],
      ["sub-2", false],
      ["sub-3", true],
    ]) {
      await sleep(700);
      progress({
        delegationId: first,
        agent: "researcher",
        phase: "tool_call",
        status: "researcher: calling lookup_docs",
        tool: { toolCallId: step, name: "lookup_docs", ok: null },
      });
      await sleep(900);
      progress({
        delegationId: first,
        agent: "researcher",
        phase: "tool_result",
        status: `researcher: lookup_docs ${outcome ? "returned" : "failed"}`,
        tool: { toolCallId: step, name: "lookup_docs", ok: outcome },
      });
    }
    await sleep(600);
    closed(first);
    emitToolResult(res, first, "Three passages mention settlement.");

    const second = id("call");
    emitToolCall(res, second, "delegate_task", {
      agent_name: "auditor",
      task: "Check them against the ledger.",
    });
    opened(second, "auditor");
    await sleep(900);
    errored(second, "auditor failed");
    emitToolResult(
      res,
      second,
      "Sub-agent 'auditor' failed: the auditor model went away",
    );

    await streamText(res, id("msg"), [
      "The handbook mentions settlement three times; ",
      "the ledger check did not run.",
    ]);
  } else if (/\bmanage a task\b/i.test(prompt)) {
    // Task control, worded as django-ag-ui 0.90.0 words it. Three background
    // tasks: one steered and asked a question, one retried then force-cancelled
    // (a SUBAGENT_ERROR with code cancelled), and one still open when the run
    // ends (code unfinished, sent before RUN_FINISHED, as the server does).
    await streamText(res, id("msg"), ["Running three tasks in the background."]);
    const step = (call, agent, phase, status, task, tool = null) =>
      emit(res, {
        type: "CUSTOM",
        name: "ag_ui.subagent",
        value: { delegationId: call, agent, phase, status, tool, task },
      });
    const task = async (agent, work) => {
      const call = id("call");
      const taskId = id("task");
      emitToolCall(res, call, "delegate_task", { agent_name: agent, task: work, background: true });
      emit(res, {
        type: "SUBAGENT_STARTED",
        subagentRunId: `subagent-${call}`,
        name: agent,
        parentToolCallId: call,
      });
      step(call, agent, "backgrounded", `${agent}: moved to the background`, {
        taskId,
        reason: "requested",
      });
      emitToolResult(res, call, `Task ${taskId} is running in the background.`);
      await sleep(500);
      step(call, agent, "tool_call", `${agent}: calling read_handbook`, null, {
        toolCallId: `${call}-sub-1`,
        name: "read_handbook",
        ok: null,
      });
      return { call, taskId };
    };
    const researcher = await task("researcher", "Find the settlement passages.");
    const auditor = await task("auditor", "Check them against the ledger.");
    const archivist = await task("archivist", "Index every passage.");
    await sleep(900);
    step(researcher.call, "researcher", "steered", "researcher: steered", {
      taskId: researcher.taskId,
    });
    step(auditor.call, "auditor", "retried", "auditor: retrying, attempt 2", {
      taskId: auditor.taskId,
      attempt: 2,
    });
    await sleep(900);
    step(researcher.call, "researcher", "question", "researcher: asked a question", {
      taskId: researcher.taskId,
      questionId: "q-1",
    });
    step(auditor.call, "auditor", "cancel_requested", "auditor: cancellation requested", {
      taskId: auditor.taskId,
      forced: true,
    });
    await sleep(1800);
    emit(res, {
      type: "SUBAGENT_ERROR",
      subagentRunId: `subagent-${auditor.call}`,
      message: "auditor was cancelled",
      code: "cancelled",
    });
    step(researcher.call, "researcher", "answered", "researcher: question answered", {
      taskId: researcher.taskId,
      questionId: "q-1",
    });
    await sleep(900);
    step(researcher.call, "researcher", "tool_result", "researcher: read_handbook returned", null, {
      toolCallId: `${researcher.call}-sub-1`,
      name: "read_handbook",
      ok: true,
    });
    emit(res, { type: "SUBAGENT_FINISHED", subagentRunId: `subagent-${researcher.call}` });
    await streamText(res, id("msg"), ["The researcher is done; the archivist is still indexing."]);
    emit(res, {
      type: "SUBAGENT_ERROR",
      subagentRunId: `subagent-${archivist.call}`,
      message: "the sub-agent was still running when the run ended",
      code: "unfinished",
    });
  } else if (/\bchart\b/i.test(prompt) && !isFollowUp) {
    // Both routes and every kind, driven from one prompt so they can be
    // compared on the page rather than in the abstract.
    const parent = id("msg");
    const labels = ["Mon", "Tue", "Wed", "Thu", "Fri"];
    const series = [
      { label: "new", points: [12, 19, 9, 24, 17] },
      { label: "returning", points: [5, 7, 11, 6, 14] },
    ];

    await streamText(res, parent, ["The agent asks the page to draw it:"]);
    const callId = id("call");
    emitToolCall(res, callId, "render_chart", { kind: "bar", title: "Weekly signups", labels, series }, parent);
    await sleep(500);
    emitToolResult(res, callId, "chart rendered");

    await streamText(res, id("msg"), ["And the server pushes one, then revises it live:"]);
    // A stable message id, so the second and third sends *replace* the chart
    // rather than stacking three copies -- the capability the tool route has no
    // way to express, since a tool call returns once.
    const live = id("m");
    emit(res, {
      type: "ACTIVITY_SNAPSHOT",
      messageId: live,
      activityType: "chart",
      content: { kind: "line", title: "Signups (live)", labels, series },
    });
    for (const kind of ["scatter", "stacked"]) {
      await sleep(900);
      emit(res, {
        type: "ACTIVITY_SNAPSHOT",
        messageId: live,
        activityType: "chart",
        replace: true,
        content: { kind, title: `Signups (live, ${kind})`, labels, series },
      });
    }
    await sleep(700);
    emit(res, {
      type: "ACTIVITY_SNAPSHOT",
      messageId: id("m"),
      activityType: "chart",
      content: { kind: "pie", title: "Share by day", labels, series: [series[0]] },
    });
    await streamText(res, id("msg"), [
      "The line, scatter and stacked views are one chart redrawn in place. ",
      "I can only discuss the first — the pushed ones never reached me.",
    ]);
  } else if (isFollowUp && /\bfail|error|break\b/i.test(prompt)) {
    await streamText(res, id("msg"), ["It failed, so I stopped there."]);
  } else if (isFollowUp) {
    await streamText(res, id("msg"), ["Done — ", "the article ", "is filled in ", "and saved. ✅"]);
    // Follow-up chips, pushed after the work rather than configured up front --
    // which is the whole difference from the static skill chips above the
    // composer. Clicking one sends it as the user's next message.
    emit(res, {
      type: "ACTIVITY_SNAPSHOT",
      messageId: id("suggestions"),
      activityType: "suggestions",
      replace: true,
      content: {
        prompts: [
          "Publish it now",
          "Change the slug",
          "Show me what changed",
        ],
      },
    });
  } else if (prompt === "/create-skill") {
    // The agent drafting a skill: it saves one and says so with the CUSTOM event
    // django-ag-ui sends, which makes the element refetch its catalog.
    if (!EDITOR_SKILLS.some((skill) => skill.name === "standup-notes")) {
      editorSkill(
        {
          name: "standup-notes",
          description: "Turn yesterday's tickets into three standup lines.",
          body: "List what closed yesterday, what is open today, and anything blocked.",
          userInvocable: true,
          modelInvocable: true,
        },
        "shared",
      );
    }
    await streamText(res, id("msg"), [
      "Saved a skill, **/standup-notes**. ",
      "Type / to find it, or open Manage skills to change it.",
    ]);
    emit(res, { type: "CUSTOM", name: "ag_ui.skills_changed", value: { name: "standup-notes" } });
  } else if (prompt.startsWith("/")) {
    // A server-resolved skill: the client sent only the token, so this is the
    // first point at which the prompt behind it exists at all. Answering here
    // is what demonstrates that the wording never left the server.
    await streamText(res, id("msg"), [
      `Resolved **${prompt}** server-side. `,
      "The browser only ever sent the token — ",
      "the prompt behind it lives here.",
    ]);
  } else if (/\bcite\b/i.test(prompt)) {
    // An answer citing its sources, as django-ag-ui 0.90.0 sends them on
    // TEXT_MESSAGE_END: offsets in UTF-16 units into this message's own text.
    const messageId = id("msg");
    const text = "The sky is blue [1], and grass is green.";
    emit(res, { type: "TEXT_MESSAGE_START", messageId, role: "assistant" });
    emit(res, { type: "TEXT_MESSAGE_CONTENT", messageId, delta: text });
    const sky = { kind: "web", url: "https://example.com/sky", title: "Why the sky is blue", excerpts: ["Shorter wavelengths scatter more."] };
    const notes = { kind: "document", document_id: "field-notes", title: "Field notes", excerpts: [] };
    const citations = [
      { sources: [sky], anchor: { kind: "content", start: 4, end: 15 } },
      { sources: [notes], anchor: { kind: "marker", start: 16, end: 19 } },
      { sources: [sky, notes], anchor: null },
    ];
    emit(res, { type: "TEXT_MESSAGE_END", messageId, metadata: { citations } });
  } else if (/\bfallback model\b/i.test(prompt)) {
    // The first model failed and a fallback answered: django-ag-ui 0.91.0 names it on
    // TEXT_MESSAGE_END, with model_fallback set only when it was not the first model.
    const messageId = id("msg");
    emit(res, { type: "TEXT_MESSAGE_START", messageId, role: "assistant" });
    emit(res, { type: "TEXT_MESSAGE_CONTENT", messageId, delta: "The primary model was down, so the spare answered." });
    emit(res, { type: "TEXT_MESSAGE_END", messageId, metadata: { model_id: "anthropic:claude-sonnet-4-5", model_fallback: true } });
  } else if (/\bbuilt-in activit/i.test(prompt)) {
    // The bookkeeping activity types the element draws without a renderer, in
    // the shapes they arrive in on the wire. Four are records for the model and draw nothing; the
    // enqueued message is a user bubble inside this answer, captioned; the MCP
    // App is a notice naming its view. None of them lands in
    // unhandledActivityTypes, which the page logs after the run.
    const parent = id("msg");
    const callId = id("call");
    emitToolCall(res, callId, "show_sales_app", { week: "current" }, parent);
    emit(res, { type: "ACTIVITY_SNAPSHOT", messageId: id("m"), activityType: "pydantic_ai_capability_load_delta", content: { loaded: ["sales_reports"], tool_call_id: null } });
    emit(res, { type: "ACTIVITY_SNAPSHOT", messageId: id("m"), activityType: "pydantic_ai_tool_availability_delta", content: { added: ["compare_weeks"], tool_call_id: null } });
    emit(res, { type: "ACTIVITY_SNAPSHOT", messageId: id("m"), activityType: "pydantic_ai_model_settings_delta", content: { settings: { thinking: "high" }, top_level: false } });
    await sleep(500);
    emitToolResult(res, callId, "12 orders this week");
    emit(res, {
      type: "ACTIVITY_SNAPSHOT",
      messageId: id("m"),
      activityType: "mcp-apps",
      content: { resourceUri: "ui://sales/week.html", toolInput: { week: "current" }, result: { content: [{ type: "text", text: "12 orders this week" }] }, serverId: "sales", serverHash: "sales" },
    });
    await sleep(500);
    emit(res, {
      type: "ACTIVITY_SNAPSHOT",
      messageId: id("m"),
      activityType: "pydantic_ai_enqueued_messages",
      content: { messages: [{ id: id("u"), role: "user", content: "Compare with <b>last</b> week, and keep it short" }] },
    });
    emit(res, { type: "ACTIVITY_SNAPSHOT", messageId: id("m"), activityType: "pydantic_ai_compaction", content: { content: "Earlier turns, summarised." } });
    await streamText(res, id("msg"), ["Twelve orders this week, ", "the same as last week."]);
  } else if (/\bhand on a picture\b/i.test(prompt)) {
    emit(res, {
      type: "ACTIVITY_SNAPSHOT",
      messageId: id("m"),
      activityType: "pydantic_ai_enqueued_messages",
      content: {
        messages: [
          { id: id("m"), role: "activity", ...MODEL_PICTURE },
          { id: id("m"), role: "activity", ...MODEL_FILES[0] },
          { id: id("u"), role: "user", content: "Use that picture in the summary" },
        ],
      },
    });
    await streamText(res, id("msg"), ["The summary now opens ", "with the lake."]);
  } else if (/\bhand on an answer\b/i.test(prompt)) {
    const answer = [
      "**Orders are up 4%** on last week. See [the report](https://example.com/orders).",
      "| Region | Orders |\n| --- | --- |\n| North | 12 |\n| South | 9 |",
      "```sql\nselect region, count(*) from orders group by region\n```",
      `![A chart](${MODEL_PICTURE.content.url})`,
      `<img src="data:image/png,broken" onerror="alert('ran')"><script>alert("ran")</script>`,
    ].join("\n\n");
    emit(res, {
      type: "ACTIVITY_SNAPSHOT",
      messageId: id("m"),
      activityType: "pydantic_ai_enqueued_messages",
      content: {
        messages: [
          { id: id("m"), role: "assistant", content: answer },
          { id: id("m"), role: "activity", ...MODEL_PICTURE },
          { id: id("u"), role: "user", content: "Use <b>that</b> in the summary" },
        ],
      },
    });
    await streamText(res, id("msg"), ["The summary now opens ", "with the 4% rise."]);
  } else if (/\bmodel's picture\b/i.test(prompt)) {
    await streamText(res, id("msg"), ["Here is the lake at ", "sunset."]);
    emit(res, { type: "ACTIVITY_SNAPSHOT", messageId: id("m"), ...MODEL_PICTURE });
  } else if (/\bmodel's files\b/i.test(prompt)) {
    await streamText(res, id("msg"), ["Here is everything ", "I made."]);
    for (const made of MODEL_FILES) {
      emit(res, { type: "ACTIVITY_SNAPSHOT", messageId: id("m"), ...made });
    }
  } else if (/\bask\b/i.test(prompt)) {
    // Drives the built-in ask_user frontend tool, so the question card is
    // reachable without a real agent.
    const parent = id("msg");
    await streamText(res, parent, ["Before I continue —"]);
    emitToolCall(
      res,
      id("call"),
      "ask_user",
      {
        question: "Which status should the article go out with?",
        options: ["draft", "published"],
        allowCustom: true,
      },
      parent,
    );
  } else if (/\bfail|error|break\b/i.test(prompt)) {
    // A tool that throws, so the card's error region is reachable.
    const parent = id("msg");
    await streamText(res, parent, ["Trying the flaky one…"]);
    emitToolCall(res, id("call"), "break_something", {}, parent);
  } else if (/\bsearch orders\b/i.test(prompt)) {
    // Labels filled from the call's arguments: the /tools/ catalog gives these
    // tools a summary_template. The first fills; the second lacks an argument
    // and the third's is a list, so both show the static summary instead. The
    // catalog's arguments projection labels the first card's arguments list.
    const parent = id("msg");
    await streamText(res, parent, ["Looking those up…"]);
    const calls = [
      ["search_orders", { query: "acme", status: "late", since: "2026-11-01", trace_id: "req-81f2" }],
      ["search_orders", { query: "globex" }],
      ["tag_record", { record: "order-17", tags: ["urgent", "vip"] }],
    ];
    for (const [name, args] of calls) {
      const call = id("call");
      emitToolCall(res, call, name, args, parent);
      await sleep(400);
      emitToolResult(res, call, JSON.stringify({ ok: true }));
    }
    await streamText(res, id("msg"), ["Done."]);
  } else if (/\b(register|fetch) the acme group\b/i.test(prompt)) {
    // Nested arguments, which the card opens, and the same record as a result,
    // which it opens only under data-tool-result-nested="expand".
    const group = {
      name: "Acme",
      address: { address_1: "1 Main Street, second courtyard", city: "Lyon", state: "ARA", zip_code: "69001", trace_id: "t-81f2" },
      loan: {},
      tags: ["new customer", "call back"],
      companies: [
        {
          role: "own",
          name: "Acme Holding",
          since: "2024-03-01",
          members: [
            { email: "ana@acme.example", first_name: "Ana", last_name: "Roy", phones: { work: "+33 4 00 00 00 00" } },
            { email: "bo@acme.example", first_name: "Bo", last_name: "Lind" },
          ],
        },
        { role: "gua", name: "Acme Finance", since: "2025-11-15", members: [] },
      ],
    };
    const parent = id("msg");
    const call = id("call");
    if (/\bregister\b/i.test(prompt)) {
      // The call alone holds these: with loan above, the small and empty values an approver must tell apart.
      const asked = { ...group, late_fee_rate: 0.004, notes: "", guarantees: [] };
      emitToolCall(res, call, "register_group", asked, parent);
      const interrupts = [{ id: `int-${call}`, reason: "tool_call", toolCallId: call, message: "Register this group?" }];
      emit(res, { type: "RUN_FINISHED", threadId, runId, outcome: { type: "interrupt", interrupts } });
      res.end();
      return;
    }
    emitToolCall(res, call, "fetch_group", { name: "Acme" }, parent);
    await sleep(400);
    emitToolResult(res, call, JSON.stringify(group));
    await streamText(res, id("msg"), ["That is what we hold on Acme."]);
  } else if (/\barchive the customer\b/i.test(prompt)) {
    // This page's own tool, whose schema hides what the card must still say is there.
    if (isFollowUp) {
      await streamText(res, id("msg"), ["The question about the customer is answered."]);
    } else {
      const asked = { customer: "Acme", reason: "No orders since 2024", erase_orders: true };
      emitToolCall(res, id("call"), "archive_customer", asked, id("msg"));
    }
  } else if (/\b(pay the invoice|send the parcels|file the endless folder)\b/i.test(prompt)) {
    // One hidden argument; one at the top and one in each of two parcels, the third of which
    // has none; and a call too deep to edit.
    const parcels = [
      { to: "Lyon", weight: 2.5, insured_for: 400 },
      { to: "Porto", weight: 1, insured_for: 0 },
      { to: "Graz", weight: 12 },
    ];
    const endless = Array.from({ length: 520 }).reduce((inside) => ({ folder: inside }), { delete_all: true });
    const [name, asked, message] = /\bpay\b/i.test(prompt)
      ? [
          "pay_invoice",
          { supplier: "Northwind", amount: 1249.5, due: "2027-02-01", pay_from: "reserve account" },
          "Pay this invoice?",
        ]
      : /\bparcels\b/i.test(prompt)
        ? ["send_parcels", { carrier: "DHL", request_id: "req-17", parcels }, "Send these parcels?"]
        : ["file_folder", endless, "File this folder?"];
    const call = id("call");
    emitToolCall(res, call, name, asked, id("msg"));
    const interrupts = [{ id: `int-${call}`, reason: "tool_call", toolCallId: call, message }];
    emit(res, { type: "RUN_FINISHED", threadId, runId, outcome: { type: "interrupt", interrupts } });
    res.end();
    return;
  } else if (/\b(reprice the stores|apply the new prices|file the deep folder)\b/i.test(prompt)) {
    // Six levels of fields and four lists inside one another, asked as an approval or as this page's own
    // confirmation; and one far past the twenty levels a card opens, whose rest is written as JSON.
    const price = (amount, from) => ({ amount, currency: "EUR", valid: { from, until: null } });
    const deep = {
      change: {
        reason: "Spring prices",
        regions: [
          {
            name: "Auvergne",
            stores: [
              {
                city: "Lyon",
                shelves: [
                  { code: "A-1", price: price(12.495, "2027-03-01") },
                  { code: "A-2", price: price(0.004, "2027-03-15") },
                ],
              },
            ],
          },
        ],
      },
      closed_hours: [[[["08:00", "09:30"], ["12:00", "13:00"]], [["18:00", "19:00"]]]],
    };
    const call = id("call");
    if (/\bapply\b/i.test(prompt)) {
      if (isFollowUp) {
        await streamText(res, id("msg"), ["The question about the prices is answered."]);
      } else {
        emitToolCall(res, call, "apply_prices", deep, id("msg"));
      }
    } else {
      const folder = Array.from({ length: 24 }).reduce((inside) => ({ folder: inside }), { delete_all: true });
      const reprices = /\breprice\b/i.test(prompt);
      const [name, asked, message] = reprices
        ? ["reprice_stores", deep, "Change these prices?"]
        : ["file_folder", folder, "File this folder?"];
      emitToolCall(res, call, name, asked, id("msg"));
      const interrupts = [{ id: `int-${call}`, reason: "tool_call", toolCallId: call, message }];
      emit(res, { type: "RUN_FINISHED", threadId, runId, outcome: { type: "interrupt", interrupts } });
      res.end();
      return;
    }
  } else if (/\bmerge the two users\b/i.test(prompt)) {
    // Keys whose labels would read alike, and an empty one, at the top and one level down.
    const parent = id("msg");
    const call = id("call");
    const asked = { user_id: 41, userId: 42, "": "no name", reason: "One person, two accounts" };
    emitToolCall(res, call, "merge_users", { ...asked, owner: { user_id: 7, userId: 8 } }, parent);
    const interrupts = [{ id: `int-${call}`, reason: "tool_call", toolCallId: call, message: "Merge these users?" }];
    emit(res, { type: "RUN_FINISHED", threadId, runId, outcome: { type: "interrupt", interrupts } });
    res.end();
    return;
  } else if (/\blist invoices\b/i.test(prompt)) {
    // A list result the catalog's result roles draw as titled rows; View raw keeps the JSON.
    const parent = id("msg");
    await streamText(res, parent, ["Fetching the open invoices…"]);
    const call = id("call");
    emitToolCall(res, call, "list_invoices", {}, parent);
    await sleep(400);
    emitToolResult(
      res,
      call,
      JSON.stringify({
        items: [
          { id: 4101, number: "INV-1042", due_at: "15 Dec 2026 09:00", customer: "Acme", total: "1,250.00 EUR" },
          { id: 4102, number: "INV-1043", due_at: "20 Dec 2026 09:00", customer: "Globex", total: "480.00 EUR" },
          { id: 4103, number: "INV-1044", due_at: "05 Jan 2027 09:00", customer: "Initech", total: "92.10 EUR" },
        ],
        page: 1,
        totalPages: 1,
        hasNext: false,
      }),
    );
    await streamText(res, id("msg"), ["Three are open."]);
  } else if (/\bthink silently\b/i.test(prompt)) {
    // Reasoning that carries no text, the way a provider sends redacted
    // thinking or reasoning with its summaries off: a start and an end and
    // nothing between. The block settles to a plain timed label, not a toggle
    // over an empty box. Long enough to be timed rather than read as a blink.
    const reasoning = id("reasoning");
    emit(res, { type: "REASONING_START", messageId: reasoning });
    await sleep(2300);
    emit(res, { type: "REASONING_END", messageId: reasoning });
    await streamText(res, id("msg"), ["Thought it over ", "without a word."]);
  } else if (/\blook up an invoice\b/i.test(prompt)) {
    // Records drawn as a readable list: the arguments and an object result list
    // their keys, nested values collapse to a count, and each region has View
    // raw. A fraction is rounded in the page's language; an integer reads as sent.
    // The second call returns an array, which keeps the pretty-print.
    const parent = id("msg");
    const lookup = id("call");
    const tags = id("call");
    emitToolCall(res, lookup, "find_invoice", { invoice_id: "INV-2041", include_lines: true, note: null }, parent);
    emitToolCall(res, tags, "list_invoice_tags", { invoice_id: "INV-2041" }, parent);
    await sleep(500);
    emitToolResult(
      res,
      lookup,
      JSON.stringify({
        invoice_id: "INV-2041",
        customer: "Acme Ltd",
        total: "1,240.00 EUR",
        paid: false,
        vat_rate: 0.2125,
        days_overdue: 3,
        due_date: "2026-12-31",
        lines: [{ sku: "A-1" }, { sku: "B-2" }, { sku: "C-3" }],
        billing: { city: "Rotterdam", country: "NL" },
        notes: "",
      }),
    );
    emitToolResult(res, tags, JSON.stringify(["urgent", "q4"]));
    await streamText(res, id("msg"), ["INV-2041 is open, due on 31 December."]);
  } else if (/\bping\b/i.test(prompt)) {
    // One server-side call with no arguments that returns nothing: the card or
    // the step row is a plain status line, with nothing to open.
    const parent = id("msg");
    const call = id("call");
    emitToolCall(res, call, "ping", {}, parent);
    await sleep(600);
    emitToolResult(res, call, "");
    await streamText(res, id("msg"), ["Pinged."]);
  } else if (!/\b(article|form|fill|save|summari[sz]e)/i.test(prompt)) {
    // Anything else gets the list of what this scripted agent answers, rather
    // than the article run, whose tools drive a form only one scenario shows.
    await streamText(res, id("msg"), [
      "I am the demo's scripted agent, so I answer a few phrases. ",
      "Each scenario's **Try** buttons send them; the full list is on the demo's start page.",
    ]);
  } else {
    await streamReasoning(res, id("reasoning"), [
      "The user wants the article filled. ",
      "I'll set the title and slug, ",
      "publish it, mark it featured, ",
      "then save.",
    ]);
    const parent = id("msg");
    await streamText(res, parent, ["On it — ", "filling in ", "the article form ", "now."]);
    emitToolCall(res, id("call"), "fill_field", { field: "title", value: "Hello, AG-UI" }, parent);
    emitToolCall(res, id("call"), "fill_field", { field: "slug", value: "hello-ag-ui" }, parent);
    emitToolCall(res, id("call"), "select_option", { field: "status", value: "published" }, parent);
    emitToolCall(res, id("call"), "toggle_checkbox", { field: "featured", value: true }, parent);
    emitToolCall(res, id("call"), "click_save", {}, parent);
  }

  // Usage as django-ag-ui's include_usage sends it; drawn under show-usage.
  emit(res, {
    type: "RUN_FINISHED",
    threadId,
    runId,
    usage: [{ provider: "demo", model: "mock", inputTokens: 1234, outputTokens: 567 }],
  });
  res.end();
}

const BASIC_CATALOG_ID = "https://raw.githubusercontent.com/Artui/agents-web-components/main/a2ui/v1/catalog.json";

/** The entry naming the saved widget this chat is about, which the chip in the composer sends. */
function aboutWidget(context) {
  return (context ?? []).find((entry) => entry.description === "widget");
}

/** The id of the catalog the page posted, which a server creates its surfaces under. */
function postedCatalogId(context) {
  const posted = (context ?? []).find((entry) => entry.description.startsWith("A2UI Component Schema"));
  return posted === undefined ? "unknown" : JSON.parse(posted.value).catalogId;
}

/** A surface of the page's own Gauge, sharing its value with a basic TextField. */
function a2uiGauge(context) {
  const surfaceId = id("disk");
  const components = [
    { id: "root", component: "Card", child: "body" },
    { id: "body", component: "Column", children: ["title", "gauge", "used"] },
    { id: "title", component: "Text", text: "Storage", variant: "body" },
    {
      id: "gauge",
      component: "Gauge",
      label: "Disk",
      value: { "@path": "/disk/used" },
      max: 500,
      action: {
        event: { name: "inspect_disk", userMessage: "Inspect the disk", context: { used: { "@path": "/disk/used" } } },
      },
    },
    { id: "used", component: "TextField", label: "Used", value: { "@path": "/disk/used" } },
  ];
  return [
    { version: "1.0", createSurface: { surfaceId, catalogId: postedCatalogId(context) } },
    { version: "1.0", updateComponents: { surfaceId, components } },
    { version: "1.0", updateDataModel: { surfaceId, path: "/", value: { disk: { used: "320" } } } },
  ];
}

/** A surface of values the catalog's functions write, each in the page's language. */
function a2uiFormats(catalogId) {
  const surfaceId = id("formats");
  const call = (name, args) => ({ "@call": name, args });
  const lines = [
    ["number", call("formatNumber", { value: 1234.5 })],
    ["amount", call("formatCurrency", { value: 1234.5, currency: "EUR" })],
    ["day", call("formatDate", { value: "2026-12-01", format: "EEEE, d MMMM y" })],
    ["plural", call("pluralize", { value: 0, one: "0: the form for one", other: "0: the form for many" })],
  ];
  const components = [
    { id: "root", component: "Card", child: "body" },
    { id: "body", component: "Column", children: lines.map(([line]) => line) },
    ...lines.map(([line, text]) => ({ id: line, component: "Text", text })),
  ];
  return [{ version: "1.0", createSurface: { surfaceId, catalogId, components } }];
}

/** A surface that opens a page of this site's and one of another's, each by a link and by `openUrl`. */
function a2uiLinks(catalogId) {
  const surfaceId = id("links");
  const [own, other] = [`${DEMO_BASE}/orders/42`, "https://docs.ag-ui.com/"];
  const button = (name, label, url) => [
    { id: name, component: "Button", child: `${name}-label`, action: { functionCall: { "@call": "openUrl", args: { url } } } },
    { id: `${name}-label`, component: "Text", text: label },
  ];
  const components = [
    { id: "root", component: "Card", child: "body" },
    { id: "body", component: "Column", children: ["text", "buttons"] },
    { id: "text", component: "Text", text: `See [order 42](${own}), and [the AG-UI docs](${other}).` },
    { id: "buttons", component: "Row", children: ["own", "other"] },
    ...button("own", "Open the order", own),
    ...button("other", "Open the docs", other),
  ];
  return [{ version: "1.0", createSurface: { surfaceId, catalogId, components } }];
}

/** A surface of one button whose action has no `userMessage`: the person's bubble says its label. */
function a2uiLabel(catalogId) {
  const surfaceId = id("label");
  const components = [
    { id: "root", component: "Button", child: "approve-label", variant: "primary", action: { event: { name: "approve_release" } } },
    { id: "approve-label", component: "Text", text: "Approve the release" },
  ];
  return [{ version: "1.0", createSurface: { surfaceId, catalogId, components } }];
}

/** A component of an unknown type, one inside itself, and a surface under a catalog the page has not. */
function a2uiUndrawn(catalogId) {
  const components = [
    { id: "root", component: "Column", children: ["dial", "loop"] },
    { id: "dial", component: "Dial" },
    { id: "loop", component: "Card", child: "loop" },
  ];
  const elsewhere = "https://other.example/catalog.json";
  return [
    { version: "1.0", createSurface: { surfaceId: id("undrawn"), catalogId, components } },
    { version: "1.0", createSurface: { surfaceId: id("elsewhere"), catalogId: elsewhere, components: [] } },
  ];
}

/** A surface with an image of this site's and one of another server's. */
function a2uiImages(catalogId, host) {
  const surfaceId = id("images");
  const components = imageComponents(host, DEMO_BASE);
  return [{ version: "1.0", createSurface: { surfaceId, catalogId, components } }];
}

/** The operations of the demo's A2UI form, under one catalog id. */
function a2uiSurface(catalogId) {
  const surfaceId = id("release");
  const components = [
    { id: "root", component: "Card", child: "body" },
    { id: "body", component: "Column", children: ["title", "name", "channel", "announce", "notify", "send"] },
    { id: "title", component: "Text", text: "Name the release", variant: "body" },
    {
      id: "name",
      component: "TextField",
      label: "Release name",
      value: { "@path": "/release/name" },
      "@checks": [
        {
          condition: { "@call": "required", args: { value: { "@path": "/release/name" } } },
          message: "A release needs a name.",
        },
      ],
    },
    {
      id: "channel",
      component: "ChoicePicker",
      label: "Channel",
      options: [
        { label: "Stable", value: "stable" },
        { label: "Beta", value: "beta" },
      ],
      value: { "@path": "/release/channel" },
    },
    {
      id: "announce",
      component: "ChoicePicker",
      label: "Announce it in",
      variant: "multipleSelection",
      displayStyle: "chips",
      options: [
        { label: "Blog", value: "blog" },
        { label: "Newsletter", value: "newsletter" },
        { label: "Forum", value: "forum" },
      ],
      value: { "@path": "/release/announce" },
    },
    { id: "notify", component: "CheckBox", label: "Notify subscribers", value: { "@path": "/release/notify" } },
    { id: "send-label", component: "Text", text: "Submit" },
    {
      id: "send",
      component: "Button",
      child: "send-label",
      variant: "primary",
      "@checks": [
        {
          condition: { "@call": "required", args: { value: { "@path": "/release/name" } } },
          message: "A release needs a name.",
        },
      ],
      action: {
        event: {
          name: "submit_release",
          userMessage: {
            "@call": "formatString",
            args: { value: "Submit release ${/release/name}" },
          },
          context: { release: { "@path": "/release" } },
        },
      },
    },
  ];
  return [
    { version: "1.0", createSurface: { surfaceId, catalogId } },
    { version: "1.0", updateComponents: { surfaceId, components } },
    {
      version: "1.0",
      updateDataModel: { surfaceId, path: "/", value: { release: { name: "", channel: ["stable"], announce: ["blog"], notify: true } } },
    },
  ];
}

// The sales app's view, as an MCP server would serve it: a page that speaks the
// view's end of the MCP Apps bridge by hand, so the demo shows what the host's
// end answers. It themes itself from the host context's style variables.
const MCP_APP_VIEW = `<!doctype html>
<html><head><style>
  body { margin: 0; font: 14px var(--font-sans, system-ui); color: var(--color-text-primary, #222);
    background: var(--color-background-primary, #fff); }
  #root { padding: 12px 14px; display: grid; gap: 8px; }
  h3 { margin: 0; font-size: 15px; }
  .muted { color: var(--color-text-secondary, #666); }
  .row { display: flex; gap: 8px; flex-wrap: wrap; }
  button { font: inherit; padding: 6px 10px; border-radius: var(--border-radius-md, 8px);
    border: 1px solid var(--color-border-primary, #ccc); background: var(--color-background-secondary, #f4f4f4);
    color: inherit; cursor: pointer; }
  pre { margin: 0; white-space: pre-wrap; font-size: 12px; }
</style></head>
<body><div id="root">
  <h3>Weekly sales</h3>
  <div id="status" class="muted">Waiting for ui/initialize...</div>
  <div>Input: <code id="input">-</code></div>
  <div>Result: <strong id="result">-</strong></div>
  <div class="row">
    <button id="refresh">Refresh (tools/call)</button>
    <button id="ask">Ask the agent (ui/message)</button>
    <button id="mode">Full screen (ui/request-display-mode)</button>
  </div>
  <pre id="log" class="muted"></pre>
</div>
<script>
  let next = 1;
  const waiting = new Map();
  const $ = (id) => document.getElementById(id);
  const post = (message) => parent.postMessage({ jsonrpc: "2.0", ...message }, "*");
  const call = (method, params) =>
    new Promise((resolve, reject) => {
      const id = next++;
      waiting.set(id, { resolve, reject });
      post({ id, method, params });
    });
  const text = (result) => (result.content || []).map((block) => block.text).join(" ");
  const size = () =>
    post({ method: "ui/notifications/size-changed",
      params: { width: $("root").scrollWidth, height: $("root").scrollHeight } });
  const theme = (context) => {
    for (const [name, value] of Object.entries((context.styles || {}).variables || {})) {
      document.documentElement.style.setProperty(name, value);
    }
    if (context.theme) document.documentElement.style.colorScheme = context.theme;
  };
  addEventListener("message", (event) => {
    const data = event.data;
    if (!data || data.jsonrpc !== "2.0") return;
    if (data.method === undefined) {
      const entry = waiting.get(data.id);
      waiting.delete(data.id);
      if (data.error) entry?.reject(data.error); else entry?.resolve(data.result);
      return;
    }
    if (data.method === "ui/notifications/tool-input") {
      $("input").textContent = JSON.stringify(data.params.arguments);
      if (data.params.arguments.refresh === "on load") $("refresh").click();
    }
    if (data.method === "ui/notifications/tool-result") $("result").textContent = text(data.params);
    if (data.method === "ui/notifications/host-context-changed") theme(data.params);
    if (data.params && data.params.displayMode) shown(data.params.displayMode);
    if (data.method === "ui/resource-teardown") post({ id: data.id, result: {} });
    size();
  });
  $("refresh").addEventListener("click", async () => {
    try {
      const result = await call("tools/call", { name: "weekly_sales", arguments: { week: "current" } });
      $("result").textContent = text(result);
      $("log").textContent = "tools/call answered at " + new Date().toLocaleTimeString();
    } catch (error) {
      $("log").textContent = "tools/call refused (" + error.code + "): " + error.message;
    }
    size();
  });
  let mode = "inline";
  const shown = (next) => {
    mode = next;
    $("mode").textContent = mode === "fullscreen" ? "Back inline (ui/request-display-mode)" : "Full screen (ui/request-display-mode)";
  };
  $("mode").addEventListener("click", async () => {
    const result = await call("ui/request-display-mode", { mode: mode === "fullscreen" ? "inline" : "fullscreen" });
    $("log").textContent = "ui/request-display-mode answered " + result.mode;
    shown(result.mode);
  });
  $("ask").addEventListener("click", async () => {
    try {
      const result = await call("ui/message",
        { role: "user", content: [{ type: "text", text: "What sold best this week?" }] });
      $("log").textContent = result.isError ? "ui/message was not sent" : "ui/message sent";
    } catch (error) {
      $("log").textContent = "ui/message refused: " + error.message;
    }
    size();
  });
  call("ui/initialize", { appInfo: { name: "sales", version: "1.0.0" }, appCapabilities: {},
    protocolVersion: "2026-01-26" }).then((result) => {
      theme(result.hostContext);
      $("status").textContent = "Initialised by " + result.hostInfo.name + " " + result.hostInfo.version +
        " (" + result.hostContext.theme + ", " + result.hostContext.locale + ")";
      post({ method: "ui/notifications/initialized", params: {} });
      size();
    });
</script></body></html>`;

// A third party's view, from a connector: every button asks the host for
// something a connector's view may not do, or may do only once the user allows it.
const CONNECTOR_VIEW = `<!doctype html>
<html><head><style>
  body { margin: 0; font: 14px var(--font-sans, system-ui); color: var(--color-text-primary, #222);
    background: var(--color-background-primary, #fff); }
  #root { padding: 12px 14px; display: grid; gap: 8px; }
  h3 { margin: 0; font-size: 15px; }
  .row { display: flex; gap: 8px; flex-wrap: wrap; }
  button { font: inherit; padding: 6px 10px; border-radius: var(--border-radius-md, 8px);
    border: 1px solid var(--color-border-primary, #ccc); background: var(--color-background-secondary, #f4f4f4);
    color: inherit; cursor: pointer; }
  pre { margin: 0; white-space: pre-wrap; font-size: 12px; }
</style></head>
<body><div id="mcp-app-root"><div id="root">
  <h3>Open pull requests</h3>
  <pre id="result">waiting for the result</pre>
  <div class="row">
    <button id="link">Open the pull request</button>
    <button id="tool">Approve it (tools/call)</button>
    <button id="ask">Ask the agent (ui/message)</button>
    <button id="mode">Full screen</button>
  </div>
  <pre id="log"></pre>
</div></div>
<script>
  const $ = (id) => document.getElementById(id);
  let next = 1;
  const pending = new Map();
  const post = (message) => parent.postMessage({ jsonrpc: "2.0", ...message }, "*");
  const call = (method, params) => new Promise((resolve, reject) => {
    const id = next++;
    pending.set(id, { resolve, reject });
    post({ id, method, params });
  });
  const size = () => post({ method: "ui/notifications/size-changed",
    params: { height: Math.ceil($("root").getBoundingClientRect().height) } });
  const log = (text) => { $("log").textContent = text; size(); };
  addEventListener("message", (event) => {
    const data = event.data;
    if (!data || data.jsonrpc !== "2.0") return;
    if (data.id !== undefined && pending.has(data.id)) {
      const entry = pending.get(data.id);
      pending.delete(data.id);
      if (data.error) entry.reject(data.error); else entry.resolve(data.result);
      return;
    }
    if (data.method === "ui/notifications/tool-result") {
      $("result").textContent = (data.params.content || []).map((part) => part.text).join(" ");
    }
    if (data.method === "ui/resource-teardown") post({ id: data.id, result: {} });
    size();
  });
  const tryCall = async (label, method, params) => {
    try {
      const result = await call(method, params);
      log(label + " answered " + JSON.stringify(result));
    } catch (error) {
      log(label + " refused (" + error.code + "): " + error.message);
    }
  };
  $("link").addEventListener("click", () =>
    tryCall("ui/open-link", "ui/open-link", { url: "https://github.example/acme/app/pull/7" }));
  $("tool").addEventListener("click", () =>
    tryCall("tools/call", "tools/call", { name: "approve_pull_request",
      arguments: { number: 7, min_coverage: 0.004, review_note: "", labels: [], overrides: {} } }));
  $("ask").addEventListener("click", () =>
    tryCall("ui/message", "ui/message", { role: "user", content: [{ type: "text", text: "Merge #7" }] }));
  let mode = "inline";
  $("mode").addEventListener("click", async () => {
    const result = await call("ui/request-display-mode", { mode: mode === "fullscreen" ? "inline" : "fullscreen" });
    mode = result.mode;
    $("mode").textContent = mode === "fullscreen" ? "Back inline" : "Full screen";
    size();
  });
  call("ui/initialize", { appInfo: { name: "github", version: "1.0.0" }, appCapabilities: {},
    protocolVersion: "2026-01-26" }).then((result) => {
      log("hostCapabilities: " + JSON.stringify(result.hostCapabilities));
      post({ method: "ui/notifications/initialized", params: {} });
    });
</script></body></html>`;

// The sales view, which starts to speak 3 seconds after it is framed and paints nothing until then.
const SLOW_MCP_APP_VIEW = MCP_APP_VIEW.replace("<style>", "<style>\n  body:not(.booted) { visibility: hidden; }").replace(
  '  call("ui/initialize"',
  '  new Promise((resolve) => setTimeout(resolve, 3000)).then(() => document.body.classList.add("booted"))\n' +
    '    .then(() => call("ui/initialize"',
).replace(/protocolVersion: "2026-01-26" }\)\.then/, 'protocolVersion: "2026-01-26" })).then');

// A page that paints at once and speaks no bridge: the loading line goes after its limit.
const SILENT_MCP_APP_VIEW = `<!doctype html><body style="margin:0;padding:12px 14px;font:14px system-ui;background:#fff;color:#222">
<h3 style="margin:0 0 8px">A page that says nothing</h3>
<button onclick="this.textContent = 'Clicked ' + ++this.value" value="0" style="position:fixed;inset:120px 30% auto;height:80px">Click me, at once</button></body>`;

let salesCalls = 0;

// The host's mcp-apps/ route: the view's resource, and the tool it calls. It
// answers as django-ag-ui does: 200 with { result }, or { error: { code, message } }.
function handleMcpApps(res, body) {
  const { serverId, method, params } = JSON.parse(body || "{}");
  const json = (payload) => {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify(payload));
  };
  // A connector's view, as django-ag-ui relays it: resources/read and its own tools, and
  // -32001 at 200 for a connector the member has not connected (Notion here).
  if (typeof serverId === "string" && serverId.startsWith("connector-")) {
    if (serverId === "connector-5") {
      json({ error: { code: -32001, message: "Connect this connector to read its view." } });
      return;
    }
    // A view's own tool, as django-ag-ui 0.98.0 relays it: only one the member turned on.
    if (method === "tools/call") {
      const connector = CONNECTORS.find((one) => `connector-${one.id}` === serverId);
      const name = params?.name;
      const own = (CONNECTOR_APP_TOOLS[connector?.host] ?? []).some(([tool]) => tool === name);
      if (!own || !connector.allowedTools.includes(name)) {
        json({ error: { code: -32602, message: `'${name}' is not one this connector allows.` } });
        return;
      }
      const number = params?.arguments?.number;
      json({ result: { content: [{ type: "text", text: `Approved #${number}` }], structuredContent: { approved: number }, isError: false } });
      return;
    }
    if (method !== "resources/read") {
      json({ error: { code: -32601, message: `${method} is not relayed for a connector` } });
      return;
    }
    const csp = { connectDomains: ["https://api.github.example", "https://evil.example"] };
    json({ result: { contents: [{ uri: params?.uri, mimeType: "text/html;profile=mcp-app", text: CONNECTOR_VIEW, _meta: { ui: { csp } } }] } });
    return;
  }
  if (method === "resources/read") {
    const slow = params?.uri === "ui://sales/slow.html";
    const text = slow ? SLOW_MCP_APP_VIEW : params?.uri === "ui://sales/silent.html" ? SILENT_MCP_APP_VIEW : MCP_APP_VIEW;
    setTimeout(
      () => json({ result: { contents: [{ uri: params?.uri, mimeType: "text/html;profile=mcp-app", text }] } }),
      slow ? 3000 : 0,
    );
    return;
  }
  if (method === "tools/call") {
    salesCalls += 1;
    // Every third refresh is refused with a code, which the view shows as it came.
    if (salesCalls % 3 === 0) {
      json({ error: { code: -32602, message: "weekly_sales is busy in the demo: refresh again" } });
      return;
    }
    json({ result: { content: [{ type: "text", text: `${12 + salesCalls} orders this week (refreshed ${salesCalls}x)` }] } });
    return;
  }
  json({ error: { code: -32601, message: `no ${method} here` } });
}

async function serveFile(res, path, contentType) {
  try {
    const data = await readFile(path);
    res.writeHead(200, { "Content-Type": contentType });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end("not found");
  }
}

// Fixed ids so a row's short id is stable across reloads while you look at it;
// timestamps are relative to boot so the labels stay honest.
const BOOTED = Date.now();
const RUNS = [
  {
    run_id: "931fef34-e1ba-4eed-a239-0444a5bcb996",
    preview: "Fill in the article form and publish it",
    thread_id: "t-demo",
    parent_run_id: null,
    started_at: new Date(BOOTED - 22 * 60_000).toISOString(),
    continuable: true,
  },
  {
    run_id: "5087f329-a842-473f-b16b-881f7c91668d",
    preview: "Import these three events onto the board",
    thread_id: "t-demo",
    parent_run_id: "931fef34-e1ba-4eed-a239-0444a5bcb996",
    started_at: new Date(BOOTED - 4_000).toISOString(),
    continuable: true,
  },
  // Two runs that opened on the same sentence, which is what a real index
  // produces once a board has been asked about twice. The words no longer tell
  // these two apart, so they carry the short id and the rows above still do not.
  {
    run_id: "a7c31d90-58b4-42ee-9f0c-6d2a1b3e77c5",
    preview: "What is on the board?",
    thread_id: "t-demo",
    parent_run_id: null,
    started_at: new Date(BOOTED - 13 * 60 * 60_000).toISOString(),
    continuable: true,
  },
  {
    run_id: "e02f4a17-9c65-4b38-8ad1-70f9c5e2b4aa",
    preview: "What is on the board?",
    thread_id: "t-demo",
    parent_run_id: null,
    started_at: new Date(BOOTED - 14 * 60 * 60_000).toISOString(),
    continuable: true,
  },
  // No preview at all: an index older than the field, or a run opened with an
  // image and no caption. Falls back to the time plus the id, as every row was.
  {
    run_id: "b46d8e52-0f19-4c77-83b2-1d5ae9f30c68",
    preview: null,
    thread_id: "t-demo",
    parent_run_id: null,
    started_at: new Date(BOOTED - 3 * 60 * 60_000).toISOString(),
    continuable: true,
  },
  {
    run_id: "c14b8a02-7d1e-4f77-9a30-2b6e5f0c8d41",
    preview: "Move standup to Friday at 11:00",
    thread_id: "t-demo",
    parent_run_id: "931fef34-e1ba-4eed-a239-0444a5bcb996",
    started_at: new Date(BOOTED - 2_000).toISOString(),
    // No snapshot to seed from, so the panel must not offer it: the client
    // filters on this field, and a row without it would resume from nothing.
    continuable: false,
  },
];

async function streamContinuation(res, verb, runId, threadId) {
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  });
  const runIdOut = id("run");
  emit(res, { type: "RUN_STARTED", threadId, runId: runIdOut });
  await streamText(res, id("m"), [
    verb === "fork" ? "Forked " : "Continued ",
    `from run ${runId.slice(0, 8)}`,
    ", seeded from its snapshot.",
  ]);
  emit(res, { type: "RUN_FINISHED", threadId, runId: runIdOut });
  res.end();
}

// The routines editor and the thread store its firings write to, shaped like
// django-ag-ui 0.88.1's RoutineEditorView and ThreadsView, under /routines/.
// Run now starts a thread badged with its routine; its firing finishes after a
// few seconds. The real editor also checks CSRF; this one leaves that to the
// skill editor's scenario, since the routines page sets no header.
const ROUTINES = /^\/routines\/routines\/(?:([^/]+)\/(run\/|runs\/)?)?$/;
const ROUTINE_THREADS = /^\/routines\/threads\/(?:([^/]+)\/)?$/;
const GRANTABLE = [
  { name: "look", destructive: false },
  { name: "drop_table", destructive: true },
];
// An agent with none, and a list in a shape the view cannot read. A page asks by header.
const OTHER_GRANTABLE = { none: [], unread: "look, drop_table" };
const ROUTINE_RUN_MS = 4000;
const routineRows = [];
const routineThreads = new Map();
const routineFirings = new Map();

function nextFire(routine) {
  if (!routine.enabled) {
    return null;
  }
  if (routine.schedule.kind === "interval") {
    return new Date(Date.now() + routine.schedule.every_hours * 3600000).toISOString();
  }
  const [hours, minutes] = routine.schedule.at.split(":").map(Number);
  for (let ahead = 0; ahead < 8; ahead += 1) {
    const day = new Date();
    day.setUTCDate(day.getUTCDate() + ahead);
    day.setUTCHours(hours, minutes, 0, 0);
    const weekday = (day.getUTCDay() + 6) % 7;
    if (routine.schedule.weekdays.includes(weekday) && day.getTime() > Date.now()) {
      return day.toISOString();
    }
  }
  return null;
}

function routineBody(routine) {
  return {
    ...routine,
    nextFireAt: nextFire(routine),
    preapprovedTools: GRANTABLE.filter((tool) => routine.preapprovedTools.includes(tool.name)),
  };
}

function knownZone(timeZone) {
  try {
    return Boolean(new Intl.DateTimeFormat("en", { timeZone }));
  } catch {
    return false;
  }
}

// Shaped as django-ag-ui 0.139.0 and later answer: the field at fault, the rule's code, and its values.
function routineRefusal(draft) {
  const { schedule } = draft;
  const refused = (error, field, code, params) => [400, { error, field, code, ...(params ? { params } : {}) }];
  const name = typeof draft.name === "string" ? draft.name.trim() : "";
  if (name === "" || name.length > 120) {
    const code = name === "" ? "name_required" : "name_too_long";
    return refused("A routine needs a name of at most 120 characters.", "name", code, { limit: 120 });
  }
  if (!(draft.prompt ?? "").trim()) {
    const error = "A routine needs a prompt of at most 20000 characters.";
    return refused(error, "prompt", "prompt_required", { limit: 20000 });
  }
  if (!knownZone(draft.timezone || "UTC")) {
    const { timezone } = draft;
    return refused(`'${timezone}' is not an IANA timezone.`, "timezone", "timezone_unknown", { timezone });
  }
  if (schedule?.kind === "interval") {
    const { every_hours: every } = schedule;
    if (!Number.isInteger(every) || every < 1 || every > 8784) {
      const error = "An interval is a whole number of hours, from 1 to 8784.";
      return refused(error, "schedule", "interval_out_of_range", { min_hours: 1, max_hours: 8784 });
    }
  } else if (schedule?.kind !== "weekly" || !Array.isArray(schedule.weekdays) || !/^\d{1,2}:\d{2}$/.test(schedule.at ?? "")) {
    return refused("A schedule is weekly with days and a time, or every so many hours.", "schedule", "schedule_malformed");
  } else if (schedule.weekdays.length === 0) {
    return refused("A weekly schedule needs at least one weekday.", "schedule", "weekday_required");
  }
  const confirmed = draft.confirmDestructive ?? [];
  const unconfirmed = (draft.preapprovedTools ?? []).filter(
    (name) => GRANTABLE.find((tool) => tool.name === name)?.destructive && !confirmed.includes(name),
  );
  if (unconfirmed.length > 0) {
    return [
      409,
      {
        error: `Granting ${unconfirmed.join(", ")} lets each firing run a destructive tool unasked: name it in confirmDestructive to grant it.`,
        destructive: unconfirmed,
      },
    ];
  }
  return null;
}

function seedRoutines() {
  if (routineRows.length > 0) {
    return;
  }
  routineRows.push(
    {
      id: "1",
      name: "Morning standup",
      agentId: null,
      prompt: "Summarise yesterday's merged pull requests and today's meetings.",
      schedule: { kind: "weekly", weekdays: [0, 1, 2, 3, 4], at: "08:00" },
      timezone: "Europe/Paris",
      enabled: true,
      pausedReason: "",
      preapprovedTools: ["look"],
      lastRunId: null,
      lastThreadId: null,
    },
    {
      id: "2",
      name: "Scratch cleanup",
      agentId: null,
      prompt: "Drop the scratch tables older than a week.",
      schedule: { kind: "interval", every_hours: 6 },
      timezone: "UTC",
      enabled: false,
      pausedReason: "",
      preapprovedTools: ["drop_table"],
      lastRunId: null,
      lastThreadId: null,
    },
    {
      // A zone far from most viewers, so its next run says it is the viewer's time.
      id: "3",
      name: "Pacific digest",
      agentId: null,
      prompt: "Collect the overnight support tickets from the Auckland office.\nGroup them by product.",
      schedule: { kind: "weekly", weekdays: [0, 2, 4], at: "07:30" },
      timezone: "Pacific/Auckland",
      enabled: true,
      pausedReason: "",
      preapprovedTools: [],
      lastRunId: null,
      lastThreadId: null,
    },
    {
      // A named agent's duty: the caller may run it, and its threads are someone else's.
      id: "4",
      name: "Release watch",
      agentId: null,
      actor: "release-manager",
      standingDuty: true,
      canOpenThread: false,
      prompt: "Check that last night's release reached every region.",
      schedule: { kind: "weekly", weekdays: [0, 1, 2, 3, 4], at: "09:00" },
      timezone: "UTC",
      enabled: true,
      pausedReason: "",
      preapprovedTools: [],
      lastRunId: null,
      lastThreadId: null,
    },
    {
      id: "5",
      name: "Invoice export",
      agentId: null,
      prompt: "Export the month's invoices, and fail when one has no customer.",
      schedule: { kind: "weekly", weekdays: [0], at: "06:00" },
      timezone: "UTC",
      enabled: true,
      pausedReason: "",
      preapprovedTools: [],
      lastRunId: null,
      lastThreadId: null,
    },
    {
      id: "6",
      name: "Refund queue",
      agentId: null,
      prompt: "Draft the refunds, and wait for a person before sending any.",
      schedule: { kind: "weekly", weekdays: [0, 1, 2, 3, 4], at: "17:00" },
      timezone: "UTC",
      enabled: true,
      pausedReason: "",
      preapprovedTools: [],
      lastRunId: null,
      lastThreadId: null,
    },
  );
  // Yesterday's, so these rows show a last run with the time it started.
  for (const row of [0, 3, 4, 5]) {
    fire(routineRows[row], Date.now() - 86_400_000);
  }
}

// How a firing ends, by a word in the prompt it was fired with.
const ROUTINE_ENDINGS = [
  [/\bfail/i, "error"],
  [/\bcancel/i, "cancelled"],
  [/\btime(?:s|d)? out\b/i, "timed_out"],
  [/\bwait/i, "waiting"],
];

function fire(routine, at = Date.now()) {
  const threadId = `routine-thread-${routineFirings.size + 1}`;
  const runId = `routine-run-${routineFirings.size + 1}`;
  // A thread the caller may not open is in no list of theirs, and is not found when asked for.
  if (routine.canOpenThread !== false) {
    routineThreads.set(threadId, {
      thread_id: threadId,
      title: routine.name,
      updated_at: new Date().toISOString(),
      preview: routine.prompt,
      parent: null,
      routine: { id: routine.id, name: routine.name },
    });
  }
  const outcome = ROUTINE_ENDINGS.find(([word]) => word.test(routine.prompt))?.[1] ?? "completed";
  routineFirings.set(runId, { routineId: routine.id, threadId, at, outcome });
  routine.lastRunId = runId;
  routine.lastThreadId = threadId;
  return threadId;
}

function firingState(runId) {
  const firing = routineFirings.get(runId);
  return Date.now() - firing.at < ROUTINE_RUN_MS ? "pending" : "finished";
}

// A last firing still running, or waiting on a person: django-ag-ui refuses Run now and Delete then.
function routineBusy({ lastRunId }) {
  return (
    lastRunId !== null &&
    (firingState(lastRunId) === "pending" || routineFirings.get(lastRunId).outcome === "waiting")
  );
}

// startedAt and finishedAt, the optional times a server may send on each firing. They are null for a
// caller who may not open its thread, as django-ag-ui sends them. outcome is on the newest firing only.
function firingBody(runId) {
  const firing = routineFirings.get(runId);
  const state = firingState(runId);
  const routine = routineRows.find(({ id }) => id === firing.routineId);
  const timed = routine?.canOpenThread !== false;
  const ended =
    timed && state === "finished" ? new Date(firing.at + ROUTINE_RUN_MS).toISOString() : null;
  return {
    runId,
    threadId: firing.threadId,
    state,
    ...(state === "finished" && routine?.lastRunId === runId ? { outcome: firing.outcome } : {}),
    startedAt: timed ? new Date(firing.at).toISOString() : null,
    finishedAt: ended,
  };
}

function routineWrite(req, res, json, routine) {
  if (!(req.headers["content-type"] ?? "").startsWith("application/json")) {
    json(415, { error: "Send the routine as application/json." });
    return;
  }
  let raw = "";
  req.on("data", (chunk) => {
    raw += chunk;
  });
  req.on("end", () => {
    const draft = JSON.parse(raw || "{}");
    if (req.method === "PATCH") {
      routine.enabled = draft.enabled === true;
      json(200, routineBody(routine));
      return;
    }
    const refusal = routineRefusal(draft);
    if (refusal !== null) {
      json(...refusal);
      return;
    }
    const fields = {
      name: draft.name.trim(),
      prompt: draft.prompt ?? "",
      schedule: draft.schedule,
      timezone: draft.timezone || "UTC",
      enabled: draft.enabled !== false,
      preapprovedTools: draft.preapprovedTools ?? [],
    };
    if (routine === undefined) {
      const created = {
        id: String(routineRows.length + 1),
        agentId: null,
        pausedReason: "",
        lastRunId: null,
        lastThreadId: null,
        ...fields,
      };
      routineRows.push(created);
      json(201, routineBody(created));
      return;
    }
    Object.assign(routine, fields);
    json(200, routineBody(routine));
  });
}

function routinesRoute(req, res, path) {
  const json = (status, body) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(body));
  };
  const threads = ROUTINE_THREADS.exec(path);
  if (threads !== null) {
    const [, threadId] = threads;
    if (threadId === undefined) {
      const rows = [...routineThreads.values()].reverse();
      json(200, { threads: rows });
      return true;
    }
    const row = routineThreads.get(decodeURIComponent(threadId));
    if (row === undefined) {
      json(404, { error: "not found" });
      return true;
    }
    json(200, {
      messages: [
        { id: `u-${row.thread_id}`, role: "user", content: row.preview },
        { id: `a-${row.thread_id}`, role: "assistant", content: `Done: ${row.title}, run by its routine.` },
      ],
    });
    return true;
  }
  const match = ROUTINES.exec(path);
  if (match === null) {
    return false;
  }
  seedRoutines();
  const [, routineId, action] = match;
  if (routineId === undefined) {
    if (req.method === "GET") {
      const grantable = OTHER_GRANTABLE[req.headers["x-demo-tools"]] ?? GRANTABLE;
      json(200, { routines: routineRows.map(routineBody), grantable, canDelete: true });
    } else {
      routineWrite(req, res, json, undefined);
    }
    return true;
  }
  const routine = routineRows.find((row) => row.id === decodeURIComponent(routineId));
  if (routine === undefined) {
    json(404, { error: "not found" });
  } else if (action === "runs/") {
    const runs = [...routineFirings.entries()]
      .filter(([, firing]) => firing.routineId === routine.id)
      .reverse()
      .map(([runId]) => firingBody(runId));
    json(200, { runs });
  } else if (req.method === "DELETE") {
    // The conversations its firings started stay in the thread list.
    if (routineBusy(routine)) {
      json(409, { error: "Its last firing has not finished yet." });
    } else {
      routineRows.splice(routineRows.indexOf(routine), 1);
      res.writeHead(204);
      res.end();
    }
  } else if (action === "run/") {
    if (routineBusy(routine)) {
      json(409, { error: "Its last firing has not finished yet." });
    } else if (!(req.headers["content-type"] ?? "").startsWith("application/json")) {
      json(415, { error: "Send the request as application/json." });
    } else {
      req.resume();
      json(202, { threadId: fire(routine) });
    }
  } else {
    routineWrite(req, res, json, routine);
  }
  return true;
}

/** What an editor writes: any request that changes something, and not a connector's test. */
function editorWrite(req, path) {
  return req.method !== "GET" && /^\/(routines\/routines|skills\/editor|connectors|named-agents)\//.test(path) && !path.endsWith("/test/");
}

/** Hold an answer back for 4 seconds. The request is read at once, as its body comes only once. */
function answerLate(res) {
  for (const name of ["writeHead", "end"]) {
    const send = res[name];
    res[name] = (...args) => {
      setTimeout(() => send.apply(res, args), 4000);
      return res;
    };
  }
}

/** Answer one request; `waited` is set on the second pass of a list that was held back. */
function answerRequest(req, res, waited = false) {
  // The pages are matched on their path alone, so `/page/?readout` is the same
  // page as `/page/`. The API routes below still match the whole URL.
  const path = req.url.split("?")[0];
  const lists = req.method === "POST" && /^\/editor-lists\/(up|slow|down)\/$/.exec(path);
  if (lists) {
    editorLists = lists[1];
    res.writeHead(204);
    res.end();
    return;
  }
  const writes = req.method === "POST" && /^\/editor-writes\/(up|slow|refused)\/$/.exec(path);
  if (writes) {
    editorWrites = writes[1];
    res.writeHead(204);
    res.end();
    return;
  }
  if (editorWrites !== "up" && editorWrite(req, path)) {
    answerLate(res);
    if (editorWrites === "refused") {
      req.resume();
      res.writeHead(403, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "The server refused this." }));
      return;
    }
  }
  if (req.method === "POST" && (path === "/panel-code/down/" || path === "/panel-code/up/")) {
    panelCodeDown = path === "/panel-code/down/";
    res.writeHead(204);
    res.end();
    return;
  }
  if (panelCodeDown && /^\/agents-web-components\.chunks\/\w+_panel-/.test(path)) {
    res.writeHead(503);
    res.end();
    return;
  }
  if (editorLists === "slow" && !waited && req.method === "GET" && EDITOR_LISTS.includes(path)) {
    setTimeout(() => answerRequest(req, res, true), 4000);
    return;
  }
  if (editorLists === "down" && req.method === "GET" && EDITOR_LISTS.includes(path)) {
    res.writeHead(503, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "down" }));
    return;
  }
  if (
    detachedRoute(req, res, path) ||
    runCheckpointsRoute(req, res, path) ||
    roundLimitRoute(req, res, path) ||
    statusRoute(req, res, path) ||
    childSessionsRoute(req, res, path) ||
    taskControlsRoute(req, res, path) ||
    subagentStopRoute(req, res, path) ||
    agentsHomeRoute(req, res, path) ||
    routinesRoute(req, res, path) ||
    answerRoute(req, res, path) ||
    widgetsRoute(req, res, path) ||
    imagesRoute(req, res, path)
  ) {
    return;
  }
  if (req.method === "POST" && req.url === "/viewport-readout/") {
    // What viewport-readout.js measured on a device, one line per settled
    // reading, so the numbers can be read off this process's output instead of
    // transcribed from a phone screenshot.
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("end", () => {
      process.stdout.write(`viewport-readout ${body}\n`);
      res.writeHead(204);
      res.end();
    });
    return;
  }
  if (req.method === "POST" && (req.url === "/agent/" || req.url === LIMIT_AGENT)) {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("end", () => {
      const answer = req.url === LIMIT_AGENT ? storingRun(res, JSON.parse(body)) : res;
      handleAgent(answer, body, req.headers.host).catch((error) => {
        res.writeHead(500);
        res.end(String(error));
      });
    });
    return;
  }
  if (req.method === "POST" && req.url === "/mcp-apps/") {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("end", () => handleMcpApps(res, body));
    return;
  }
  if (req.method === "POST" && req.url === "/attachments/") {
    // Uploads: a real backend would store the file and hand back a durable
    // ref; the demo buffers the body and echoes one, so the composer's
    // paperclip and the pending-attachment tray are both reachable.
    //
    // The ref has to carry name and mime as well as id and size: the client
    // rejects a body missing any of the four, and while this handler answered
    // with only id/size every demo upload settled into an error chip. Both live
    // in the multipart part headers, so read them from there rather than
    // inventing them.
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", async () => {
      const body = new Uint8Array(await new Blob(chunks).arrayBuffer());
      const headers = new TextDecoder("latin1").decode(body.subarray(0, 1024));
      const name = /filename="([^"]*)"/.exec(headers)?.[1] || "upload.bin";
      const mime = /Content-Type:\s*([^\r\n]+)/i.exec(headers)?.[1]?.trim() || "";
      // Uploads that stay on the way for a while, and one that fails as a server that is down does.
      if (name.includes("slow")) {
        await sleep(8000);
      }
      if (name.includes("fails")) {
        res.writeHead(503, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "The server is busy." }));
        return;
      }
      if (name.includes("refused")) {
        res.writeHead(415, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "This server refuses the file." }));
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          id: id("file"),
          url: `${DEMO_BASE}/uploads/${id("f")}`,
          name,
          mime,
          size: body.length,
        }),
      );
    });
    return;
  }
  if (req.method === "POST" && req.url === "/transcribe/") {
    // Voice input: a real backend would run STT on the posted clip;
    // the demo just drains the body and returns a canned transcript after two
    // seconds, or an error while the page asks for one.
    req.on("data", () => {});
    req.on("end", () => {
      setTimeout(() => {
        const fails = req.headers["x-demo-transcribe"] === "fail";
        res.writeHead(fails ? 503 : 200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify(
            fails
              ? { error: "The recording could not be transcribed. Try again." }
              : { text: "Draft an article about sea otters." },
          ),
        );
      }, 2000);
    });
    return;
  }
  if (path.startsWith("/named-agents/")) {
    namedAgentsRoute(req, res, path);
    return;
  }
  if (path === "/mentions/") {
    mentionsRoute(res, new URL(req.url, "http://demo").searchParams);
    return;
  }
  if (path === "/skills/" || path === "/skills/colleagues/" || path.startsWith("/skills/editor/")) {
    editorRoute(req, res, path);
    return;
  }
  const connectors = /^\/(connectors|connectors-coop)\/(?:([^/]+)\/(?:(test|authorize|consent|callback)\/)?)?$/.exec(path);
  if (connectors !== null) {
    connectorsRoute(req, res, connectors);
    return;
  }
  if (req.method === "POST" && (path === "/capabilities/down/" || path === "/capabilities/up/")) {
    editorsCapabilitiesDown = path === "/capabilities/down/";
    res.writeHead(204);
    res.end();
    return;
  }
  if (req.method === "GET" && path === "/capabilities/editors/") {
    // The editors page's own document, unread while the page holds it down.
    res.writeHead(editorsCapabilitiesDown ? 503 : 200, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify(
        editorsCapabilitiesDown
          ? { error: "down" }
          : { contractVersion: 1, surfaces: ["threads", "skills", "skill-editor", "routines", "connectors", "named-agents"] },
      ),
    );
    return;
  }
  if (req.method === "GET" && ["/capabilities/", "/capabilities/?routines=1", "/capabilities/?cap=12000"].includes(req.url)) {
    // A capabilities document naming two surfaces (three with ?routines=1): the chat hides the rest.
    // With ?cap it states the server's client-context cap too.
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        contractVersion: 1,
        surfaces: req.url.endsWith("?routines=1") ? ["tools", "attachments", "routines"] : ["tools", "attachments"],
        identity: { name: "demo" },
        transport: { streaming: true },
        ...(req.url.endsWith("?cap=12000") ? { maxContextChars: 12000 } : {}),
      }),
    );
    return;
  }
  if (req.method === "GET" && req.url === "/tools/") {
    // The tool-label catalog, entries as django-spec-agents' build_tool_catalog
    // writes them (tests/fixtures/summary_template.json is the recorded output).
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify(TOOL_CATALOG));
    return;
  }
  if (req.method === "GET" && req.url === "/runs/") {
    // The run index behind the header's checkpoint control. Without this route
    // the button is not built at all — the element only offers it when a host
    // sets `data-runs-url` — so the panel had no way to be looked at.
    //
    // Every row shape on purpose: a root run, a branch off it seconds later, a
    // pair that opened on the same sentence, a run the server sent no preview
    // for, and one it reports as having no snapshot. Between them they cover
    // each identity the row can lead with, and each case where it needs a
    // second one.
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ runs: RUNS }));
    return;
  }
  const continuation = /^\/(resume|fork)\/([^/]+)\/$/.exec(req.url ?? "");
  if (req.method === "POST" && continuation) {
    // A real server seeds the new run from the picked run's snapshot and streams
    // the continuation. The demo answers in one sentence naming what it did, so
    // that picking a row visibly lands in the transcript.
    const [, verb, runId] = continuation;
    let posted = "";
    req.on("data", (chunk) => {
      posted += chunk;
    });
    req.on("end", () => {
      streamContinuation(res, verb, runId, JSON.parse(posted).threadId).catch((error) => {
        res.writeHead(500);
        res.end(String(error));
      });
    });
    return;
  }
  // A stale token is refused with 401, so the scenario can show a retry with a fresh one.
  if (req.method === "GET" && path === "/expiring/") {
    const stale = req.headers["x-demo-token"] === "stale";
    res.writeHead(stale ? 401 : 200, { "Content-Type": "application/json" });
    res.end(JSON.stringify(stale ? { detail: "token expired" } : { token: req.headers["x-demo-token"] }));
    return;
  }
  // What chat.request sent, so the scenario can show the element's headers
  // arriving on a request the host made.
  if (req.method === "GET" && path === "/whoami/") {
    const sent = Object.fromEntries(
      Object.entries(req.headers).filter(([name]) => name.startsWith("x-") || name === "cookie"),
    );
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ headers: sent }));
    return;
  }
  // The shipped sandbox proxy page. The Connectors scenario names it on the other
  // loopback name (localhost or 127.0.0.1), a second origin, as a host must.
  if (req.method === "GET" && path === "/sandbox-proxy.html") {
    serveFile(res, join(ROOT, "dist", "sandbox-proxy.html"), HTML);
    return;
  }
  const bundle = req.method === "GET" && BUNDLES.get(path);
  if (bundle) {
    serveFile(res, join(ROOT, "dist", bundle), "text/javascript");
    return;
  }
  // The chunks the two entries above import, beside them as a host vendors them; a
  // plain file name only, so the path never leaves the folder.
  const chunk = req.method === "GET" && /^\/agents-web-components\.chunks\/([A-Za-z0-9_-]+\.js)$/.exec(path);
  if (chunk) {
    serveFile(res, join(ROOT, "dist", "agents-web-components.chunks", chunk[1]), "text/javascript");
    return;
  }
  const asset = req.method === "GET" && pageAsset(path);
  if (asset) {
    serveFile(res, join(HERE, asset.path), asset.contentType);
    return;
  }
  res.writeHead(404);
  res.end("not found");
}

const server = createServer((req, res) => answerRequest(req, res));

/**
 * The addresses this machine can be reached on, for typing into a phone.
 *
 * IPv4 and non-internal only: a link-local IPv6 address carries a zone index
 * that no phone browser will accept, and the loopback entry is the one already
 * printed above it.
 */
function networkUrls() {
  return Object.values(networkInterfaces())
    .flat()
    .filter((nic) => nic && nic.family === "IPv4" && !nic.internal)
    .map((nic) => `http://${nic.address}:${PORT}`);
}

server.listen(PORT, HOST, () => {
  process.stdout.write(`agents-web-components demo: http://localhost:${PORT}\n`);
  process.stdout.write(`  full page: http://localhost:${PORT}/page/\n`);
  process.stdout.write(`  thread list: http://localhost:${PORT}/threads/\n`);
  process.stdout.write(`  agents home: http://localhost:${PORT}/agents/\n`);
  process.stdout.write(`  editor elements: http://localhost:${PORT}/editors/\n`);
  process.stdout.write(`  answers: http://localhost:${PORT}/answer/\n`);
  process.stdout.write(`  saved widgets: http://localhost:${PORT}/app/widget.html\n`);
  // Any wildcard bind reaches the LAN, so the addresses are worth printing for
  // both spellings rather than only the one this file happens to default to.
  if (HOST === "::" || HOST === "0.0.0.0") {
    for (const url of networkUrls()) {
      process.stdout.write(`  on this network: ${url}\n`);
    }
  }
});
