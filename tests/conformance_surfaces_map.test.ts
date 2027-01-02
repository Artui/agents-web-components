// @vitest-environment node
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { RunAgentInput } from "@ag-ui/core";
import { RunAgentInputSchema } from "@ag-ui/core/schemas";
import { afterEach, describe, expect, it } from "vitest";
import type { UserAction } from "../src/a2ui/core/user_action.js";
import type { Route } from "../src/conformance/types.js";
import { validateBody } from "../src/conformance/validate.js";
import type { McpAppsRouteRequest } from "../src/mcp_apps/types.js";
import type { NamedAgentDraft, NamedAgentLimitsDraft } from "../src/named_agents/types.js";
import type { EditorSkillDraft } from "../src/skills/editor_skill.js";
import type { RoutineDraft } from "../src/ui/routines/routines_client.js";
import {
  djangoAgUiRecordings,
  goServicesRecordings,
  type Replay,
  routeMap,
  startReplay,
} from "./conformance/replay_server.js";

const MAP = routeMap();

// Routes defined ahead of any element that sends them, so there is nothing to pin them to;
// contract_widgets_schema.test.ts fails the day another source file names their gate.
// A skill's move, and a named agent's limits, share the method and path of the toggle, so the key
// names the body too.
const MOVE = "skill-editor PATCH {skill}/ scope";
const LIMITS = "named-agents PATCH {agent}/ limits";
const AHEAD: ReadonlySet<string> = new Set(["widgets GET ?scope=personal"]);

function keyOf(name: string, route: Route): string {
  const body = (route.request?.json as object) ?? {};
  const second = { "skill-editor": "scope", "named-agents": "limits" }[name];
  const key = `${name} ${route.method} ${route.path}`;
  return second !== undefined && second in body ? `${key} ${second}` : key;
}

let replay: Replay | undefined;

afterEach(async () => {
  await replay?.close();
  replay = undefined;
});

function fill(path: string): string {
  return path.replace(/\{([a-z]+)\}/g, (_, name: string) => `${name}-1`);
}

describe("the replay server", () => {
  it("answers each django-ag-ui recording at its route in the map", async () => {
    const recordings = djangoAgUiRecordings();
    replay = await startReplay(recordings);
    for (const [key, recorded] of recordings) {
      const [name = "", method = "", ...rest] = key.split(" ");
      const surface = MAP.surfaces[name];
      expect(surface, key).toBeDefined();
      const gate = replay.urls[surface?.gate ?? ""];
      const url = new URL(fill(rest.join(" ")), gate);
      const response = await fetch(url, { method });
      expect(response.status, key).toBe(recorded.status);
    }
    expect(replay.requests.length).toBe(recordings.size);
  });

  it("answers 404 where nothing is recorded, and serves a body set while it runs", async () => {
    replay = await startReplay(goServicesRecordings());
    expect(Object.keys(replay.urls).sort()).toEqual(["data-agents-url", "data-inbox-url"]);
    const agents = replay.urls["data-agents-url"] ?? "";
    expect((await fetch(`${replay.url}/agent/threads/`)).status).toBe(404);
    replay.set("agents GET ", { status: 200, body: { agents: [] } });
    expect(await (await fetch(agents)).json()).toEqual({ agents: [] });
    replay.set("agents GET ", undefined);
    expect(await (await fetch(agents)).json()).toEqual({ error: "not recorded" });
  });
});

const CHAT = "src/core/ag_ui_chat.ts";
const STORE = "src/core/remote_conversation_store.ts";
const MENTIONS = "src/ui/composer/mentions_menu_view.ts";
const SKILL_EDITOR = "src/skills/skill_editor_client.ts";
const ROUTINES = "src/ui/routines/routines_client.ts";
const CONNECTORS = "src/connectors/connectors_view.ts";
const NAMED_AGENTS = "src/named_agents/named_agents_client.ts";
const ANSWER = "src/answer/ag_ui_answer.ts";
const WIDGET = "src/widget/widget_client.ts";
const SAVE = "src/a2ui/save_control.ts";

