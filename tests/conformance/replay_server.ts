import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import type { HttpMethod, RouteMap } from "../../src/conformance/types.js";
import { pageExamples } from "./widget_examples.js";

const FIXTURES = new URL("../fixtures/", import.meta.url);
const MAP_FILE = new URL("../../docs/contract/surfaces.json", import.meta.url);

/** A recorded answer: a JSON body, or a string sent as it is (an SSE stream, raw JSON text). */
export interface Recorded {
  readonly status: number;
  readonly body?: unknown;
  readonly contentType?: string;
}

/** An answer chosen by the request itself, as a route whose answer depends on its body or path. */
export type Responder = (request: ReceivedRequest) => Recorded;

/** `<surface> <METHOD> <path template>`, the route's identity in the map. */
export type RouteKey = string;

export interface ReceivedRequest {
  readonly method: string;
  readonly path: string;
  readonly headers: Readonly<Record<string, string | string[] | undefined>>;
  readonly body: string;
}

export interface Replay {
  /** The server's origin, `http://127.0.0.1:<port>`. */
  readonly url: string;
  /** Every gate attribute with a recorded route, mapped to its URL on this server. */
  readonly urls: Record<string, string>;
  /** Placeholder values the recordings need (`answer`, `subject`, `server`, `uri`). */
  readonly params: Record<string, string>;
  /** Every request received, in order. */
  readonly requests: ReceivedRequest[];
  /** The thread id the run's POST carried, which its recorded stream was answered with. */
  thread(): string;
  /** The run id the run's POST carried, which its recorded stream was answered with. */
  run(): string;
  /** Replace or add one route's answer while the server runs. */
  set(key: RouteKey, answer: Recorded | Responder | undefined): void;
  close(): Promise<void>;
}

/** Where each gate is mounted: the run beside its runs index, so `../resume/` lands beside it. */
const MOUNTS: Readonly<Record<string, string>> = {
  endpoint: "/agent/",
  "data-runs-url": "/agent/runs/",
  "data-threads-url": "/agent/threads/",
  "data-capabilities-url": "/capabilities/",
  "data-attachments-url": "/attachments/",
  "data-transcribe-url": "/transcribe/",
  "data-tools-url": "/tools/",
  "data-skills-url": "/skills/",
  "data-skill-editor-url": "/skill-editor/",
  "data-routines-url": "/routines/",
  "data-connectors-url": "/connectors/",
  "data-mcp-apps-url": "/mcp-apps/",
  "data-agents-url": "/agents/",
  "data-inbox-url": "/inbox/",
  "data-widgets-url": "/widgets/",
  "data-mentions-url": "/mentions/",
  "data-named-agents-url": "/named-agents/",
  src: "/answer/",
};

export function routeMap(): RouteMap {
  return JSON.parse(readFileSync(MAP_FILE, "utf8")) as RouteMap;
}

function fixture(name: string): Record<string, unknown> {
  return JSON.parse(readFileSync(new URL(name, FIXTURES), "utf8")) as Record<string, unknown>;
}

function answer(value: unknown): Recorded {
  const recorded = value as { status: number; body?: unknown; content_type?: string };
  const out: Recorded = { status: recorded.status, body: recorded.body };
  return recorded.content_type === undefined ? out : { ...out, contentType: recorded.content_type };
}

function answers(name: string): Record<string, unknown> {
  return fixture(name)["answers"] as Record<string, unknown>;
}

/** One of django-ag-ui's recorded run streams (`recorded_ag_ui_runs.json`), as it answered. */
export function recordedRun(name: string): Recorded {
  const runs = fixture("recorded_ag_ui_runs.json");
  const frames = (runs["runs"] as Record<string, readonly string[]>)[name];
  if (frames === undefined) {
    throw new Error(`no recorded run ${name}`);
  }
  return { status: 200, contentType: String(runs["contentType"]), body: frames.join("") };
}

