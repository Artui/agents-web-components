import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG, THREAD_EVENT } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { createHttpAgent } from "../src/core/create_http_agent.js";
import { defineChat } from "../src/core/define_chat.js";
import { DEFAULT_UI_STRINGS } from "../src/ui/ui_strings.js";

defineChat();

const TOO_LONG = "thread_id is 300 characters; the limit is 255.";

function shadow(el: AgUiChat): ShadowRoot {
  if (el.shadowRoot === null) {
    throw new Error("expected a shadow root");
  }
  return el.shadowRoot;
}

function sse(events: readonly Record<string, unknown>[]): Response {
  const body = events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("");
  return new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } });
}

/** Answer every run POST with `respond()`, and the history reads with an empty list. */
function stubRuns(respond: () => Response): void {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) =>
      init?.body === undefined
        ? new Response(JSON.stringify({ runs: [] }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        : respond(),
    ),
  );
}

/** A run that fails with `RUN_ERROR`, carrying `extra` (its code, when there is one). */
function failingRun(message: string, extra: Record<string, unknown> = {}): () => Response {
  return () =>
    sse([
      { type: "RUN_STARTED", threadId: "t1", runId: "r1" },
      { type: "RUN_ERROR", message, ...extra },
    ]);
}

/** Mount with the element's own `HttpAgent`, so the event crosses 1.0's schema. */
function mountReal(attrs: Record<string, string> = {}): AgUiChat {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("data-start-open", "");
  for (const [key, value] of Object.entries(attrs)) {
    el.setAttribute(key, value);
  }
  document.body.appendChild(el);
  return el;
}