// Each gate and route in the map, pinned to where the component reads it: never the schema.
const GATES: Record<string, readonly [string, string]> = {
  "data-capabilities-url": [CHAT, 'readUrl(this, "data-capabilities-url")'],
  endpoint: [CHAT, 'getAttribute("endpoint")'],
  "data-threads-url": [CHAT, 'const threads = readUrl(this, "data-threads-url");'],
  "data-runs-url": [CHAT, '["runs", readUrl(this, "data-runs-url")]'],
  "data-attachments-url": [CHAT, '["attachments", readUrl(this, "data-attachments-url")]'],
  "data-transcribe-url": [CHAT, '["transcribe", readUrl(this, "data-transcribe-url")]'],
  "data-tools-url": [CHAT, '["tools", readUrl(this, "data-tools-url")]'],
  "data-skills-url": [CHAT, '["skills", readUrl(this, "data-skills-url")]'],
  "data-mentions-url": [CHAT, '["mentions", readUrl(this, "data-mentions-url")]'],
  "data-skill-editor-url": [CHAT, '["skill-editor", readUrl(this, "data-skill-editor-url")]'],
  "data-routines-url": [CHAT, '["routines", readUrl(this, "data-routines-url")]'],
  "data-connectors-url": [CHAT, '["connectors", readUrl(this, "data-connectors-url")]'],
  "data-named-agents-url": [CHAT, '["named-agents", readUrl(this, "data-named-agents-url")]'],
  "data-mcp-apps-url": ["src/mcp_apps/types.ts", "readonly url: string | (() => string);"],
  "data-agents-url": ["src/agents/ag_ui_agents.ts", 'readUrl(this, "data-agents-url")'],
  "data-inbox-url": ["src/agents/ag_ui_agents.ts", 'readUrl(this, "data-inbox-url")'],
  src: [ANSWER, 'const src = this.getAttribute("src") ?? "";'],
  "data-widgets-url": ["src/widget/ag_ui_widget.ts", 'readUrl(this, "data-widgets-url")'],
};

