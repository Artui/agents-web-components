import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgUiAgents } from "../src/agents/ag_ui_agents.js";
import { defineAgents } from "../src/agents/define_agents.js";
import { AGENTS_TAG, ELEMENT_TAG, RUN_FINISHED_EVENT } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import type { HttpAgentOptions } from "../src/core/create_http_agent.js";
import { defineChat } from "../src/core/define_chat.js";
import { MemoryStore } from "../src/core/memory_store.js";
import { RemoteConversationStore } from "../src/core/remote_conversation_store.js";
import { makeFakeAgent } from "./helpers/fake_agent.js";
import { settleChunks } from "./helpers/settle_chunks.js";
import { taskStep } from "./helpers/task_control_fixture.js";

defineChat();
defineAgents();

const DOC = "/agent/capabilities/";

/** Every optional surface's attribute, each with its own route. */
const SURFACES: Record<string, string> = {
  "data-threads-url": "/agent/threads/",
  "data-runs-url": "/agent/runs/",
  "data-tools-url": "/agent/tools/",
  "data-skills-url": "/agent/skills/",
  "data-skill-editor-url": "/agent/skill-editor/",
  "data-routines-url": "/agent/routines/",
  "data-attachments-url": "/agent/attachments/",
  "data-transcribe-url": "/agent/transcribe/",
  "data-connectors-url": "/agent/connectors/",
};

/** The body go-services' directory encoder writes for an entry: camelCase, no surfaces. */
const GO_SERVICES_BODY = {
  identity: { name: "n", type: "t", version: "1", metadata: { k: 1 } },
  transport: { streaming: false, resumable: false },
  reasoning: { supported: false, streaming: false, encrypted: false },
  humanInTheLoop: { supported: false, approvals: false },
  custom: { x: false },
};

const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
let documentBody: () => Promise<Response> = async () => json({ surfaces: [] });

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function answer(url: string): Promise<Response> {
  if (url === DOC) {
    return documentBody();
  }
  if (url.startsWith("/agent/threads/")) {
    return Promise.resolve(json({ threads: [] }));
  }
  if (url === "/agent/skills/") {
    return Promise.resolve(json({ skills: [] }));
  }
  return Promise.resolve(json({}));
}

function fetched(): string[] {
  return fetchMock.mock.calls.map(([url]) => url);
}

function requestsTo(prefix: string): number {
  return fetched().filter((url) => url.startsWith(prefix)).length;
}