async function settle(): Promise<void> {
  for (let i = 0; i < 20; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

function failedText(el: AgUiChat): string | undefined {
  return shadow(el).querySelector(".message--failed")?.textContent?.trim();
}

function offer(el: AgUiChat): HTMLButtonElement | null {
  return shadow(el).querySelector<HTMLButtonElement>(".run-error-offer");
}

describe("a RUN_ERROR's bubble", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([
    ["timed_out", DEFAULT_UI_STRINGS.runErrorTimedOut],
    ["interrupted", DEFAULT_UI_STRINGS.runErrorInterrupted],
    ["error", DEFAULT_UI_STRINGS.runErrorFailed],
    ["a_code_from_a_newer_server", DEFAULT_UI_STRINGS.runErrorFailed],
  ])("shows the string for code %s, not the server's words, and no offer", async (code, text) => {
    stubRuns(failingRun("The run failed. The failure has been recorded.", { code }));
    const el = mountReal();

    await el.sendMessage("go");
    await settle();

    expect(failedText(el)).toBe(`${text}`);
    expect(offer(el)).toBeNull();
  });

  it("keeps the server's message when it sent no code, with no offer", async () => {
    stubRuns(failingRun("The upstream model is overloaded"));
    const el = mountReal();

    await el.sendMessage("go");
    await settle();

    expect(failedText(el)).toBe("The upstream model is overloaded");
    expect(offer(el)).toBeNull();
  });

  it("shows a host's own string for a code", async () => {
    stubRuns(failingRun("boom", { code: "timed_out" }));
    const el = mountReal({ "data-strings": JSON.stringify({ runErrorTimedOut: "Zu langsam." }) });

    await el.sendMessage("go");
    await settle();

    expect(failedText(el)).toBe("Zu langsam.");
  });

  it("shows identifier_too_long's own message, with an offer under the action row", async () => {
    stubRuns(failingRun(TOO_LONG, { code: "identifier_too_long" }));
    const el = mountReal();

    await el.sendMessage("go");
    await settle();

    expect(failedText(el)).toBe(`${TOO_LONG}`);
    const button = offer(el);
    expect(button?.textContent).toBe(DEFAULT_UI_STRINGS.runErrorNewChat);
    expect(button?.type).toBe("button");
    expect(button?.getAttribute("part")).toBe("run-error-offer");
    expect(button?.previousElementSibling?.classList.contains("message-actions")).toBe(true);
  });

  it("puts the offer straight under the bubble when the host turned the row off", async () => {
    stubRuns(failingRun(TOO_LONG, { code: "identifier_too_long" }));
    const el = mountReal({ "data-message-actions": "" });

    await el.sendMessage("go");
    await settle();

    expect(offer(el)?.previousElementSibling?.classList.contains("message--failed")).toBe(true);
  });

  it("starts a fresh conversation when the offer is clicked", async () => {
    stubRuns(failingRun(TOO_LONG, { code: "identifier_too_long" }));
    const el = mountReal();
    await settle();
    const before = el.threadId;
    const seen: string[] = [];
    el.addEventListener(THREAD_EVENT, (event) => {
      seen.push((event as CustomEvent<{ reason: string }>).detail.reason);
    });
    await el.sendMessage("go");
    await settle();

    offer(el)?.click();
    await settle();

    expect(el.threadId).not.toBeNull();
    expect(el.threadId).not.toBe(before);
    expect(seen).toEqual(["new"]);
    expect(shadow(el).querySelectorAll(".message")).toHaveLength(0);
    expect(offer(el)).toBeNull();
  });
});

describe("a run POST the server refuses", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  // Pinned as it stands: @ag-ui/client throws with the status and body, which
  // the bubble shows verbatim, codes and strings untouched.
  it("shows the client's HTTP error text, with no offer", async () => {
    stubRuns(
      () =>
        new Response(JSON.stringify({ detail: "thread_id is too long" }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        }),
    );
    const el = mountReal();

    await el.sendMessage("go");
    await settle();

    expect(failedText(el)).toBe('HTTP 400: {"detail":"thread_id is too long"}');
    expect(offer(el)).toBeNull();
  });

  /** A refusal whose body is `body`, sent as `contentType`. */
  function refused(body: string, contentType = "application/json"): () => Response {
    return () => new Response(body, { status: 400, headers: { "Content-Type": contentType } });
  }

  // django-ag-ui's `agui_view` refuses an over-long id before the stream opens
  // with this body, so the coded path a RUN_ERROR takes has to reach it too.
  it("shows identifier_too_long's message and the offer for a coded refusal", async () => {
    stubRuns(refused(JSON.stringify({ error: TOO_LONG, code: "identifier_too_long" })));
    const el = mountReal();

    await el.sendMessage("go");
    await settle();

    expect(failedText(el)).toBe(`${TOO_LONG}`);
    expect(offer(el)?.textContent).toBe(DEFAULT_UI_STRINGS.runErrorNewChat);
  });

  it("shows a known code's string for a coded refusal, with no offer", async () => {
    stubRuns(refused(JSON.stringify({ error: "slow", code: "timed_out" })));
    const el = mountReal();

    await el.sendMessage("go");
    await settle();

    expect(failedText(el)).toBe(`${DEFAULT_UI_STRINGS.runErrorTimedOut}`);
    expect(offer(el)).toBeNull();
  });

  it("falls back to the client's text for identifier_too_long with no error message", async () => {
    stubRuns(refused(JSON.stringify({ code: "identifier_too_long" })));
    const el = mountReal();

    await el.sendMessage("go");
    await settle();

    expect(failedText(el)).toBe('HTTP 400: {"code":"identifier_too_long"}');
    expect(offer(el)).not.toBeNull();
  });

  it.each([
    ["a body not sent as JSON", "Bad Request", "text/plain", "HTTP 400: Bad Request"],
    ["a code that is not a string", '{"code":7}', "application/json", 'HTTP 400: {"code":7}'],
    [
      "a JSON array",
      '["identifier_too_long"]',
      "application/json",
      'HTTP 400: ["identifier_too_long"]',
    ],
  ])("keeps the client's text for %s", async (_name, body, contentType, text) => {
    stubRuns(refused(body, contentType));
    const el = mountReal();

    await el.sendMessage("go");
    await settle();

    expect(failedText(el)).toBe(`${text}`);
    expect(offer(el)).toBeNull();
  });
});