// biome-ignore-start lint/suspicious/noTemplateCurlyInString: source text found in src, not a template
const ROUTES: Record<string, readonly [string, ...string[]]> = {
  "capabilities GET ": [
    "src/core/capabilities_document.ts",
    "const response = await request(url);",
  ],
  "run POST ": ["src/core/create_http_agent.ts", "url: options.endpoint,"],
  "thread-runs GET {thread}/events/?after=0&limit=1": [
    "src/core/detached_runs.ts",
    "/events/`;",
    "?after=0&limit=1`",
    'Accept: "application/json"',
  ],
  "thread-runs POST {thread}/cancel/": [
    "src/core/detached_runs.ts",
    "/cancel/`;",
    'method: "POST"',
  ],
  "thread-runs POST {thread}/tasks/{task}/steer/": [
    "src/core/task_controls.ts",
    "/tasks/${encodeURIComponent(taskId)}/${action.kind}/`",
    '"steer"',
  ],
  "thread-runs POST {thread}/tasks/{task}/answer/": [
    "src/core/task_controls.ts",
    "/tasks/${encodeURIComponent(taskId)}/${action.kind}/`",
    '"answer"',
  ],
  "thread-runs POST {thread}/tasks/{task}/cancel/": [
    "src/core/task_controls.ts",
    "/tasks/${encodeURIComponent(taskId)}/${action.kind}/`",
    '"cancel"',
  ],
  "thread-runs POST {thread}/delegations/{delegation}/stop/": [
    "src/core/task_controls.ts",
    "`/delegations/${encodeURIComponent(delegationId)}/stop/`, {})",
    'method: "POST"',
  ],
  "threads GET ": [STORE, "async #fetchThreads()", "this.#url,"],
  "threads GET {thread}/": [STORE, "this.#get(`${this.#url}${encodeURIComponent(threadId)}/`)"],
  "threads PATCH {thread}/": [STORE, 'this.#mutate(threadId, "PATCH", { title })'],
  "threads POST {thread}/read/": [STORE, 'this.#mutate(threadId, "POST", undefined, "read/")'],
  "threads DELETE {thread}/": [STORE, 'this.#mutate(threadId, "DELETE")'],
  "runs GET ": [
    "src/core/run_index.ts",
    '{ method: "GET", headers: { Accept: "application/json", ...headers } }',
  ],
  "runs POST ../resume/{run}/": [
    "src/core/run_index.ts",
    'this.#sibling("resume", runId)',
    '-"runs/".length',
  ],
  "runs POST ../fork/{run}/": [
    "src/core/run_index.ts",
    'this.#sibling("fork", runId)',
    '-"runs/".length',
  ],
  "attachments POST ": ["src/core/upload_attachment.ts", 'form.append("file", file);'],
  "transcribe POST ": [
    "src/core/transcribe_audio.ts",
    'form.append("audio", audio, "recording.webm");',
  ],
  "tools GET ": ["src/tools/tool_catalog.ts", "const response = await this.#host.request(url);"],
  "skills GET ": ["src/skills/skill_catalog.ts", "const response = await this.#host.request(url);"],
  "mentions GET ": [MENTIONS, "parseMentionTriggers(await this.#get(url))"],
  "mentions GET ?trigger={trigger}&q=": [
    MENTIONS,
    "new URLSearchParams({ trigger: name, q: query.text })",
  ],
  "skill-editor GET ": [SKILL_EDITOR, ": this.#call(this.#url, init, parseList);"],
  "skill-editor GET ?include=readonly": [
    SKILL_EDITOR,
    "this.#call(`${this.#url}?include=readonly`, init, parseList);",
  ],
  "skill-editor POST ": [SKILL_EDITOR, 'this.#write(this.#url, "POST", draft)'],
  "skill-editor PUT {skill}/": [SKILL_EDITOR, 'this.#write(this.item(id), "PUT", draft)'],
  "skill-editor PATCH {skill}/": [SKILL_EDITOR, 'this.#write(this.item(id), "PATCH", { enabled })'],
  [MOVE]: [SKILL_EDITOR, 'this.#write(this.item(id), "PATCH", { scope })'],
  "routines GET ": [ROUTINES, 'this.#call(this.#url, { method: "GET", signal }'],
  "routines POST ": [ROUTINES, 'this.#write(this.#url, "POST", draft, parseRoutine)'],
  "routines PUT {routine}/": [ROUTINES, 'this.#write(this.item(id), "PUT", draft, parseRoutine)'],
  "routines PATCH {routine}/": [
    ROUTINES,
    'this.#write(this.item(id), "PATCH", { enabled }, parseRoutine)',
  ],
  "routines POST {routine}/run/": [ROUTINES, 'this.#write(`${this.item(id)}run/`, "POST"'],
  "routines GET {routine}/runs/": [
    ROUTINES,
    'this.#call(`${this.item(id)}runs/`, { method: "GET" }',
  ],
  "routines DELETE {routine}/": [ROUTINES, 'this.#call(this.item(id), { method: "DELETE" }'],
  "connectors GET ": [CONNECTORS, 'this.#call(this.#base, { method: "GET" }'],
  "connectors GET available/": [
    CONNECTORS,
    'this.#call(`${this.#base}available/`, { method: "GET", signal }',
  ],
  "mcp-apps POST ": [
    "src/mcp_apps/server_route.ts",
    'method: "POST",',
    "body: JSON.stringify(request),",
  ],
  "named-agents GET ": [
    NAMED_AGENTS,
    'this.#call(this.#url, { method: "GET", signal }, parseList)',
  ],
  "named-agents POST ": [NAMED_AGENTS, 'this.#write(this.#url, "POST", draft)'],
  "named-agents PUT {agent}/": [NAMED_AGENTS, 'this.#write(this.item(id), "PUT", draft)'],
  "named-agents PATCH {agent}/": [
    NAMED_AGENTS,
    'this.item(id),\n      "PATCH",\n      answerForIt ? { enabled, answerForIt } : { enabled },',
  ],
  [LIMITS]: [NAMED_AGENTS, 'this.#write(this.item(id), "PATCH", { limits })'],
  "agents GET ": ["src/agents/ag_ui_agents.ts", 'const url = readUrl(this, "data-agents-url");'],
  "inbox GET ": ["src/agents/ag_ui_agents.ts", 'const url = readUrl(this, "data-inbox-url");'],
  "answers GET answers/{answer}/?subject={subject}": [
    ANSWER,
    "`${this.#answerUrl()}?subject=${encodeURIComponent(this.#subject())}`",
    "answers/${encodeURIComponent(",
  ],
  "answers GET answers/{answer}/events/?subject={subject}&after=0": [
    ANSWER,
    "`${this.#answerUrl()}events/?subject=${subject}&after=0`",
  ],
  "widgets GET ": [SAVE, 'this.#options.request(this.#url, {\n        method: "GET",'],
  "widgets POST ": [SAVE, 'this.#options.request(this.#url, {\n        method: "POST",'],
  "widgets GET ?pinned=1": [
    WIDGET,
    'json(request, pinned ? `${all}?pinned=1` : all, { method: "GET", signal }, readList)',
  ],
  "widgets GET {widget}/": [
    WIDGET,
    'json(this.#request, this.#item, { method: "GET", signal }, readDetail)',
  ],
  "widgets DELETE {widget}/": [WIDGET, 'this.#item, { method: "DELETE", signal }'],
  "widgets PATCH {widget}/": [
    WIDGET,
    'const init = { method: "PATCH", headers, body: JSON.stringify({ scope }), signal };',
    "json(this.#request, this.#item, init, readScope)",
  ],
  "widgets PUT {widget}/pin/": [WIDGET, '`${this.#item}pin/`, { method: "PUT", signal }'],
  "widgets DELETE {widget}/pin/": [WIDGET, '`${this.#item}pin/`, { method: "DELETE", signal }'],
  "widgets POST {widget}/refresh/": [
    WIDGET,
    "this.#post(`${this.#item}refresh/`, {}, signal, readRefresh)",
  ],
  "widgets POST {widget}/actions/": [
    WIDGET,
    "this.#post(`${this.#item}actions/`, body, signal, readActed)",
  ],
};