async function settle(): Promise<void> {
  for (let i = 0; i < 20; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  await settleChunks();
}

function shadow(el: AgUiChat): ShadowRoot {
  if (el.shadowRoot === null) {
    throw new Error("expected a shadow root");
  }
  return el.shadowRoot;
}

function chat(withDocument: boolean): AgUiChat {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("data-skill-editor-button", "");
  el.setAttribute("data-connectors-button", "");
  for (const [name, value] of Object.entries(SURFACES)) {
    el.setAttribute(name, value);
  }
  if (withDocument) {
    el.setAttribute("data-capabilities-url", DOC);
  }
  return el;
}

const ALL_ON = {
  attach: true,
  mic: true,
  routines: true,
  skills: true,
  connectors: true,
  checkpoints: true,
  threads: true,
};
const ALL_OFF = {
  attach: false,
  mic: false,
  routines: false,
  skills: false,
  connectors: false,
  checkpoints: false,
  threads: false,
};

/** Which surface controls the chat draws. */
function controls(el: AgUiChat): typeof ALL_ON {
  const root = shadow(el);
  return {
    attach: root.querySelector<HTMLButtonElement>(".attach-btn")?.hidden === false,
    mic: root.querySelector(".voice-btn") !== null,
    routines: root.querySelector(".header-btn--routines") !== null,
    skills: root.querySelector(".header-btn--skills") !== null,
    connectors: root.querySelector(".header-btn--connectors") !== null,
    checkpoints: root.querySelector(".header-btn--checkpoints") !== null,
    threads: el.conversationStore instanceof RemoteConversationStore,
  };
}

beforeEach(() => {
  document.body.innerHTML = "";
  sessionStorage.clear();
  localStorage.clear();
  fetchMock.mockReset();
  fetchMock.mockImplementation((url) => answer(url));
  documentBody = async () => json({ contractVersion: 1, surfaces: [] });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("<ag-ui-chat> without a capabilities document", () => {
  it("keeps every attribute-configured surface, as before", async () => {
    const el = chat(false);
    document.body.appendChild(el);
    await settle();

    expect(controls(el)).toEqual(ALL_ON);
    expect(requestsTo("/agent/tools/")).toBe(1);
    expect(requestsTo("/agent/skills/")).toBe(1);
    expect(await el.getCapabilities()).toBeUndefined();
  });
});

describe("<ag-ui-chat data-capabilities-url>", () => {
  it("uses only the surfaces the document names", async () => {
    documentBody = async () => json({ contractVersion: 1, surfaces: ["tools", "routines"] });
    const el = chat(true);
    document.body.appendChild(el);
    await settle();

    expect(controls(el)).toEqual({ ...ALL_OFF, routines: true });
    expect(requestsTo("/agent/tools/")).toBe(1);
    expect(requestsTo("/agent/skills/")).toBe(0);
    expect(requestsTo(DOC)).toBe(1);
  });

  it("draws every named surface and sends their requests", async () => {
    documentBody = async () =>
      json({
        contractVersion: 1,
        surfaces: [
          "threads",
          "thread-runs",
          "runs",
          "tools",
          "skills",
          "skill-editor",
          "routines",
          "attachments",
          "transcribe",
          "connectors",
          "not-a-surface",
        ],
      });
    const el = chat(true);
    document.body.appendChild(el);
    await settle();

    expect(controls(el)).toEqual(ALL_ON);
    expect(requestsTo("/agent/skills/")).toBe(1);
    expect(requestsTo(DOC)).toBe(1);
  });

  it("needs the attribute as well as the name", async () => {
    documentBody = async () => json({ contractVersion: 1, surfaces: ["tools", "routines"] });
    const el = chat(true);
    el.removeAttribute("data-tools-url");
    document.body.appendChild(el);
    await settle();

    expect(requestsTo("/agent/tools/")).toBe(0);
    expect(controls(el).routines).toBe(true);
  });

  it("sends no surface request before the document answers", async () => {
    let release: (response: Response) => void = () => {};
    documentBody = () =>
      new Promise((resolve) => {
        release = resolve;
      });
    const el = chat(true);
    document.body.appendChild(el);
    await settle();

    expect(fetched()).toEqual([DOC]);
    expect(controls(el)).toEqual(ALL_OFF);

    release(json({ contractVersion: 1, surfaces: ["tools", "attachments"] }));
    await settle();

    expect(requestsTo("/agent/tools/")).toBe(1);
    expect(controls(el)).toEqual({ ...ALL_OFF, attach: true });
  });

  it("hides every surface control for an empty list, without a warning", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const el = chat(true);
    document.body.appendChild(el);
    await settle();

    expect(controls(el)).toEqual(ALL_OFF);
    expect(fetched()).toEqual([DOC]);
    expect(warn).not.toHaveBeenCalled();
  });

  it.each([
    ["a 404", async () => json({ detail: "nope" }, 404)],
    ["a network failure", () => Promise.reject(new TypeError("offline"))],
    ["a body that is not JSON", async () => new Response("<html>", { status: 200 })],
    ["a body that is not an object", async () => json(["threads"])],
    ["a document with no surfaces", async () => json({ contractVersion: 1 })],
    ["surfaces that are not a list", async () => json({ contractVersion: 1, surfaces: "all" })],
  ])("is level 0 on %s, and says so once", async (_case, body) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    documentBody = body;
    const el = chat(true);
    document.body.appendChild(el);
    await settle();

    expect(controls(el)).toEqual(ALL_OFF);
    expect(fetched()).toEqual([DOC]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toContain(DOC);
  });

  it.each([
    ["below the chat's", 0],
    ["missing", undefined],
    ["not an integer", 1.5],
  ])("warns once when contractVersion is %s, and still applies the surfaces", async (_c, v) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    documentBody = async () => json({ contractVersion: v, surfaces: ["routines"] });
    const el = chat(true);
    document.body.appendChild(el);
    await settle();
    el.remove();
    document.body.appendChild(el);
    await settle();

    expect(controls(el)).toEqual({ ...ALL_OFF, routines: true });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toContain("contractVersion");
    expect(requestsTo(DOC)).toBe(1);
  });

  it("does not warn for a current contractVersion", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    documentBody = async () => json({ contractVersion: 1, surfaces: ["routines"] });
    document.body.appendChild(chat(true));
    await settle();

    expect(warn).not.toHaveBeenCalled();
  });

  it("resolves getCapabilities() to the document, extra keys kept", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    documentBody = async () => json(GO_SERVICES_BODY);
    const el = chat(true);
    document.body.appendChild(el);

    expect(await el.getCapabilities()).toEqual(GO_SERVICES_BODY);
    expect(controls(el)).toEqual(ALL_OFF);
  });

  it("resolves getCapabilities() to undefined for a failed read", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    documentBody = async () => json({}, 500);
    const el = chat(true);
    document.body.appendChild(el);

    expect(await el.getCapabilities()).toBeUndefined();
  });

  it("does not cut a run short: the surfaces apply once it settles", async () => {
    let release: (response: Response) => void = () => {};
    documentBody = () =>
      new Promise((resolve) => {
        release = resolve;
      });
    let finish: () => void = () => {};
    const handle = makeFakeAgent({
      script: async (emit) => {
        emit.runStart();
        await new Promise<void>((resolve) => {
          finish = resolve;
        });
        emit.text("done");
      },
    });
    const el = chat(true);
    el.agentFactory = (_config: HttpAgentOptions) => handle.agent;
    const outcomes: string[] = [];
    el.addEventListener(RUN_FINISHED_EVENT, (event) => {
      outcomes.push((event as CustomEvent<{ outcome: string }>).detail.outcome);
    });
    document.body.appendChild(el);
    await settle();
    el.sendMessage("hello");
    await settle();

    release(json({ contractVersion: 1, surfaces: ["routines"] }));
    await settle();
    expect(handle.abortRuns).toBe(0);
    expect(controls(el).routines).toBe(false);

    finish();
    await settle();
    expect(controls(el).routines).toBe(true);
    expect(outcomes).toEqual(["completed"]);
  });

  it("reads a failed document again on reload()", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    documentBody = async () => json({ detail: "expired" }, 401);
    const el = chat(true);
    document.body.appendChild(el);
    await settle();
    expect(controls(el).routines).toBe(false);

    documentBody = async () => json({ contractVersion: 1, surfaces: ["routines"] });
    await el.reload();
    await settle();

    expect(controls(el).routines).toBe(true);
    expect(requestsTo(DOC)).toBe(2);
  });

  it("reads a failed document again for getCapabilities({ retry: true }), and only that", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    documentBody = async () => json({ detail: "down" }, 503);
    const el = chat(true);
    document.body.appendChild(el);
    await settle();
    fetchMock.mockClear();
    documentBody = async () => json({ contractVersion: 1, surfaces: [] });

    expect(await el.getCapabilities()).toBeUndefined();
    expect(fetched()).toEqual([]);
    expect(await el.getCapabilities({ retry: true })).toEqual({ contractVersion: 1, surfaces: [] });
    await settle();
    expect(fetched()).toEqual([DOC]);
  });

  it("asks for no second read with retry while one is in flight or has answered", async () => {
    let release: (response: Response) => void = () => {};
    documentBody = () =>
      new Promise((resolve) => {
        release = resolve;
      });
    const el = chat(true);
    document.body.appendChild(el);
    await settle();
    const asked = el.getCapabilities({ retry: true });
    release(json({ contractVersion: 1, surfaces: [] }));
    expect(await asked).toEqual({ contractVersion: 1, surfaces: [] });
    await el.getCapabilities({ retry: true });
    expect(requestsTo(DOC)).toBe(1);
  });

  it("drops the answer of a document whose URL was replaced", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const releases: ((response: Response) => void)[] = [];
    documentBody = () =>
      new Promise((resolve) => {
        releases.push(resolve);
      });
    fetchMock.mockImplementation((url) =>
      url === "/other/capabilities/"
        ? Promise.resolve(json({ contractVersion: 1, surfaces: [] }))
        : answer(url),
    );
    const el = chat(true);
    document.body.appendChild(el);
    await settle();
    el.setAttribute("data-capabilities-url", "/other/capabilities/");
    expect(await el.getCapabilities()).toEqual({ contractVersion: 1, surfaces: [] });

    releases[0]?.(json({ surfaces: ["routines"] }));
    await settle();

    expect(controls(el).routines).toBe(false);
    expect(await el.getCapabilities()).toEqual({ contractVersion: 1, surfaces: [] });
    expect(warn.mock.calls.map(([message]) => String(message))).not.toContainEqual(
      expect.stringContaining("the capabilities document at"),
    );
  });

  it("leaves a read in flight to land on reload()", async () => {
    let release: (response: Response) => void = () => {};
    documentBody = () =>
      new Promise((resolve) => {
        release = resolve;
      });
    const el = chat(true);
    document.body.appendChild(el);
    await settle();
    const reloaded = el.reload();
    release(json({ contractVersion: 1, surfaces: ["routines"] }));
    await reloaded;
    await settle();

    expect(controls(el).routines).toBe(true);
    expect(requestsTo(DOC)).toBe(1);
  });

  it("keeps a document that answered across reload()", async () => {
    documentBody = async () => json({ contractVersion: 1, surfaces: ["routines"] });
    const el = chat(true);
    document.body.appendChild(el);
    await settle();
    await el.reload();
    await settle();

    expect(controls(el).routines).toBe(true);
    expect(requestsTo(DOC)).toBe(1);
  });

  it("hides the attach control from a custom upload handler the document leaves out", async () => {
    const el = chat(true);
    el.removeAttribute("data-attachments-url");
    el.uploadHandler = async () => ({ id: "a", name: "a.txt", mime: "text/plain", size: 1 });
    document.body.appendChild(el);
    await settle();
    expect(controls(el).attach).toBe(false);
  });

  it("shows the attach control for a custom upload handler once attachments is named", async () => {
    documentBody = async () => json({ contractVersion: 1, surfaces: ["attachments"] });
    const el = chat(true);
    el.removeAttribute("data-attachments-url");
    el.uploadHandler = async () => ({ id: "a", name: "a.txt", mime: "text/plain", size: 1 });
    document.body.appendChild(el);
    await settle();
    expect(controls(el).attach).toBe(true);
  });

  it("keeps the mic for a custom transcribeHandler the document leaves out", async () => {
    const el = chat(true);
    el.removeAttribute("data-transcribe-url");
    el.transcribeHandler = async () => "text";
    document.body.appendChild(el);
    await settle();
    expect(controls(el).mic).toBe(true);
  });

  it("hides the mic for the transcribe route when the document leaves it out", async () => {
    const el = chat(true);
    document.body.appendChild(el);
    await settle();
    expect(controls(el).mic).toBe(false);
  });

  it("treats an empty data-capabilities-url as unset", async () => {
    const el = chat(true);
    el.setAttribute("data-capabilities-url", "");
    document.body.appendChild(el);
    await settle();
    expect(controls(el)).toEqual(ALL_ON);
    expect(requestsTo(DOC)).toBe(0);
    expect(await el.getCapabilities()).toBeUndefined();
  });

  it("uses each declared surface's own route", async () => {
    documentBody = async () => json({ contractVersion: 1, surfaces: ["tools"] });
    const el = chat(true);
    el.setAttribute("data-skills-url", "/agent/skills/");
    document.body.appendChild(el);
    await settle();
    expect(requestsTo("/agent/tools/")).toBe(1);
    expect(requestsTo("/agent/skills/")).toBe(0);
  });

  it.each([
    [["threads"], true],
    [["threads", "thread-runs"], false],
  ])("hides the sub-agent controls unless thread-runs is named (%j)", async (surfaces, hidden) => {
    documentBody = async () => json({ contractVersion: 1, surfaces });
    const handle = makeFakeAgent({
      script: async (emit) => {
        emit.runStart();
        emit.toolCall("call-1", "delegate_task", { agent_name: "researcher" });
        emit.subAgentStarted("subagent-call-1", "researcher", "call-1");
        emit.custom("ag_ui.subagent", taskStep("steered", "backgrounded"));
      },
    });
    const el = chat(true);
    el.agentFactory = () => handle.agent;
    document.body.appendChild(el);
    await settle();
    await el.sendMessage("go");
    await settle();

    const controlsEl = shadow(el).querySelector<HTMLElement>(".subagent-controls");
    expect(controlsEl?.hidden).toBe(hidden);
  });

  it("does not remount for a declared attachments surface nothing configures", async () => {
    documentBody = async () => json({ contractVersion: 1, surfaces: ["attachments"] });
    const el = chat(true);
    el.removeAttribute("data-attachments-url");
    let removals = 0;
    const watcher = new MutationObserver((records) => {
      for (const record of records) {
        removals += record.removedNodes.length;
      }
    });
    document.body.appendChild(el);
    watcher.observe(document.body, { childList: true });
    await settle();
    watcher.disconnect();

    expect(removals).toBe(0);
    expect(controls(el).attach).toBe(false);
  });

  it("does not remount, with an uploadHandler, for a declared surface other than attachments with no route", async () => {
    documentBody = async () => json({ contractVersion: 1, surfaces: ["tools"] });
    const el = chat(true);
    el.removeAttribute("data-tools-url");
    el.uploadHandler = async () => ({ id: "a", name: "a.txt", mime: "text/plain", size: 1 });
    let removals = 0;
    const watcher = new MutationObserver((records) => {
      for (const record of records) {
        removals += record.removedNodes.length;
      }
    });
    document.body.appendChild(el);
    watcher.observe(document.body, { childList: true });
    await settle();
    watcher.disconnect();

    expect(removals).toBe(0);
  });

  it("applies a document that landed during a slow store restore once the restore ends", async () => {
    let answerDocument: (response: Response) => void = () => {};
    documentBody = () =>
      new Promise((resolve) => {
        answerDocument = resolve;
      });
    const store = new MemoryStore();
    store.saveMessages(store.threadId(), [{ id: "u1", role: "user", content: "hi" }]);
    let finishLoad: () => void = () => {};
    const loading = new Promise<void>((resolve) => {
      finishLoad = resolve;
    });
    const load = store.loadMessages.bind(store);
    store.loadMessages = async (id: string) => {
      await loading;
      return load(id);
    };
    const el = chat(true);
    el.conversationStore = store;
    document.body.appendChild(el);
    await settle();
    answerDocument(json({ contractVersion: 1, surfaces: ["routines"] }));
    await settle();
    finishLoad();
    await settle();
    expect(controls(el).routines).toBe(true);
  });

  it("does not apply a document to a chat that left the page", async () => {
    let release: (response: Response) => void = () => {};
    documentBody = () =>
      new Promise((resolve) => {
        release = resolve;
      });
    const el = chat(true);
    document.body.appendChild(el);
    await settle();
    el.remove();
    release(json({ contractVersion: 1, surfaces: ["routines"] }));
    await settle();

    expect(el.isConnected).toBe(false);
    document.body.appendChild(el);
    await settle();
    expect(controls(el).routines).toBe(true);
    expect(requestsTo(DOC)).toBe(1);
  });
});

