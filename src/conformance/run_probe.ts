import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { verifyEvents } from "@ag-ui/client";
import type { BaseEvent } from "@ag-ui/core";
import { EventSchemas } from "@ag-ui/core/schemas";
import { from, lastValueFrom, toArray } from "rxjs";
import { agentsProbe } from "./probes/agents.js";
import { answersProbe } from "./probes/answers.js";
import { attachmentsProbe } from "./probes/attachments.js";
import { connectorsProbe } from "./probes/connectors.js";
import { mcpAppsProbe } from "./probes/mcp_apps.js";
import { mentionsProbe } from "./probes/mentions.js";
import { namedAgentsProbe } from "./probes/named_agents.js";
import { routinesProbe } from "./probes/routines.js";
import { runsProbe } from "./probes/runs.js";
import { skillEditorProbe } from "./probes/skill_editor.js";
import { skillsProbe } from "./probes/skills.js";
import { threadRunsProbe } from "./probes/thread_runs.js";
import { threadsProbe } from "./probes/threads.js";
import { toolsProbe } from "./probes/tools.js";
import { transcribeProbe } from "./probes/transcribe.js";
import { widgetsProbe } from "./probes/widgets.js";
import type {
  Answer,
  Probe,
  ProbeConfig,
  ProbeContext,
  ProbeRegistry,
  ProbeReport,
  Route,
  RouteMap,
  RouteResult,
  Surface,
  SurfaceResult,
  SurfaceState,
} from "./types.js";
import { readContract } from "./utils.js";
import { validateBody } from "./validate.js";

const PLACEHOLDER = /\{([a-z]+)\}/g;

const RUN_IDS = ["thread", "run"] as const;

/** The placeholder filled with a fresh UUID at each use, never from a value. */
const FRESH = "uuid";

/** Surfaces the chat reaches whatever its capabilities document declares, so omitting one hides nothing. */
export const UNDECLARED: ReadonlySet<string> = new Set(["mcp-apps"]);

/** The run's stream: every frame through AG-UI's schemas unchanged, then the client's own order check. */
async function checkStream(text: string): Promise<{ events: BaseEvent[]; errors: string[] }> {
  const events: BaseEvent[] = [];
  const chunks = text.replace(/\r\n/g, "\n").split("\n\n");
  for (const [index, chunk] of chunks.entries()) {
    const data = chunk
      .split("\n")
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice("data:".length).replace(/^ /, ""));
    if (data.length === 0) {
      continue;
    }
    let frame: unknown;
    try {
      frame = JSON.parse(data.join("\n"));
    } catch {
      return { events, errors: [`frame ${index + 1} is not JSON`] };
    }
    const parsed = EventSchemas.safeParse(frame);
    if (!parsed.success) {
      return {
        events,
        errors: [`frame ${index + 1} fails AG-UI's schema: ${parsed.error.message}`],
      };
    }
    if (!isDeepStrictEqual(parsed.data, frame)) {
      return { events, errors: [`frame ${index + 1} is changed by AG-UI's schema`] };
    }
    events.push(parsed.data as BaseEvent);
  }
  if (events.length === 0) {
    return { events, errors: ["the stream carries no event"] };
  }
  try {
    await lastValueFrom(from(events).pipe(verifyEvents(false), toArray()));
  } catch (error) {
    return { events, errors: [`the stream breaks AG-UI's event order: ${String(error)}`] };
  }
  return { events, errors: [] };
}

function pointerGet(body: unknown, pointer: string): unknown {
  return pointer
    .split("/")
    .slice(1)
    .map((part) => part.replace(/~1/g, "/").replace(/~0/g, "~"))
    .reduce<unknown>(
      (node, key) =>
        node !== null && typeof node === "object"
          ? (node as Record<string, unknown>)[key]
          : undefined,
      body,
    );
}

function unfilled(route: Route, vars: ReadonlyMap<string, string>): string[] {
  const text = `${route.path} ${JSON.stringify(route.request?.json ?? null)}`;
  return [...text.matchAll(PLACEHOLDER)]
    .map((match) => match[1] as string)
    .filter((name) => name !== FRESH && !vars.has(name));
}

/** The ids a write names that are not what the run started: the kit writes only to what it created. */
function foreign(
  route: Route,
  vars: ReadonlyMap<string, string>,
  owned: ReadonlyMap<string, string>,
): string[] {
  const text = `${route.path} ${JSON.stringify(route.request?.json ?? null)}`;
  const named = [...text.matchAll(PLACEHOLDER)].map((match) => match[1] as string);
  const theirs = (name: string) => !owned.has(name) || owned.get(name) !== vars.get(name);
  return route.writes ? RUN_IDS.filter((name) => named.includes(name) && theirs(name)) : [];
}