/** django-ag-ui's recordings (`scripts/record_*.py`), each at the route it answers. */
export function djangoAgUiRecordings(): Map<RouteKey, Recorded> {
  const threads = fixture("thread_status.json");
  const detached = fixture("detached_runs.json");
  const tasks = fixture("task_routes.json");
  const directory = fixture("agents_directory.json");
  const answer_ = fixture("answers.json");
  const capabilities = fixture("capabilities.json")["documents"] as Record<string, unknown>;
  const runIndex = fixture("run_index.json");
  const skillEditor = answers("skill_editor.json");
  const routines = answers("routines.json");
  const connectors = answers("connectors.json");
  return new Map<RouteKey, Recorded>([
    ["capabilities GET ", answer(capabilities["members"])],
    ["run POST ", recordedRun("ordinary")],
    ["thread-runs GET {thread}/events/?after=0&limit=1", answer(detached["probeIdle"])],
    ["thread-runs POST {thread}/cancel/", answer(detached["cancelAccepted"])],
    ["thread-runs POST {thread}/tasks/{task}/steer/", answer(tasks["steered"])],
    ["thread-runs POST {thread}/tasks/{task}/answer/", answer(tasks["answered"])],
    ["thread-runs POST {thread}/tasks/{task}/cancel/", answer(tasks["cancelForced"])],
    ["threads GET ", answer(threads["listed"])],
    ["threads GET {thread}/", answer(threads["detail"])],
    ["threads PATCH {thread}/", answer(threads["rename"])],
    ["threads POST {thread}/read/", answer(threads["markRead"])],
    ["threads DELETE {thread}/", answer(threads["delete"])],
    ["runs GET ", answer(runIndex["listed"])],
    ["attachments POST ", answer(answers("attachments.json")["uploaded"])],
    ["transcribe POST ", answer(answers("transcribe.json")["transcribed"])],
    ["tools GET ", answer(answers("tools.json")["catalog"])],
    ["skills GET ", answer(answers("skills.json")["catalog"])],
    ["skill-editor GET ", answer(skillEditor["list"])],
    ["skill-editor POST ", answer(skillEditor["created"])],
    ["skill-editor PUT {skill}/", answer(skillEditor["updated"])],
    ["skill-editor PATCH {skill}/", answer(skillEditor["disabled"])],
    ["routines GET ", answer(routines["list"])],
    ["routines POST ", answer(routines["created"])],
    ["routines PATCH {routine}/", answer(routines["paused"])],
    ["routines POST {routine}/run/", answer(routines["ranNow"])],
    ["routines GET {routine}/runs/", answer(routines["runsFinished"])],
    ["connectors GET ", answer(connectors["list"])],
    ["connectors GET available/", answer(connectors["available"])],
    ["mcp-apps POST ", answer(answers("mcp_apps_route.json")["resourcesRead"])],
    ["agents GET ", answer(directory["agents"])],
    ["inbox GET ", answer(directory["inbox"])],
    ["answers GET answers/{answer}/?subject={subject}", answer(answer_["getDone"])],
    [
      "answers GET answers/{answer}/events/?subject={subject}&after=0",
      answer(answer_["eventsReplay"]),
    ],
  ]);
}

/** go-services' recordings (`go_services_directory.json`): the agents directory and inbox. */
export function goServicesRecordings(): Map<RouteKey, Recorded> {
  const go = fixture("go_services_directory.json") as Record<string, { body: unknown }>;
  return new Map<RouteKey, Recorded>([
    ["agents GET ", { status: 200, body: go["agents"]?.body }],
    ["inbox GET ", { status: 200, body: go["inbox"]?.body }],
  ]);
}

/** A server for the widgets surface, answering the page's own examples, each at its route. */
export function widgetsRecordings(): Map<RouteKey, Recorded> {
  const example = (def: string) => {
    const found = pageExamples().find((each) => each.def === def);
    return found?.body;
  };
  const list = { status: 200, body: { widgets: [example("row")] } };
  return new Map<RouteKey, Recorded>([
    ["widgets GET ", list],
    ["widgets GET ?scope=personal", list],
    ["widgets GET ?pinned=1", list],
    ["widgets POST ", { status: 201, body: example("saved") }],
    ["widgets GET {widget}/", { status: 200, body: example("detail") }],
    ["widgets PUT {widget}/pin/", { status: 204 }],
    ["widgets POST {widget}/refresh/", { status: 200, body: example("refresh") }],
    ["widgets POST {widget}/actions/", { status: 200, body: example("actioned") }],
    ["widgets DELETE {widget}/pin/", { status: 204 }],
    ["widgets DELETE {widget}/", { status: 204 }],
  ]);
}

/** Answers `held` to a body posted to `thread`, and `otherwise` to a body naming any other. */
export function byThread(
  thread: string | (() => string),
  held: Recorded,
  otherwise: Recorded,
): Responder {
  return (request) => {
    const id = typeof thread === "function" ? thread() : thread;
    return (JSON.parse(request.body) as { threadId?: string }).threadId === id ? held : otherwise;
  };
}

/** A deep copy of one recorded body, changed by `change`, for a falsifying test. */
export function mutated(recorded: Recorded | undefined, change: (body: never) => void): Recorded {
  if (recorded === undefined) {
    throw new Error("no such recording");
  }
  const body = structuredClone(recorded.body);
  change(body as never);
  return { ...recorded, body };
}

