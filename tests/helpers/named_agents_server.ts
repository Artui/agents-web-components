import { vi } from "vitest";
import { defineNamedAgents } from "../../src/named_agents/define_named_agents.js";
import recorded from "../fixtures/named_agents.json";
import routines from "../fixtures/routines.json";

type Row = Record<string, unknown>;

export const NAMED_AGENTS_URL = "/agent/named-agents/";
export const WORK_URL = "/agent/routines/";

/** The recorded editor's row: on, with an own tool, limits and every flag. */
export const WEEKLY = recorded.answers.listEditor.body.agents[0] as Row;
/** The recorded row of another person's agent: paused, unnamed, and only to be read. */
export const TRIAGE = recorded.answers.listEditor.body.agents[1] as Row;
export const READ_WEEKLY = recorded.answers.listReader.body.agents[0] as Row;
const GRANTABLE = recorded.answers.listEditor.body.grantable;

export interface NamedAgentsRequest {
  readonly method: string;
  readonly url: string;
  readonly body: unknown;
}

/** The recorded server's rows on a stubbed `fetch`, which keeps what is written to them. */
export class NamedAgentsServer {
  readonly seen: NamedAgentsRequest[] = [];
  list: Row = { agents: [WEEKLY, TRIAGE], canCreate: true, grantable: GRANTABLE };
  work: unknown = { routines: [], grantable: [] };
  /** What the next requests of a method get in place of their answer, in order; `null` for none. */
  readonly next = new Map<string, ([number, unknown] | null)[]>();
  /** Set to have the requests of a method wait for {@link release}. */
  readonly held = new Map<string, (() => void)[]>();

  install(): void {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: RequestInit = {}) => {
        const method = init.method ?? "GET";
        const body = typeof init.body === "string" ? JSON.parse(init.body) : undefined;
        this.seen.push({ method, url, body });
        // Answered as of now: what is written while an answer is held is not in it.
        const answer = this.#answer(method, url, body);
        const held = url.startsWith(WORK_URL) ? undefined : this.held.get(method);
        if (held !== undefined) {
          await new Promise<void>((resolve) => held.push(resolve));
        }
        if (answer === null) {
          throw new TypeError("Failed to fetch");
        }
        return answer;
      }),
    );
  }

  /** Let the oldest held request of `method` be answered. */
  async release(method: string): Promise<void> {
    this.held.get(method)?.shift()?.();
    await settle();
  }

  /** The bodies written, in order. */
  written(): NamedAgentsRequest[] {
    return this.seen.filter(({ method }) => method !== "GET");
  }

  reads(url = NAMED_AGENTS_URL): number {
    return this.seen.filter((one) => one.method === "GET" && one.url === url).length;
  }

  #answer(method: string, url: string, body: Row): Response | null {
    const next = url.startsWith(WORK_URL) ? undefined : this.next.get(method)?.shift();
    if (next !== undefined) {
      return next === null ? null : json(...next);
    }
    if (url.startsWith(WORK_URL)) {
      return this.work === null ? json(503, {}) : json(200, this.work);
    }
    const rows = this.list["agents"] as Row[];
    if (method === "GET") {
      return json(200, this.list);
    }
    if (method === "POST") {
      const made = { ...recorded.answers.created.body, ...body };
      this.list = { ...this.list, agents: [...rows, made] };
      return json(201, made);
    }
    const id = decodeURIComponent(url.split("/").at(-2) as string);
    const row = rows.find((each) => each["id"] === id) as Row;
    const limits = body["limits"] as Row | undefined;
    const written =
      method === "PUT"
        ? body
        : limits === undefined
          ? { state: body["enabled"] === true ? "on" : "off", pausedReason: "" }
          : {
              limits: { runUsd: limits["runUsd"], dayUsd: limits["dayUsd"] },
              ownTools: limits["ownTools"],
            };
    const answer = { ...row, ...written };
    this.list = { ...this.list, agents: rows.map((each) => (each === row ? answer : each)) };
    return json(200, answer);
  }
}

/** A routine that runs as `actor`. */
export function routineOf(actor: string, over: Row = {}): Row {
  const routine = routines.answers.list.body.routines[0] as Row;
  return { ...routine, id: `of-${actor}`, name: `Work of ${actor}`, actor, ...over };
}

export function json(status: number, body: unknown): Response {
  return new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
}

/** Let every answer already out be read and drawn. */
export async function settle(): Promise<void> {
  for (let i = 0; i < 4; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

/** What a test reads and presses in the view, of the element or of a chat's panel. */
export class NamedAgentsScreen {
  readonly root: ShadowRoot;

  constructor(readonly el: HTMLElement) {
    this.root = el.shadowRoot as ShadowRoot;
  }

  parts<T extends HTMLElement = HTMLElement>(name: string): T[] {
    return [...this.root.querySelectorAll<T>(`[part~="${name}"]`)];
  }

  part<T extends HTMLElement = HTMLElement>(name: string): T {
    const [found] = this.parts<T>(name);
    if (found === undefined) {
      throw new Error(`expected a part ${name}`);
    }
    return found;
  }

  /** The control with this part in the row of the agent `id`. */
  inRow(id: string, name: string): HTMLElement {
    return this.root.querySelector(`[data-row="${id}"] [part~="${name}"]`) as HTMLElement;
  }

  names(): (string | null)[] {
    return this.parts("named-agent-name").map((name) => name.textContent);
  }

  title(): string | null {
    return this.part("panel-view-title").textContent;
  }

  /** What the status line says. */
  said(): string | null {
    return this.part("panel-view-status").textContent;
  }

  /** The refusals on show. */
  errors(): (string | null)[] {
    return this.parts("editor-error")
      .filter((line) => !line.hidden)
      .map((line) => line.textContent);
  }

  input(key: string): HTMLInputElement {
    return this.root.querySelector(`#named-agent-${key}`) as HTMLInputElement;
  }

  async press(name: string, row?: string): Promise<void> {
    (row === undefined ? this.part(name) : this.inRow(row, name)).click();
    await settle();
  }

  async type(key: string, text: string): Promise<void> {
    const field = this.input(key);
    field.value = text;
    field.dispatchEvent(new Event("input", { bubbles: true }));
    await settle();
  }

  focused(): string | null {
    return this.root.activeElement?.getAttribute("part") ?? null;
  }
}

/** `<ag-ui-named-agents>` on the page with its list read. */
export async function mountNamedAgents(
  attributes: Readonly<Record<string, string>> = {},
): Promise<NamedAgentsScreen> {
  defineNamedAgents();
  const el = document.createElement("ag-ui-named-agents");
  for (const [name, value] of Object.entries({
    "data-named-agents-url": NAMED_AGENTS_URL,
    ...attributes,
  })) {
    el.setAttribute(name, value);
  }
  document.body.append(el);
  await settle();
  return new NamedAgentsScreen(el);
}