/** A write `send` refused, whatever the probe made of the refusal: it was never sent. */
function notSent(each: RouteResult, reason: string): RouteResult {
  const { surface, method, path } = each;
  return { surface, method, path, state: "skipped", reason, errors: [], warnings: [] };
}

function theirs(names: readonly string[], declined: ReadonlyMap<string, string>): string {
  const what = `a write to ${names.map((name) => `{${name}}`).join(", ")}, which the kit's own run did not start`;
  const why = [...new Set(names.flatMap((name) => declined.get(name) ?? []))];
  return why.length === 0 ? what : `${what}: ${why.join("; ")}`;
}

function fill(text: string, vars: ReadonlyMap<string, string>, encode: boolean): string {
  return text.replace(PLACEHOLDER, (whole, name: string) => {
    const value = name === FRESH ? randomUUID() : vars.get(name);
    if (value === undefined) {
      throw new Error(`no value for ${whole}`);
    }
    return encode ? encodeURIComponent(value) : value;
  });
}

function fillJson(value: unknown, vars: ReadonlyMap<string, string>): unknown {
  if (typeof value === "string") {
    return fill(value, vars, false);
  }
  if (Array.isArray(value)) {
    return value.map((item) => fillJson(item, vars));
  }
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, fillJson(item, vars)]),
    );
  }
  return value;
}

function csrfToken(headers: Readonly<Record<string, string>>): string | undefined {
  const cookie = Object.entries(headers).find(([name]) => name.toLowerCase() === "cookie")?.[1];
  return /(?:^|;\s*)csrftoken=([^;]+)/.exec(cookie ?? "")?.[1];
}