describe("<ag-ui-agents> and the capabilities document", () => {
  function provider(entry: Record<string, unknown>): { home: AgUiAgents; el: AgUiChat } {
    fetchMock.mockImplementation((url) =>
      url === "/home/agents/" ? Promise.resolve(json({ agents: [entry] })) : answer(url),
    );
    const home = document.createElement(AGENTS_TAG) as AgUiAgents;
    home.setAttribute("data-agents-url", "/home/agents/");
    const el = document.createElement(ELEMENT_TAG) as AgUiChat;
    home.appendChild(el);
    document.body.appendChild(home);
    return { home, el };
  }

  const entry = {
    id: "helper",
    name: "Helper",
    description: "",
    endpoint: "/agent/",
    routines_url: "/agent/routines/",
  };

  it("passes an entry's capabilities_url to its chat", async () => {
    documentBody = async () => json({ contractVersion: 1, surfaces: [] });
    const { el } = provider({ ...entry, capabilities_url: DOC });
    await settle();

    expect(el.getAttribute("data-capabilities-url")).toBe(DOC);
    expect(controls(el).routines).toBe(false);
  });

  it("leaves a chat whose entry has no capabilities_url as before", async () => {
    const { el } = provider(entry);
    await settle();

    expect(el.hasAttribute("data-capabilities-url")).toBe(false);
    expect(controls(el).routines).toBe(true);
    expect(requestsTo(DOC)).toBe(0);
  });
});