const MARK = "__placeholder__";

function pattern(origin: string, gate: string, path: string): RegExp {
  const marked = path.split("?")[0]?.replace(/\{[a-z]+\}/g, MARK) ?? "";
  const pathname = new URL(marked, `${origin}${MOUNTS[gate]}`).pathname;
  const escaped = pathname.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^${escaped.split(MARK).join("[^/]+")}$`);
}

/** The thread the recordings name, which a server echoing the run's posted thread would not. */
const RECORDED_THREAD = "thread-recorded";

/** A recorded run stream answered with the thread and run ids the request posted, as a server echoes them. */
function echoed(recorded: Recorded | undefined, request: string): Recorded | undefined {
  const { threadId, runId } = JSON.parse(request || "{}") as {
    threadId?: unknown;
    runId?: unknown;
  };
  if (recorded === undefined || typeof recorded.body !== "string" || typeof threadId !== "string") {
    return recorded;
  }
  const thread = recorded.body.split(RECORDED_THREAD).join(threadId);
  // Only the recordings' own `run-` ids are rewritten: a test's own run id is left as it wrote it.
  const body =
    typeof runId === "string"
      ? thread.replace(/"runId":"run-[^"]*"/g, `"runId":"${runId}"`)
      : thread;
  return { ...recorded, body };
}

function send(response: ServerResponse, recorded: Recorded): void {
  const text =
    typeof recorded.body === "string"
      ? recorded.body
      : recorded.body === undefined
        ? ""
        : JSON.stringify(recorded.body);
  const type =
    recorded.contentType ?? (typeof recorded.body === "string" ? "text/plain" : "application/json");
  response.writeHead(recorded.status, text === "" ? {} : { "content-type": type });
  response.end(text);
}

function read(request: IncomingMessage): Promise<string> {
  return new Promise((done) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => done(Buffer.concat(chunks).toString("utf8")));
  });
}

/**
 * Serve `recordings` at the map's routes on a free local port. A route the map has and
 * the recordings lack answers 404, as an unknown path does; a body is never made up.
 */
export async function startReplay(
  recordings: Map<RouteKey, Recorded | Responder>,
  map: RouteMap = routeMap(),
): Promise<Replay> {
  const table = new Map<RouteKey, Recorded | Responder>(recordings);
  const requests: ReceivedRequest[] = [];
  let origin = "";
  const routes = () =>
    Object.entries(map.surfaces).flatMap(([name, surface]) =>
      surface.routes.map((route) => ({
        key: `${name} ${route.method} ${route.path}`,
        method: route.method as HttpMethod,
        pattern: pattern(origin, surface.gate, route.path),
      })),
    );
  const server = createServer(async (request, response) => {
    const body = await read(request);
    const path = request.url ?? "/";
    const received = { method: request.method ?? "", path, headers: request.headers, body };
    requests.push(received);
    const pathname = path.split("?")[0] ?? "";
    const hit = routes().find(
      (route) =>
        route.method === request.method && route.pattern.test(pathname) && table.has(route.key),
    );
    const entry = hit === undefined ? undefined : table.get(hit.key);
    const recorded = typeof entry === "function" ? entry(received) : entry;
    const answered = hit?.key === "run POST " ? echoed(recorded, body) : recorded;
    send(response, answered ?? { status: 404, body: { error: "not recorded" } });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const surfaces = Object.entries(map.surfaces);
  const urls: Record<string, string> = {};
  for (const [name, surface] of surfaces) {
    if ([...table.keys()].some((key) => key.startsWith(`${name} `))) {
      urls[surface.gate] = `${origin}${MOUNTS[surface.gate]}`;
    }
  }
  const posted = (field: "threadId" | "runId"): string => {
    const run = requests.find((request) => request.method === "POST" && request.path === "/agent/");
    const id = (JSON.parse(run?.body ?? "{}") as Record<string, string | undefined>)[field];
    if (id === undefined) {
      throw new Error("the run was not posted");
    }
    return id;
  };
  return {
    url: origin,
    urls,
    params: {
      answer: "summary",
      subject: "event-42",
      server: "charts",
      uri: "ui://charts/bar.html",
    },
    requests,
    thread() {
      return posted("threadId");
    },
    run() {
      return posted("runId");
    },
    set(key, answered) {
      if (answered === undefined) {
        table.delete(key);
      } else {
        table.set(key, answered);
      }
    },
    close: () => new Promise<void>((done) => server.close(() => done())),
  };
}
