import { vi } from "vitest";
import connectorAnswers from "../fixtures/connectors.json";
import routineAnswers from "../fixtures/routines.json";
import skillAnswers from "../fixtures/skill_editor.json";

type Row = Record<string, unknown>;

/** The three editors' URLs on {@link EditorsServer}. */
export const EDITOR_URLS = { routines: "/r/", skills: "/s/", connectors: "/c/" } as const;

const ROUTINE = routineAnswers.answers.list.body.routines[0] as Row;
const SKILL = skillAnswers.answers.list.body.skills[0] as Row;
const CONNECTOR = connectorAnswers.answers.created.body as Row;

/** The routines, skills and connectors editors on a stubbed `fetch`, each keeping what is written to it. */
export class EditorsServer {
  readonly seen: string[] = [];
  readonly lists: Record<string, Row[]> = {
    "/r/": [
      { ...ROUTINE, id: "1", name: "Daily digest", lastThreadId: null },
      { ...ROUTINE, id: "2", name: "Weekly report", lastThreadId: null },
    ],
    "/s/": [
      { ...SKILL, id: "1", name: "daily-digest", scope: "personal", scopes: ["shared"] },
      { ...SKILL, id: "2", name: "weekly-report", enabled: false },
    ],
    "/c/": [
      { ...CONNECTOR, id: "1", name: "GitHub", enabled: false },
      { ...CONNECTOR, id: "2", name: "Linear", enabled: false },
    ],
  };
  /** What `runs/` answers for a routine. */
  readonly runs = new Map<string, unknown[]>();
  /** The status every request of a method gets in place of its answer; `0` for no answer. */
  readonly refuse = new Map<string, number>();
  /** Set to have the next requests of a method wait, answered in order by {@link release}. */
  readonly held = new Map<string, (() => void)[]>();

  install(): void {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (asked: string, init: RequestInit = {}) => {
        // Known by its path: only the skills are asked for the ones the person may only read.
        const input = asked.replace("?include=readonly", "");
        const method = init.method ?? "GET";
        this.seen.push(`${method} ${input}`);
        // Answered as of now: what is written while an answer is held is not in it.
        const answer = this.#answer(method, input, init, input !== asked);
        const held = this.held.get(method);
        if (held !== undefined && !input.endsWith("/runs/")) {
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
  release(method: string): void {
    this.held.get(method)?.shift()?.();
  }

  /** How many times the list at `base` was read. */
  reads(base: string): number {
    const url = base === EDITOR_URLS.connectors ? `${base}available/` : base;
    return this.seen.filter((one) => one === `GET ${url}`).length;
  }

  #answer(method: string, url: string, init: RequestInit, all: boolean): Response | null {
    const refused = this.refuse.get(method);
    if (refused !== undefined) {
      return refused === 0 ? null : json(refused, { error: "No." });
    }
    const base = url.slice(0, 3);
    const rows = this.lists[base] as Row[];
    const id = url.slice(3).split("/")[0] as string;
    const body = typeof init.body === "string" ? (JSON.parse(init.body) as Row) : {};
    if (url.endsWith("/runs/")) {
      return json(200, { runs: this.runs.get(id) ?? [] });
    }
    if (url.endsWith("/run/")) {
      return json(202, { threadId: "t-new" });
    }
    if (method === "GET") {
      const key = base === "/r/" ? "routines" : base === "/s/" ? "skills" : "connectors";
      const sent = all || base !== "/s/" ? rows : rows.filter((row) => row["editable"] !== false);
      return json(200, { [key]: sent, grantable: [], canDelete: true });
    }
    if (method === "DELETE" && url.endsWith("/authorize/")) {
      this.lists[base] = rows.map((row) =>
        row["id"] === id ? { ...row, authorized: false } : row,
      );
      return new Response(null, { status: 204 });
    }
    if (method === "DELETE") {
      this.lists[base] = rows.filter((row) => row["id"] !== id);
      return new Response(null, { status: 204 });
    }
    if (method === "POST") {
      const made = { ...(base === "/r/" ? ROUTINE : SKILL), ...body, id: "9" };
      this.lists[base] = [made, ...rows];
      return json(201, made);
    }
    const { preapprovedTools: _granted, ...written } = body;
    const next = { ...rows.find((row) => row["id"] === id), ...written };
    this.lists[base] = rows.map((row) => (row["id"] === id ? next : row));
    return json(200, next);
  }
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}
