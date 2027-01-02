import { isObject } from "../a2ui/core/is_object.js";
import type { UserAction } from "../a2ui/core/user_action.js";
import { parseManaged } from "../core/managed.js";
import { roundsAnInteger } from "./rounds_an_integer.js";
import type {
  ClientCall,
  PathOutcome,
  WidgetActed,
  WidgetActedDetail,
  WidgetAnswer,
  WidgetConsent,
  WidgetDetail,
  WidgetRefresh,
  WidgetRow,
  WidgetScope,
} from "./types.js";
import { isDotSegment, withSlash } from "./utils.js";

/** The server's floor where a fetch states none it can be held to. */
const DEFAULT_FLOOR_SECONDS = 60;

const STATUSES: readonly unknown[] = ["ok", "refused", "unavailable", "failed", "client"];
const ENDED: readonly unknown[] = ["ok", "refused", "unavailable", "failed"];

type Send = (url: string, init: RequestInit) => Promise<Response>;

/**
 * The routes of one saved widget (`docs/contract/widgets.md`) under the
 * widgets URL, and the list of them. It never throws: a request that fails, is aborted or is
 * answered with another shape comes back as an answer with no body.
 */
export class WidgetClient {
  readonly #item: string;
  readonly #request: Send;

  constructor(url: string, id: string, request: Send) {
    this.#item = `${withSlash(url)}${encodeURIComponent(id)}/`;
    // Such an id names no widget: it is answered as not found, with nothing sent.
    this.#request = isDotSegment(id) ? async () => new Response(null, { status: 404 }) : request;
  }

  /** The widgets this viewer may see, in the server's order: `pinned`, only the ones they pinned. */
  static list(
    url: string,
    pinned: boolean,
    request: Send,
    signal: AbortSignal,
  ): Promise<WidgetAnswer<readonly WidgetRow[]>> {
    const all = withSlash(url);
    return json(request, pinned ? `${all}?pinned=1` : all, { method: "GET", signal }, readList);
  }

