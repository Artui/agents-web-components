import type { AgentCapabilities } from "@ag-ui/core";

/**
 * The version of the server contract this chat is written against. A document
 * declaring a lower one (or none) still applies its surfaces, with one warning.
 */
const CONTRACT_VERSION = 1;

/** How long a read may take, its body included, before it counts as failed. */
const ANSWER_WITHIN_MS = 10_000;

/**
 * A capabilities document: the `AgentCapabilities` a directory entry carries,
 * plus the server contract's version and the names of the surfaces it serves.
 * Keys this type does not name are kept as the server sent them.
 */
export interface CapabilitiesDocument extends AgentCapabilities {
  /** The server contract version the server conforms to, an integer from 1. */
  readonly contractVersion?: number;
  /** The optional surfaces the server serves, by name (`threads`, `tools`, ...). */
  readonly surfaces?: readonly string[];
  /**
   * The most characters (code points) of context entry values the server shows
   * the agent in one run, summed over every entry.
   */
  readonly maxContextChars?: number;
}

/** One read of a capabilities document. */
export interface CapabilitiesRead {
  /** The document as served, or `null` when the read failed or was not an object. */
  readonly document: CapabilitiesDocument | null;
  /** The surface names it declares; empty at level 0. */
  readonly surfaces: ReadonlySet<string>;
  /** What is wrong with it, for the one console warning; `null` when nothing is. */
  readonly problem: string | null;
  /** The HTTP status it was answered with; `0` when no answer came. */
  readonly status: number;
}

/**
 * Read and parse the capabilities document at `url` through `request` (the
 * chat's authenticated `fetch`). Never rejects: a failed request, a non-2xx
 * answer, a body that is not a JSON object or one without a `surfaces` list
 * reads as level 0, an empty set of surfaces, with the reason in `problem`.
 * So does one still unanswered after ten seconds, which is let go of: what it
 * answers later is not read.
 */
export async function readCapabilitiesDocument(
  url: string,
  request: (url: string, init: RequestInit) => Promise<Response>,
): Promise<CapabilitiesRead> {
  const letGo = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<CapabilitiesRead>((resolve) => {
    timer = setTimeout(() => {
      resolve(levelZero(`did not answer within ${ANSWER_WITHIN_MS / 1000} seconds`, 0));
      letGo.abort();
    }, ANSWER_WITHIN_MS);
  });
  try {
    return await Promise.race([
      readDocument(url, (target) => request(target, { signal: letGo.signal })),
      late,
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function readDocument(
  url: string,
  request: (url: string) => Promise<Response>,
): Promise<CapabilitiesRead> {
  let body: unknown;
  let status = 0;
  try {
    const response = await request(url);
    ({ status } = response);
    if (!response.ok) {
      return levelZero(`answered ${status}`, status);
    }
    body = await response.json();
  } catch {
    return levelZero("could not be read as JSON", status);
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return levelZero("is not a JSON object", status);
  }
  const document = body as CapabilitiesDocument;
  const problems: string[] = [];
  const declared: unknown = document.surfaces;
  const surfaces = Array.isArray(declared)
    ? new Set(declared.filter((name): name is string => typeof name === "string"))
    : null;
  if (surfaces === null) {
    problems.push("declares no surfaces list, so every optional surface is hidden");
  }
  const version: unknown = document.contractVersion;
  if (!Number.isInteger(version) || (version as number) < CONTRACT_VERSION) {
    problems.push(
      `declares contractVersion ${JSON.stringify(version) ?? "(none)"}, below ${CONTRACT_VERSION}`,
    );
  }
  return {
    document,
    surfaces: surfaces ?? new Set(),
    problem: problems.length === 0 ? null : problems.join("; "),
    status,
  };
}

function levelZero(reason: string, status: number): CapabilitiesRead {
  return {
    document: null,
    surfaces: new Set(),
    problem: `${reason}, so every optional surface is hidden`,
    status,
  };
}