const TASKS = "src/core/task_controls.ts";
const HISTORY = "src/ui/history/conversation_history.ts";

/** The keys of a type the component sends, held to that type by tsc. */
function keysOf<T>(keys: Record<keyof T, true>): readonly string[] {
  return Object.keys(keys);
}

/** The keys of the last object literal in a line of source, shorthand included. */
function literalKeys(line: string): readonly string[] {
  const inner = [...line.matchAll(/\{([^{}]*)\}/g)].at(-1)?.[1] ?? "";
  return inner.split(",").flatMap((part) => /^\s*(\w+)/.exec(part)?.[1] ?? []);
}

// A create adds `scope` only where the server offers a choice.
const SKILL_DRAFT = keysOf<Omit<EditorSkillDraft, "scope">>({
  name: true,
  description: true,
  body: true,
  userInvocable: true,
  modelInvocable: true,
});
const ROUTINE_DRAFT = keysOf<RoutineDraft>({
  name: true,
  prompt: true,
  schedule: true,
  timezone: true,
  enabled: true,
  preapprovedTools: true,
  confirmDestructive: true,
});
const NAMED_AGENT_DRAFT = keysOf<NamedAgentDraft>({
  name: true,
  description: true,
  instructions: true,
});
const NAMED_AGENT_LIMITS = keysOf<NamedAgentLimitsDraft>({
  runUsd: true,
  dayUsd: true,
  ownTools: true,
});
// What @ag-ui/client posts for a checkpoint's resume or fork: the input less its optional keys.
const RUN_INPUT = keysOf<Omit<RunAgentInput, "protocolVersion" | "parentRunId" | "resume">>({
  threadId: true,
  runId: true,
  state: true,
  messages: true,
  tools: true,
  context: true,
  forwardedProps: true,
});
const RESUMED = "await this.#sendResumed(index.resumeUrl(runId), content, mentions, hold);";
const FORKED = "await this.#openFork(index.forkUrl(runId));";