const SERVER_WORDS = "The server ran into a problem. Try again in a moment.";
const UNREACHABLE_WORDS = "Could not reach the server. Check your connection and try again.";
const DISCONNECTED_WORDS =
  "The connection was lost before the answer was finished. Check your connection and try again.";

/** A run whose body is read as far as half its answer, and then rejects with `reason`. */
function cutOff(reason: unknown): () => Response {
  return () => {
    const head = [
      { type: "RUN_STARTED", threadId: "t1", runId: "r1" },
      { type: "TEXT_MESSAGE_START", messageId: "m1", role: "assistant" },
      { type: "TEXT_MESSAGE_CONTENT", messageId: "m1", delta: "Half of an answer" },
      { type: "TEXT_MESSAGE_CONTENT", messageId: "m1", delta: ", and" },
    ]
      .map((event) => `data: ${JSON.stringify(event)}\n\n`)
      .join("");
    let read = false;
    const body = new ReadableStream<Uint8Array>({
      async pull(controller) {
        if (read) {
          // After a frame, so that what was read is drawn, as over a connection.
          await new Promise((resolve) => requestAnimationFrame(resolve));
          controller.error(reason);
        } else {
          read = true;
          controller.enqueue(new TextEncoder().encode(head));
        }
      },
    });
    return new Response(body, { headers: { "Content-Type": "text/event-stream" } });
  };
}

/** The answer to a run POST that a server with nothing of its own to say gives. */
function serverError(body: string, contentType: string, status = 500): () => Response {
  return () => new Response(body, { status, headers: { "Content-Type": contentType } });
}

/** A send whose `fetch` rejects with `message`, as a browser that cannot reach the server does. */
function unreachable(message: string): () => Response {
  return () => {
    throw new TypeError(message);
  };
}

/** The `error` of each run that finished on `el`. */
function errors(el: AgUiChat): unknown[] {
  const seen: unknown[] = [];
  el.addEventListener("ag-ui-run-finished", (event) => {
    seen.push((event as CustomEvent).detail.error);
  });
  return seen;
}