function parseBody(text: string, contentType: string): unknown {
  if (!contentType.includes("json")) {
    return undefined;
  }
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function result(
  name: string,
  route: Route,
  state: RouteResult["state"],
  extra: Partial<RouteResult>,
): RouteResult {
  return {
    surface: name,
    method: route.method,
    path: route.path,
    state,
    errors: [],
    warnings: [],
    ...extra,
  };
}

/** A request that threw before any answer: the route fails with what it threw. */
function thrown(name: string, route: Route, error: unknown): RouteResult {
  return result(name, route, "fail", {
    reason: error instanceof Error ? error.message : String(error),
  });
}

/** The run: one user message on a fresh thread, its stream checked, its ids kept for later routes. */
const runProbe: Probe = async (ctx) => {
  const route = ctx.surface.routes[0] as Route;
  const threadId = randomUUID();
  try {
    const answer = await ctx.send(route, {
      json: {
        threadId,
        runId: randomUUID(),
        messages: [{ id: randomUUID(), role: "user", content: "agui-conformance: say hello." }],
        tools: [],
        context: [],
        state: {},
        forwardedProps: {},
      },
    });
    return [await ctx.check(route, answer)];
  } catch (error) {
    return [thrown(ctx.name, route, error)];
  }
};

const defaultProbe: Probe = async (ctx) => {
  const results: RouteResult[] = [];
  for (const route of ctx.surface.routes) {
    results.push(await ctx.route(route));
  }
  return results;
};

/** Each surface's own probe; a surface not named here runs the default over its routes. */
const PROBES: ProbeRegistry = {
  run: runProbe,
  "thread-runs": threadRunsProbe,
  threads: threadsProbe,
  runs: runsProbe,
  attachments: attachmentsProbe,
  transcribe: transcribeProbe,
  tools: toolsProbe,
  skills: skillsProbe,
  "skill-editor": skillEditorProbe,
  routines: routinesProbe,
  connectors: connectorsProbe,
  "mcp-apps": mcpAppsProbe,
  agents: agentsProbe,
  answers: answersProbe,
  widgets: widgetsProbe,
  mentions: mentionsProbe,
  "named-agents": namedAgentsProbe,
};

function surfaceState(routes: readonly RouteResult[]): SurfaceState {
  if (routes.some((route) => route.state === "fail")) {
    return "fail";
  }
  return routes.some((route) => route.state === "pass") ? "pass" : "skipped";
}

function context(
  name: string,
  surface: Surface,
  gate: string,
  config: ProbeConfig,
  vars: Map<string, string>,
  owned: Map<string, string>,
  declined: Map<string, string>,
  refused: Map<string, string>,
): ProbeContext {
  const headers = config.headers ?? {};
  const csrf = csrfToken(headers);
  const fetcher = config.fetch ?? fetch;
  const writes = config.writes === true;
  const ctx: ProbeContext = {
    name,
    surface,
    gate,
    vars,
    writes,
    async send(route, request = route.request) {
      const others = foreign(route, vars, owned);
      if (others.length > 0) {
        const why = theirs(others, declined);
        refused.set(`${route.method} ${route.path}`, why);
        throw new Error(why);
      }
      const url = new URL(fill(route.path, vars, true), gate).href;
      const sent: Record<string, string> = {
        Accept: route.stream === true ? "text/event-stream" : "application/json",
        ...headers,
        ...request?.headers,
      };
      if (route.method !== "GET" && csrf !== undefined && !("X-CSRFToken" in sent)) {
        sent["X-CSRFToken"] = csrf;
      }
      const init: RequestInit = { method: route.method, headers: sent };
      if (request?.multipart !== undefined) {
        const part = request.multipart;
        const form = new FormData();
        form.append(part.field, new Blob([part.content], { type: part.type }), part.filename);
        init.body = form;
      } else if (request?.json !== undefined && route.method !== "GET") {
        sent["Content-Type"] = "application/json";
        init.body = JSON.stringify(fillJson(request.json, vars));
      }
      const response = await fetcher(url, init);
      const text = await response.text();
      const contentType = response.headers.get("content-type") ?? "";
      const posted = request?.json as { threadId?: unknown; runId?: unknown } | undefined;
      const asked = posted?.threadId;
      const askedRun = posted?.runId;
      return {
        ...(typeof asked === "string" ? { asked: fill(asked, vars, false) } : {}),
        ...(typeof askedRun === "string" ? { askedRun: fill(askedRun, vars, false) } : {}),
        url,
        status: response.status,
        contentType,
        text,
        body: parseBody(text, contentType),
      };
    },
    async check(route, answer) {
      const base = { url: answer.url, status: answer.status };
      if (route.optional === true && (answer.status === 404 || answer.status === 405)) {
        return result(name, route, "absent", base);
      }
      const accepted = route.status ?? [];
      const fine =
        accepted.length > 0
          ? accepted.includes(answer.status)
          : Math.floor(answer.status / 100) === 2;
      if (!fine) {
        return result(name, route, "fail", { ...base, reason: `answered ${answer.status}` });
      }
      if (route.stream === true) {
        const stream = await checkStream(answer.text);
        const started = stream.events.find((event) => event.type === "RUN_STARTED") as
          | { threadId: string; runId: string }
          | undefined;
        if (name === "run" && started !== undefined) {
          vars.set("thread", started.threadId);
          vars.set("run", started.runId);
          if (started.threadId === answer.asked) {
            owned.set("thread", started.threadId);
            if (started.runId === answer.askedRun) {
              owned.set("run", started.runId);
            } else {
              declined.set(
                "run",
                `the run was posted with runId ${answer.askedRun} and its stream named run ${started.runId}`,
              );
            }
          } else {
            const posted = `the run was posted on thread ${answer.asked}`;
            const why = `${posted} and its stream named thread ${started.threadId}`;
            declined.set("thread", why).set("run", why);
          }
        }
        return result(name, route, stream.errors.length > 0 ? "fail" : "pass", {
          ...base,
          errors: stream.errors,
        });
      }
      if (route.def === null || surface.schema === null) {
        return result(name, route, "pass", base);
      }
      if (answer.body === undefined) {
        return result(name, route, "fail", {
          ...base,
          reason: `answered ${answer.contentType || "no content type"}, not JSON`,
        });
      }
      const validation = validateBody(surface.schema, route.def, answer.body);
      if (!validation.ok) {
        return result(name, route, "fail", {
          ...base,
          pointer: validation.pointer,
          errors: validation.errors,
        });
      }
      for (const [placeholder, pointer] of Object.entries(route.capture ?? {})) {
        const value = pointerGet(answer.body, pointer);
        if (!vars.has(placeholder) && typeof value === "string") {
          vars.set(placeholder, value);
        }
      }
      const rows = route.rows === undefined ? undefined : pointerGet(answer.body, route.rows);
      const warnings =
        Array.isArray(rows) && rows.length === 0
          ? [`listed zero rows at "${route.rows}": nothing was checked`]
          : [];
      return result(name, route, "pass", { ...base, pointer: validation.pointer, warnings });
    },
    async route(route, judge = ctx.check) {
      if (route.writes && !writes) {
        return result(name, route, "skipped", { reason: "a write: run with --writes" });
      }
      const others = foreign(route, vars, owned);
      if (others.length > 0) {
        return result(name, route, "skipped", { reason: theirs(others, declined) });
      }
      const missing = unfilled(route, vars);
      if (missing.length > 0) {
        return result(name, route, "skipped", {
          reason: `no value for ${missing.map((each) => `{${each}}`).join(", ")}`,
        });
      }
      try {
        return await judge(route, await ctx.send(route));
      } catch (error) {
        return thrown(name, route, error);
      }
    },
  };
  return ctx;
}

/** The capabilities document against what was probed: a declared surface must pass, a configured one be declared. */
function crossCheck(
  document: unknown,
  surfaces: readonly SurfaceResult[],
  map: RouteMap,
): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  const declared = new Set(pointerGet(document, "/surfaces") as readonly string[]);
  const version = pointerGet(document, "/contractVersion") as number;
  if (version < map.contractVersion) {
    warnings.push(
      `the capabilities document declares contractVersion ${version}, below ${map.contractVersion}`,
    );
  }
  for (const each of surfaces) {
    if (each.level === null || each.level === 0) {
      continue;
    }
    if (declared.has(each.name) && each.state === "fail") {
      errors.push(`the capabilities document declares ${each.name}, which fails`);
    } else if (declared.has(each.name) && each.state === "unconfigured") {
      warnings.push(
        `the capabilities document declares ${each.name}, but no ${(map.surfaces[each.name] as Surface).gate} was given`,
      );
    } else if (
      !declared.has(each.name) &&
      each.state !== "unconfigured" &&
      !UNDECLARED.has(each.name)
    ) {
      warnings.push(
        `${each.name} is configured, but the capabilities document omits it: a chat with data-capabilities-url would not use it`,
      );
    }
  }
  return { errors, warnings };
}