// Each JSON body: where the component sends it, and its keys, read off that line when not given.
const BODIES: Record<string, readonly [string, string, (readonly string[])?]> = {
  "thread-runs POST {thread}/tasks/{task}/steer/": [TASKS, "return { message: action.message };"],
  "thread-runs POST {thread}/tasks/{task}/answer/": [
    TASKS,
    "return { question_id: action.questionId, answer: action.answer };",
  ],
  "thread-runs POST {thread}/tasks/{task}/cancel/": [TASKS, "return { force: action.force };"],
  "runs POST ../resume/{run}/": [HISTORY, RESUMED, RUN_INPUT],
  "runs POST ../fork/{run}/": [HISTORY, FORKED, RUN_INPUT],
  "threads PATCH {thread}/": [STORE, 'this.#mutate(threadId, "PATCH", { title })'],
  "skill-editor POST ": [SKILL_EDITOR, 'this.#write(this.#url, "POST", draft)', SKILL_DRAFT],
  "skill-editor PUT {skill}/": [
    SKILL_EDITOR,
    'this.#write(this.item(id), "PUT", draft)',
    SKILL_DRAFT,
  ],
  "skill-editor PATCH {skill}/": [SKILL_EDITOR, 'this.#write(this.item(id), "PATCH", { enabled })'],
  [MOVE]: [SKILL_EDITOR, 'this.#write(this.item(id), "PATCH", { scope })'],
  "routines POST ": [
    ROUTINES,
    'this.#write(this.#url, "POST", draft, parseRoutine)',
    ROUTINE_DRAFT,
  ],
  "routines PUT {routine}/": [
    ROUTINES,
    'this.#write(this.item(id), "PUT", draft, parseRoutine)',
    ROUTINE_DRAFT,
  ],
  "routines PATCH {routine}/": [
    ROUTINES,
    'this.#write(this.item(id), "PATCH", { enabled }, parseRoutine)',
  ],
  "routines POST {routine}/run/": [ROUTINES, 'this.#write(`${this.item(id)}run/`, "POST", {}'],
  "named-agents POST ": [NAMED_AGENTS, 'this.#write(this.#url, "POST", draft)', NAMED_AGENT_DRAFT],
  "named-agents PUT {agent}/": [
    NAMED_AGENTS,
    'this.#write(this.item(id), "PUT", draft)',
    NAMED_AGENT_DRAFT,
  ],
  "named-agents PATCH {agent}/": [
    NAMED_AGENTS,
    "answerForIt ? { enabled, answerForIt } : { enabled },",
  ],
  [LIMITS]: [NAMED_AGENTS, 'this.#write(this.item(id), "PATCH", { limits })'],
  "mcp-apps POST ": [
    "src/mcp_apps/server_route.ts",
    "body: JSON.stringify(request),",
    keysOf<McpAppsRouteRequest>({ serverId: true, method: true, params: true }),
  ],
  "widgets POST ": [
    SAVE,
    "const answer = await this.#post({",
    ["threadId", "messageId", "title", "scope", "mode", "timezone"],
  ],
  "widgets PATCH {widget}/": [WIDGET, "body: JSON.stringify({ scope }), signal };", ["scope"]],
  "widgets POST {widget}/refresh/": [
    WIDGET,
    "this.#post(`${this.#item}refresh/`, {}, signal, readRefresh)",
  ],
  "widgets POST {widget}/actions/": [
    WIDGET,
    "const body = consent === null ? action : { ...action, consent };",
    keysOf<Omit<UserAction, "userMessage">>({
      name: true,
      surfaceId: true,
      sourceComponentId: true,
      timestamp: true,
      context: true,
    }),
  ],
};

// biome-ignore-end lint/suspicious/noTemplateCurlyInString: the source text ends here

// Each write the component sends with no body, where it sends it.
const BARE: Record<string, readonly [string, string]> = {
  "thread-runs POST {thread}/cancel/": [
    "src/core/detached_runs.ts",
    'fetch(url, withCredentials({ method: "POST", headers }, this.#credentials()))',
  ],
  "thread-runs POST {thread}/delegations/{delegation}/stop/": [
    TASKS,
    // biome-ignore lint/suspicious/noTemplateCurlyInString: source text, matched as written.
    "`/delegations/${encodeURIComponent(delegationId)}/stop/`, {})",
  ],
  "threads POST {thread}/read/": [STORE, 'this.#mutate(threadId, "POST", undefined, "read/")'],
  "threads DELETE {thread}/": [STORE, 'this.#mutate(threadId, "DELETE")'],
  "routines DELETE {routine}/": [ROUTINES, '{ method: "DELETE" }, () => true'],
  "widgets DELETE {widget}/": [WIDGET, 'this.#item, { method: "DELETE", signal }'],
  "widgets PUT {widget}/pin/": [WIDGET, 'pin/`, { method: "PUT", signal }'],
  "widgets DELETE {widget}/pin/": [WIDGET, 'pin/`, { method: "DELETE", signal }'],
};