  fetch(signal: AbortSignal): Promise<WidgetAnswer<WidgetDetail>> {
    return json(this.#request, this.#item, { method: "GET", signal }, readDetail);
  }

  /** The first leg: the server reads each bound path again. */
  refresh(signal: AbortSignal): Promise<WidgetAnswer<WidgetRefresh>> {
    return this.#post(`${this.#item}refresh/`, {}, signal, readRefresh);
  }

  /** The second leg: the browser's results, without the ones it does not have. */
  finishRefresh(
    clientResults: Readonly<Record<string, unknown>>,
    signal: AbortSignal,
  ): Promise<WidgetAnswer<WidgetRefresh>> {
    return this.#post(`${this.#item}refresh/`, { clientResults }, signal, readRefresh);
  }

  /** Send `action`, with the token of the consent the viewer gave, if one was asked for. */
  act(
    action: UserAction,
    consent: string | null,
    signal: AbortSignal,
  ): Promise<WidgetAnswer<WidgetActed>> {
    const body = consent === null ? action : { ...action, consent };
    return this.#post(`${this.#item}actions/`, body, signal, readActed);
  }

  pin(signal: AbortSignal): Promise<WidgetAnswer<true>> {
    return answer(this.#request, `${this.#item}pin/`, { method: "PUT", signal }, accepted);
  }

  unpin(signal: AbortSignal): Promise<WidgetAnswer<true>> {
    return answer(this.#request, `${this.#item}pin/`, { method: "DELETE", signal }, accepted);
  }

  remove(signal: AbortSignal): Promise<WidgetAnswer<true>> {
    return answer(this.#request, this.#item, { method: "DELETE", signal }, accepted);
  }

  /** Share it, or take it back: the answer is the scope the server kept. */
  move(scope: WidgetScope, signal: AbortSignal): Promise<WidgetAnswer<WidgetScope>> {
    const headers = { "Content-Type": "application/json" };
    const init = { method: "PATCH", headers, body: JSON.stringify({ scope }), signal };
    return json(this.#request, this.#item, init, readScope);
  }

  #post<T>(
    url: string,
    body: object,
    signal: AbortSignal,
    read: (body: unknown, source: string) => T | null,
  ): Promise<WidgetAnswer<T>> {
    const headers = { "Content-Type": "application/json" };
    const init = { method: "POST", headers, body: JSON.stringify(body), signal };
    return json(this.#request, url, init, read);
  }
}

function json<T>(
  request: Send,
  url: string,
  init: RequestInit,
  read: (body: unknown, source: string) => T | null,
): Promise<WidgetAnswer<T>> {
  const headers = { Accept: "application/json", ...init.headers };
  return answer(request, url, { ...init, headers }, async (response) => {
    const source = await response.text();
    return read(JSON.parse(source), source);
  });
}

async function answer<T>(
  request: Send,
  url: string,
  init: RequestInit,
  read: (response: Response) => Promise<T | null>,
): Promise<WidgetAnswer<T>> {
  let status: number | null = null;
  try {
    const response = await request(url, init);
    status = response.status;
    const body = response.ok ? await read(response) : null;
    if (body !== null) {
      return { body };
    }
    const wait = response.headers.get("Retry-After") ?? "";
    const retryAfter = /^\d+$/.test(wait) ? Number(wait) : null;
    const refused = status === 400 ? readRefusal(await response.json()) : {};
    return { body: null, status, retryAfter, ...refused };
  } catch {
    return { body: null, status, retryAfter: null };
  }
}

/** Only a `204` is a kept pin or delete: any other success is no answer of the contract's. */
async function accepted(response: Response): Promise<true | null> {
  return response.status === 204 ? true : null;
}

function text(value: unknown): string | null {
  return typeof value === "string" && value !== "" ? value : null;
}

function readRefusal(body: unknown): { refusal?: string; reason?: string } {
  const said = isObject(body) ? body : {};
  const [refusal, reason] = [text(said["error"]), text(said["reason"])];
  return { ...(refusal === null ? {} : { refusal }), ...(reason === null ? {} : { reason }) };
}

function readScope(body: unknown): WidgetScope | null {
  const scope = isObject(body) ? body["scope"] : null;
  return scope === "personal" || scope === "shared" ? scope : null;
}

/** A row with no id, or one that is no path segment, names no widget; one named twice is drawn once. */
function readList(body: unknown): readonly WidgetRow[] | null {
  if (!isObject(body) || !Array.isArray(body["widgets"])) {
    return null;
  }
  const rows = new Map<string, WidgetRow>();
  for (const row of body["widgets"] as readonly unknown[]) {
    const id = isObject(row) ? text(row["id"]) : null;
    if (id !== null && !isDotSegment(id)) {
      const { title, scope, mode, scopes, deletable, shareRefused } = row as Record<
        string,
        unknown
      >;
      const managed = parseManaged((row as Record<string, unknown>)["managed"]);
      rows.set(id, {
        id,
        title: text(title) ?? id,
        shared: scope === "shared",
        snapshot: mode === "snapshot",
        scopes: Array.isArray(scopes) ? scopes : [],
        deletable: deletable !== false,
        shareRefused: text(shareRefused),
        ...(managed === null ? {} : { managed }),
      });
    }
  }
  return [...rows.values()];
}

function readDetail(body: unknown): WidgetDetail | null {
  if (!isObject(body) || !Array.isArray(body["operations"])) {
    return null;
  }
  const named = (key: string, name: string, binding: string): string[] =>
    (Array.isArray(body[key]) ? body[key] : []).flatMap((entry: unknown) =>
      isObject(entry) && entry["binding"] === binding && typeof entry[name] === "string"
        ? [entry[name]]
        : [],
    );
  const floor = body["minRefreshSeconds"];
  return {
    title: text(body["title"]) ?? "",
    shared: body["scope"] === "shared",
    // Only a widget that says it is live refreshes and acts.
    live: body["mode"] === "live",
    savedAt: text(body["savedAt"]),
    savedBy: text(body["savedBy"]),
    pinned: body["pinned"] === true,
    operations: body["operations"],
    bound: named("paths", "path", "bound"),
    frozen: named("paths", "path", "frozen"),
    unbound: named("actions", "name", "unbound"),
    minRefreshSeconds: typeof floor === "number" && floor >= 0 ? floor : DEFAULT_FLOOR_SECONDS,
    version: readVersion(body),
    managed: parseManaged(body["managed"]),
  };
}

function readRefresh(body: unknown): WidgetRefresh | null {
  if (!isObject(body) || !Array.isArray(body["paths"])) {
    return null;
  }
  const calls: readonly unknown[] = Array.isArray(body["clientCalls"]) ? body["clientCalls"] : [];
  return {
    outcomes: body["paths"].flatMap(readOutcome),
    calls: calls.filter(isCall),
    version: readVersion(body),
  };
}

function readVersion({ version }: Record<string, unknown>): number | null {
  return Number.isInteger(version) ? (version as number) : null;
}

/** An entry that names a path and no outcome this element knows reads as failed, so the path is emptied. */
function readOutcome(entry: unknown): PathOutcome[] {
  if (!isObject(entry) || typeof entry["path"] !== "string") {
    return [];
  }
  const path = entry["path"];
  const status = entry["status"];
  if (status === "ok" && "value" in entry) {
    return [{ path, status, value: entry["value"] }];
  }
  const known = status !== "ok" && STATUSES.includes(status);
  return [{ path, status: known ? (status as PathOutcome["status"]) : "failed" }];
}

function isCall(entry: unknown): entry is ClientCall {
  return (
    isObject(entry) &&
    typeof entry["id"] === "string" &&
    typeof entry["tool"] === "string" &&
    isObject(entry["args"])
  );
}

function readActed(body: unknown, source: string): WidgetActed | null {
  if (!isObject(body)) {
    return null;
  }
  const status = body["status"];
  if (status === "consent") {
    const consent = readConsent(body["consent"]);
    if (consent !== null && roundsAnInteger(source)) {
      return { status: "inexact" };
    }
    return consent === null ? null : { status, consent };
  }
  if (!ENDED.includes(status)) {
    return null;
  }
  return {
    status: status as WidgetActedDetail["status"],
    operations: Array.isArray(body["operations"]) ? body["operations"] : [],
  };
}

/** A consent that does not name its call in full is none: there is nothing to agree to. */
function readConsent(consent: unknown): WidgetConsent | null {
  if (!isObject(consent) || !isObject(consent["arguments"])) {
    return null;
  }
  const { token, tool } = consent;
  return typeof token === "string" && typeof tool === "string"
    ? { token, tool, arguments: consent["arguments"], prompt: text(consent["prompt"]) }
    : null;
}