function reachedLevel(surfaces: readonly SurfaceResult[]): number | null {
  const levels = [
    ...new Set(surfaces.flatMap((each) => (each.level === null ? [] : [each.level]))),
  ].sort();
  let reached: number | null = null;
  for (const level of levels) {
    if (!surfaces.filter((each) => each.level === level).every((each) => each.state === "pass")) {
      break;
    }
    reached = level;
  }
  return reached;
}

/**
 * Drive every configured surface of a server through the route map and validate each
 * answer against this release's contract schemas; `registry` names each surface's probe.
 */
export async function probe(
  config: ProbeConfig,
  registry: ProbeRegistry = PROBES,
  map: RouteMap = readContract("surfaces.json") as RouteMap,
): Promise<ProbeReport> {
  const vars = new Map(Object.entries(config.params ?? {}));
  vars.delete("forked");
  const owned = new Map<string, string>();
  const declined = new Map<string, string>();
  const surfaces: SurfaceResult[] = [];
  let document: unknown;
  for (const [name, surface] of Object.entries(map.surfaces)) {
    const gate = config.urls[surface.gate];
    const base = { name, level: surface.level, warnings: [], errors: [] };
    if (gate === undefined || gate === "") {
      surfaces.push({ ...base, state: "unconfigured", routes: [] });
      continue;
    }
    if (name === "run" && config.run === false) {
      surfaces.push({ ...base, state: "untested", routes: [] });
      continue;
    }
    const refused = new Map<string, string>();
    const ctx = context(name, surface, gate, config, vars, owned, declined, refused);
    let routes: readonly RouteResult[];
    if (name === "capabilities") {
      const answer = await ctx.send(surface.routes[0] as Route).catch((error: Error) => error);
      const checked =
        answer instanceof Error
          ? result(name, surface.routes[0] as Route, "fail", { reason: answer.message })
          : await ctx.check(surface.routes[0] as Route, answer);
      document = checked.state === "pass" ? (answer as Answer).body : undefined;
      routes = [checked];
    } else {
      routes = (await (registry[name] ?? defaultProbe)(ctx)).map((each) => {
        const reason = refused.get(`${each.method} ${each.path}`);
        return reason === undefined ? each : notSent(each, reason);
      });
    }
    surfaces.push({ ...base, state: surfaceState(routes), routes });
  }
  const checked =
    document === undefined ? { errors: [], warnings: [] } : crossCheck(document, surfaces, map);
  const failed = surfaces.some((each) => each.state === "fail");
  return {
    contractVersion: map.contractVersion,
    level: reachedLevel(surfaces),
    ok: !failed && checked.errors.length === 0,
    surfaces,
    warnings: checked.warnings,
    errors: checked.errors,
  };
}