// The drafts' values, held to the schema's draft as the keys are held to the component.
const DRAFTS: Record<string, string> = {
  "skill-editor POST ": "skill-editor.schema.json",
  "skill-editor PUT {skill}/": "skill-editor.schema.json",
  "routines POST ": "routines.schema.json",
  "routines PUT {routine}/": "routines.schema.json",
  "named-agents POST ": "named-agents.schema.json",
  "named-agents PUT {agent}/": "named-agents.schema.json",
};

describe("the route map", () => {
  const surfaces = Object.entries(MAP.surfaces);
  const routes = new Map<string, Route>(
    surfaces
      .flatMap(([name, surface]) =>
        surface.routes.map((route) => [keyOf(name, route), route] as const),
      )
      .filter(([key]) => !AHEAD.has(key)),
  );

  it("names each surface's level as the contract index does", () => {
    const levels = Object.fromEntries(surfaces.map(([name, surface]) => [name, surface.level]));
    expect(levels).toEqual({
      capabilities: null,
      run: 0,
      "thread-runs": 2,
      threads: 1,
      runs: 2,
      attachments: 3,
      transcribe: 3,
      tools: 3,
      skills: 3,
      "skill-editor": 4,
      routines: 4,
      connectors: 4,
      "mcp-apps": 4,
      agents: null,
      inbox: null,
      answers: null,
      widgets: null,
      mentions: null,
      "named-agents": null,
    });
  });

  it("pins every gate to where the component reads it", () => {
    const gates = new Set(surfaces.map(([, surface]) => surface.gate));
    expect(Object.keys(GATES).sort()).toEqual([...gates].sort());
    for (const [gate, [file, text]] of Object.entries(GATES)) {
      expect(readFileSync(file, "utf8"), gate).toContain(text);
    }
  });

  it("pins every route to the component's request, and nothing it does not send", () => {
    expect(Object.keys(ROUTES).sort()).toEqual([...routes.keys()].sort());
    for (const [key, [file, ...texts]] of Object.entries(ROUTES)) {
      const source = readFileSync(file, "utf8");
      for (const text of texts) {
        expect(source, key).toContain(text);
      }
    }
  });

  it("sends each JSON body the keys the component sends", () => {
    const withJson = [...routes].filter(([, route]) => route.request?.json !== undefined);
    expect(Object.keys(BODIES).sort()).toEqual(withJson.map(([key]) => key).sort());
    for (const [key, [file, line, keys = literalKeys(line)]] of Object.entries(BODIES)) {
      expect(readFileSync(file, "utf8"), key).toContain(line);
      const sent = Object.keys(routes.get(key)?.request?.json as object);
      expect([...sent].sort(), key).toEqual([...keys].sort());
    }
  });

  it("sends a named agent's limits the keys the component sends", () => {
    const sent = routes.get(LIMITS)?.request?.json as { readonly limits: object } | undefined;
    expect(Object.keys(sent?.limits ?? {}).sort()).toEqual([...NAMED_AGENT_LIMITS].sort());
  });

  it("sends no body where the component sends none", () => {
    const bare = [...routes].filter(
      ([, route]) => route.writes && route.request?.json === undefined && !route.request?.multipart,
    );
    expect(Object.keys(BARE).sort()).toEqual(bare.map(([key]) => key).sort());
    for (const [key, [file, line]] of Object.entries(BARE)) {
      expect(readFileSync(file, "utf8"), key).toContain(line);
    }
  });

  it("sends drafts the schema's draft takes, and continuations AG-UI's run input", () => {
    for (const [key, schema] of Object.entries(DRAFTS)) {
      expect(validateBody(schema, "draft", routes.get(key)?.request?.json).errors, key).toEqual([]);
    }
    for (const key of ["runs POST ../resume/{run}/", "runs POST ../fork/{run}/"]) {
      const json = routes.get(key)?.request?.json;
      expect(RunAgentInputSchema.parse(json), key).toEqual(json);
      expect(routes.get(key)?.stream, key).toBe(true);
    }
  });

  it("holds the routes no element sends yet to routes the map has, beside the levels or optional", () => {
    for (const key of AHEAD) {
      const [name = ""] = key.split(" ");
      const surface = MAP.surfaces[name];
      const found = surface?.routes.filter((route) => keyOf(name, route) === key) ?? [];
      expect(found).toHaveLength(1);
      expect(surface?.level === null || found[0]?.optional === true, key).toBe(true);
    }
  });

  it("names a schema and $defs key that exist for each validated route", () => {
    for (const [name, surface] of surfaces) {
      for (const route of surface.routes.filter((each) => each.def !== null && each.def !== "")) {
        const schema = JSON.parse(readFileSync(`docs/contract/${surface.schema}`, "utf8"));
        expect(schema.$defs, `${name} ${route.path}`).toHaveProperty(route.def as string);
      }
    }
  });
});

