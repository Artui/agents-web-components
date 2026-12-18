export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

/** A file part of a multipart request: the field it goes under and the bytes, as text. */
export interface MultipartPart {
  readonly field: string;
  readonly filename: string;
  readonly type: string;
  readonly content: string;
}

/**
 * What a route sends. `json` is sent as the body, its strings' `{name}` placeholders
 * filled like the path's; `multipart` sends one file. A write without either sends no body.
 */
export interface RouteRequest {
  readonly json?: unknown;
  readonly multipart?: MultipartPart;
  readonly headers?: Readonly<Record<string, string>>;
}

/**
 * One route of a surface, as `docs/contract/surfaces.json` lists it.
 *
 * - `path` is resolved against the gate URL (`new URL(path, gate)`), so `""` is the gate
 *   itself and `../resume/{run}/` its sibling; each `{name}` is filled from the run
 *   (`thread`, `run`), an earlier route's `capture`, or the config's `params`; `{uuid}`
 *   is a fresh UUID at each use. A route with a placeholder nothing filled is `skipped`.
 * - `def` is the `$defs` key in the surface's schema the answer must match; `null` checks
 *   the status alone (`""` validates against the whole schema).
 * - `writes` routes run only under `--writes`; `stream` routes answer an AG-UI event
 *   stream, checked as the run is.
 * - `optional` routes may answer 404 or 405 (`absent`); any other route fails on them.
 * - `status` lists the accepted statuses; any 2xx when omitted.
 * - `capture` names placeholders to fill from this answer, each a JSON pointer into it,
 *   unless already filled; `rows` points at the list whose emptiness is a warning.
 */
export interface Route {
  readonly method: HttpMethod;
  readonly path: string;
  readonly def: string | null;
  readonly writes: boolean;
  readonly optional?: boolean;
  readonly stream?: boolean;
  readonly status?: readonly number[];
  readonly request?: RouteRequest;
  readonly capture?: Readonly<Record<string, string>>;
  readonly rows?: string;
}

/**
 * One surface: the level it belongs to (`null` for the documents beside the levels),
 * the attribute that gates it (the kit's flag of the same name), its schema file under
 * `docs/contract/` (`null` for the run, which AG-UI's own schemas check), and its routes
 * in the order they are sent.
 */
export interface Surface {
  readonly level: number | null;
  readonly gate: string;
  readonly schema: string | null;
  readonly routes: readonly Route[];
}

/** `docs/contract/surfaces.json`. */
export interface RouteMap {
  readonly contractVersion: number;
  readonly surfaces: Readonly<Record<string, Surface>>;
}

/**
 * What `probe` is pointed at. `urls` is keyed by gate attribute (`endpoint`,
 * `data-threads-url`, ...), as the element's attributes are; `headers` go on every
 * request, and a `csrftoken` cookie among them is echoed as `X-CSRFToken` on writes.
 */
export interface ProbeConfig {
  readonly urls: Readonly<Record<string, string>>;
  readonly headers?: Readonly<Record<string, string>>;
  readonly params?: Readonly<Record<string, string>>;
  readonly run?: boolean;
  readonly writes?: boolean;
  readonly fetch?: typeof fetch;
}

/** A failed validation: the schema pointer checked and each error, as text. */
export interface Validation {
  readonly ok: boolean;
  readonly pointer: string;
  readonly errors: readonly string[];
}

export type RouteState = "pass" | "fail" | "absent" | "skipped";

/**
 * One route's outcome. `reason` says why a route was skipped or failed without a body. A probe's
 * second check of a route reports under its path and a label in parentheses.
 */
export interface RouteResult {
  readonly surface: string;
  readonly method: HttpMethod;
  readonly path: string;
  readonly state: RouteState;
  readonly url?: string;
  readonly status?: number;
  readonly pointer?: string;
  readonly errors: readonly string[];
  readonly warnings: readonly string[];
  readonly reason?: string;
}

/**
 * A surface's outcome: `fail` on any failed route, `pass` when a route passed and none
 * failed, `skipped` when none ran, `unconfigured` without its gate, `untested` for the
 * run under `--no-run`.
 */
export type SurfaceState = "pass" | "fail" | "skipped" | "unconfigured" | "untested";

export interface SurfaceResult {
  readonly name: string;
  readonly level: number | null;
  readonly state: SurfaceState;
  readonly routes: readonly RouteResult[];
  readonly warnings: readonly string[];
  readonly errors: readonly string[];
}

/**
 * The whole run. `level` is the highest N whose surfaces at N and below all pass, or
 * `null` when level 0 did not; `ok` is false on any failure.
 */
export interface ProbeReport {
  readonly contractVersion: number;
  readonly level: number | null;
  readonly ok: boolean;
  readonly surfaces: readonly SurfaceResult[];
  readonly warnings: readonly string[];
  readonly errors: readonly string[];
}

/** An answer as read off the wire: the body parsed as JSON when it is JSON; `asked` and `askedRun` are the `threadId` and `runId` the request carried. */
export interface Answer {
  readonly asked?: string;
  readonly askedRun?: string;
  readonly url: string;
  readonly status: number;
  readonly contentType: string;
  readonly text: string;
  readonly body: unknown;
}

/**
 * What a probe is handed for one configured surface. `vars` holds the placeholders filled
 * so far and is shared across surfaces, so a probe may add to it. `send` makes the
 * route's request; `check` turns an answer into the route's result as the default probe
 * does; `route` does both, honouring `writes`, `optional` and the placeholders, and reads the
 * answer with `judge` in place of `check` when a probe gives one.
 */
export interface ProbeContext {
  readonly name: string;
  readonly surface: Surface;
  readonly gate: string;
  readonly vars: Map<string, string>;
  readonly writes: boolean;
  send(route: Route, request?: RouteRequest): Promise<Answer>;
  check(route: Route, answer: Answer): Promise<RouteResult>;
  route(route: Route, judge?: ProbeContext["check"]): Promise<RouteResult>;
}

/**
 * A surface's probe: the results of its routes, one per route it reports. A surface with
 * no probe in the registry gets the default, which runs `ctx.route` over every route.
 */
export type Probe = (ctx: ProbeContext) => Promise<readonly RouteResult[]>;

export type ProbeRegistry = Readonly<Record<string, Probe>>;