describe("a failure that carries no words of its own", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([
    ["a bare line", "Internal Server Error", "text/plain"],
    ["an error page", "<!doctype html><h1>Server Error (500)</h1>", "text/html"],
    ["no body", "", "text/plain"],
    ["JSON that names no failure", '{"status":500}', "application/json"],
    ["a JSON list", '["nope"]', "application/json"],
    ["a JSON null", "null", "application/json"],
    ["a JSON body cut short", '{"error":', "application/json"],
  ])("words a 500 that answered with %s", async (_name, body, contentType) => {
    stubRuns(serverError(body, contentType));
    const el = mountReal();
    const seen = errors(el);

    await el.sendMessage("go");
    await settle();

    expect(failedText(el)).toBe(SERVER_WORDS);
    // The host is still told what came back, and no code the server did not send.
    expect(seen).toEqual([{ message: expect.stringMatching(/^HTTP 500: /), status: 500 }]);
  });

  it.each(["error", "detail", "message"])("keeps a 500 whose body names its %s", async (key) => {
    stubRuns(serverError(JSON.stringify({ [key]: "the model is down" }), "application/json"));
    const el = mountReal();

    await el.sendMessage("go");
    await settle();

    expect(failedText(el)).toBe(`HTTP 500: {"${key}":"the model is down"}`);
  });

  it("keeps the code's words for a coded 500", async () => {
    stubRuns(serverError('{"code":"timed_out"}', "application/json"));
    const el = mountReal();

    await el.sendMessage("go");
    await settle();

    expect(failedText(el)).toBe(DEFAULT_UI_STRINGS.runErrorTimedOut);
  });

  it("keeps the words an agent of the host's own puts on a 500", async () => {
    const el = document.createElement(ELEMENT_TAG) as AgUiChat;
    el.setAttribute("endpoint", "/agent/");
    el.setAttribute("data-start-open", "");
    el.agentFactory = (options) => {
      const agent = createHttpAgent(options);
      agent.runAgent = () =>
        Promise.reject(Object.assign(new Error("Out of credit."), { status: 500 }));
      return agent;
    };
    document.body.appendChild(el);

    await el.sendMessage("go");
    await settle();

    expect(failedText(el)).toBe("Out of credit.");
  });

  it("keeps the client's text for a status other than 500", async () => {
    stubRuns(serverError("Bad Gateway", "text/plain", 502));
    const el = mountReal();

    await el.sendMessage("go");
    await settle();

    expect(failedText(el)).toBe("HTTP 502: Bad Gateway");
  });

  // What Chromium, Firefox and WebKit each say of a server they cannot reach.
  it.each(["Failed to fetch", "NetworkError when attempting to fetch resource.", "Load failed"])(
    "words a send the browser gave up on with %s",
    async (message) => {
      stubRuns(unreachable(message));
      const el = mountReal();
      const seen = errors(el);

      await el.sendMessage("go");
      await settle();

      expect(failedText(el)).toBe(UNREACHABLE_WORDS);
      expect(seen).toEqual([{ message, code: "unreachable" }]);
    },
  );

  // What Chromium, Firefox and WebKit each say of a body they stopped receiving.
  it.each(["network error", "Error in input stream", "Load failed"])(
    "words an answer the browser lost with %s",
    async (message) => {
      stubRuns(cutOff(new TypeError(message)));
      const el = mountReal();
      const seen = errors(el);

      await el.sendMessage("go");
      await settle();

      expect(failedText(el)).toBe(DISCONNECTED_WORDS);
      expect(shadow(el).textContent).toContain("Half of an answer");
      expect(seen).toEqual([{ message, code: "disconnected" }]);
    },
  );

  it("keeps the text of a body that failed some other way", async () => {
    stubRuns(cutOff(new Error("the decoder gave up")));
    const el = mountReal();
    const seen = errors(el);

    await el.sendMessage("go");
    await settle();

    expect(failedText(el)).toBe("the decoder gave up");
    expect(seen).toEqual([{ message: "the decoder gave up" }]);
  });

  it("keeps the text of a body that parses badly", async () => {
    stubRuns(
      () => new Response("data: {nope\n\n", { headers: { "Content-Type": "text/event-stream" } }),
    );
    const el = mountReal();
    const seen = errors(el) as { message: string }[];

    await el.sendMessage("go");
    await settle();

    expect(seen).toEqual([{ message: expect.stringContaining("JSON") }]);
    expect(failedText(el)).toBe(seen[0]?.message);
  });

  it("takes a host's own words for a lost answer", async () => {
    stubRuns(cutOff(new TypeError("network error")));
    const el = mountReal({ "data-strings": '{"runErrorDisconnected":"Verbindung weg."}' });

    await el.sendMessage("go");
    await settle();

    expect(failedText(el)).toBe("Verbindung weg.");
  });

  it("keeps the text of a header source that threw, which sent nothing", async () => {
    stubRuns(failingRun("never asked"));
    const el = mountReal();
    el.getHeaders = () => Promise.reject(new TypeError("token is undefined"));

    await el.sendMessage("go");
    await settle();

    expect(failedText(el)).toBe("token is undefined");
  });

  it("keeps the text of a fetch that failed some other way", async () => {
    stubRuns(() => {
      throw new Error("blocked by an extension");
    });
    const el = mountReal();

    await el.sendMessage("go");
    await settle();

    expect(failedText(el)).toBe("blocked by an extension");
  });

  it("takes a host's own words for both", async () => {
    const el = mountReal({
      "data-strings": '{"runErrorServer":"Unser Fehler.","runErrorUnreachable":"Offline."}',
    });

    stubRuns(serverError("", "text/plain"));
    await el.sendMessage("go");
    await settle();
    expect(failedText(el)).toBe("Unser Fehler.");

    el.newChat();
    stubRuns(unreachable("Failed to fetch"));
    await el.sendMessage("go");
    await settle();
    expect(failedText(el)).toBe("Offline.");
  });
});
