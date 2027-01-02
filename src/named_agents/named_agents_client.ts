import { inTime } from "../core/utils.js";
import { parseNamedAgent } from "./parse_named_agent.js";
import type {
  NamedAgent,
  NamedAgentDraft,
  NamedAgentLimitsDraft,
  NamedAgentList,
  NamedAgentsRefusal,
  NamedAgentsResult,
  NamedAgentsViewHost,
  NamedAgentTool,
} from "./types.js";

/** The statuses whose `error` is a sentence for the person; any other is a failure, in words of our own. */
const WORDED: readonly number[] = [400, 403, 404, 409, 415];

const NO_ANSWER: NamedAgentsRefusal = {
  ok: false,
  status: 0,
  message: null,
  field: null,
  code: null,
  params: {},
};

/** The calls of the named agents contract, over the element's own authenticated `request`. */
export class NamedAgentsClient {
  readonly #url: string;
  readonly #request: NamedAgentsViewHost["request"];

  constructor(url: string, request: NamedAgentsViewHost["request"]) {
    this.#url = url.endsWith("/") ? url : `${url}/`;
    this.#request = request;
  }

  /** Every named agent the caller may see. It gives up in time. */
  list(): Promise<NamedAgentsResult<NamedAgentList>> {
    return inTime<NamedAgentsResult<NamedAgentList>>(
      new AbortController().signal,
      (signal) => this.#call(this.#url, { method: "GET", signal }, parseList),
      NO_ANSWER,
    );
  }

  create(draft: NamedAgentDraft): Promise<NamedAgentsResult<NamedAgent>> {
    return this.#write(this.#url, "POST", draft);
  }

  /** Replace the three texts, and nothing else. */
  replace(id: string, draft: NamedAgentDraft): Promise<NamedAgentsResult<NamedAgent>> {
    return this.#write(this.item(id), "PUT", draft);
  }

  /** Turn an agent on or off; with `answerForIt` the caller becomes its steward if it has none. */
  setEnabled(
    id: string,
    enabled: boolean,
    answerForIt = false,
  ): Promise<NamedAgentsResult<NamedAgent>> {
    return this.#write(
      this.item(id),
      "PATCH",
      answerForIt ? { enabled, answerForIt } : { enabled },
    );
  }

  setLimits(id: string, limits: NamedAgentLimitsDraft): Promise<NamedAgentsResult<NamedAgent>> {
    return this.#write(this.item(id), "PATCH", { limits });
  }

  /** The address of one, which tells it from any other. */
  item(id: string): string {
    return `${this.#url}${encodeURIComponent(id)}/`;
  }

  #write(url: string, method: string, body: unknown): Promise<NamedAgentsResult<NamedAgent>> {
    const headers = { "Content-Type": "application/json" };
    return this.#call(url, { method, headers, body: JSON.stringify(body) }, parseNamedAgent);
  }

  async #call<T>(
    url: string,
    init: RequestInit,
    read: (body: unknown) => T | null,
  ): Promise<NamedAgentsResult<T>> {
    let response: Response;
    try {
      response = await this.#request(url, init);
    } catch {
      return NO_ANSWER;
    }
    const body: unknown = await response.json().catch(() => null);
    const value = response.ok ? read(body) : null;
    if (value !== null) {
      return { ok: true, value };
    }
    const { status } = response;
    const { error, field, code, params } = Object(body) as Record<string, unknown>;
    return {
      ok: false,
      status,
      message: WORDED.includes(status) ? text(error) : null,
      field: text(field),
      code: text(code),
      params: Object.fromEntries(
        Object.entries(Object(params) as Record<string, unknown>).filter(
          (param): param is [string, string | number] =>
            ["string", "number"].includes(typeof param[1]),
        ),
      ),
    };
  }
}

/** A string that says something, else `null`. */
function text(raw: unknown): string | null {
  return typeof raw === "string" && raw !== "" ? raw : null;
}

function parseList(body: unknown): NamedAgentList | null {
  const { agents, canCreate, grantable } = Object(body) as Record<string, unknown>;
  if (!Array.isArray(agents)) {
    return null;
  }
  return {
    agents: agents.map(parseNamedAgent).filter((agent) => agent !== null),
    canCreate: canCreate === true,
    grantable: Array.isArray(grantable) ? grantable.flatMap(parseTool) : [],
  };
}

function parseTool(raw: unknown): NamedAgentTool[] {
  const { name, destructive } = Object(raw) as Record<string, unknown>;
  return typeof name === "string" ? [{ name, destructive: destructive === true }] : [];
}