describe("check-contract over the route map", () => {
  let root = "";
  const files = [
    "docs/contract/index.md",
    "docs/contract/versions.json",
    "docs/contract/surfaces.json",
    "docs/contract/threads.schema.json",
    "src/core/capabilities_document.ts",
  ];

  afterEach(() => rmSync(root, { recursive: true, force: true }));

  function run(...args: string[]) {
    const done = spawnSync("python3", ["scripts/check-contract", "--root", root, ...args], {
      encoding: "utf8",
    });
    return { code: done.status, stderr: done.stderr };
  }

  function edit(relative: string, change: (text: string) => string): void {
    const path = join(root, relative);
    writeFileSync(path, change(readFileSync(path, "utf8")));
  }

  function setUp(): string {
    root = mkdtempSync(join(tmpdir(), "route-map-"));
    for (const relative of files) {
      mkdirSync(join(root, relative, ".."), { recursive: true });
      cpSync(relative, join(root, relative));
    }
    run("--write");
    const base = join(root, "base.json");
    cpSync(join(root, "docs/contract/versions.json"), base);
    return base;
  }

  it("passes the repository's map, and fails one changed without --write", () => {
    expect(spawnSync("python3", ["scripts/check-contract"]).status).toBe(0);
    setUp();
    expect(run()).toEqual({ code: 0, stderr: "" });
    edit("docs/contract/surfaces.json", (text) =>
      text.replace('"rows": "/threads"', '"rows": "/x"'),
    );
    expect(run().stderr).toContain("does not match docs/contract/surfaces.json");
  });

  it("needs a contractVersion bump for a changed route, as for a schema", () => {
    const base = setUp();
    edit("docs/contract/surfaces.json", (text) =>
      text.replace('"optional": true', '"optional": false'),
    );
    const refused = run("--write", "--base-file", base);
    expect(refused.code).toBe(1);
    expect(refused.stderr).toContain("without a contractVersion bump: surfaces.json");
    for (const [relative, from, to] of [
      ["src/core/capabilities_document.ts", "CONTRACT_VERSION = 1;", "CONTRACT_VERSION = 2;"],
      ["docs/contract/index.md", "version is **1**", "version is **2**"],
      ["docs/contract/surfaces.json", '"contractVersion": 1', '"contractVersion": 2'],
    ] as const) {
      edit(relative, (text) => text.replace(from, to));
    }
    expect(run("--write", "--base-file", base)).toEqual({ code: 0, stderr: "" });
  });

  it("refuses a map whose contractVersion is not the source's", () => {
    setUp();
    edit("docs/contract/surfaces.json", (text) =>
      text.replace('"contractVersion": 1', '"contractVersion": 2'),
    );
    expect(run("--write").stderr).toContain("surfaces.json says contractVersion 2");
  });
});
