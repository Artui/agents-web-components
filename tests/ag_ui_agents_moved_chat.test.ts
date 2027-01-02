/**
 * A chat that several `<ag-ui-agents>` have in turn: it is mounted on the agent of the provider
 * that has it now, whichever had it before, and only when it is not on that agent already.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgUiAgents } from "../src/agents/ag_ui_agents.js";
import { AgentStore } from "../src/agents/agent_store.js";
import { defineAgents } from "../src/agents/define_agents.js";
import type { AgentChangeDetail, AgentEntry } from "../src/agents/types.js";
import {
  AGENT_CHANGE_EVENT,
  AGENTS_TAG,
  ELEMENT_TAG,
  OPEN_THREAD_EVENT,
} from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import { makeFakeAgent } from "./helpers/fake_agent.js";

defineChat();
defineAgents();

function entry(id: string): AgentEntry {
  return {
    id,
    name: id,
    description: `The ${id} agent`,
    endpoint: `/${id}/`,
    tools_url: null,
    threads_url: null,
    runs_url: null,
    skills_url: null,
    skill_editor_url: null,
    routines_url: null,
    attachments_url: null,
    transcribe_url: null,
  };
}

const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();

async function flush(): Promise<void> {
  for (let i = 0; i < 30; i += 1) {
    await Promise.resolve();
  }
}

function makeChat(): AgUiChat {
  const element = document.createElement(ELEMENT_TAG) as AgUiChat;
  element.agentFactory = () => makeFakeAgent({ script: () => undefined }).agent;
  return element;
}

function provider(agent: string): AgUiAgents {
  const element = document.createElement(AGENTS_TAG) as AgUiAgents;
  element.setAttribute("data-agents-url", "/home/agents/");
  element.setAttribute("agent", agent);
  return element;
}

/** The agents `home` says it put its chat on, from here on. */
function switches(home: AgUiAgents): string[] {
  const heard: string[] = [];
  home.addEventListener(AGENT_CHANGE_EVENT, (event) => {
    heard.push((event as CustomEvent<AgentChangeDetail>).detail.agent.id);
  });
  return heard;
}

/** What `inner` talks to, and whose conversations it keeps. */
function agentOf(inner: AgUiChat): { endpoint: string | null; store: string | null } {
  const store = inner.conversationStore;
  return {
    endpoint: inner.getAttribute("endpoint"),
    store: store instanceof AgentStore ? store.agentId : null,
  };
}

const ON_BOARD = { endpoint: "/board/", store: "board" };
const ON_SUPPORT = { endpoint: "/support/", store: "support" };

/** Two listed providers, `chat` inside the first, which is on `board`. */
async function pair(theirs = "support"): Promise<{
  home: AgUiAgents;
  second: AgUiAgents;
  inner: AgUiChat;
}> {
  const home = provider("board");
  const second = provider(theirs);
  const inner = makeChat();
  home.append(inner);
  document.body.append(home, second);
  await flush();
  expect(agentOf(inner)).toEqual(ON_BOARD);
  return { home, second, inner };
}

beforeEach(() => {
  document.body.replaceChildren();
  sessionStorage.clear();
  fetchMock.mockReset();
  fetchMock.mockImplementation(() =>
    Promise.resolve(Response.json({ agents: [entry("board"), entry("support"), entry("sales")] })),
  );
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  document.body.replaceChildren();
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("a chat moved between two <ag-ui-agents>", () => {
  it("is on the first provider's agent again once it is back inside it", async () => {
    const { home, second, inner } = await pair();
    second.append(inner);
    second.chat = inner;
    second.chat = null;
    expect(agentOf(inner)).toEqual(ON_SUPPORT);
    const heard = switches(home);

    home.append(inner);
    await flush();

    expect(home.agent).toBe("board");
    expect(agentOf(inner)).toEqual(ON_BOARD);
    expect(heard).toEqual(["board"]);
  });

  it("is put on the second provider's agent by the move alone", async () => {
    const { home, second, inner } = await pair();

    second.append(inner);
    await flush();
    expect(agentOf(inner)).toEqual(ON_SUPPORT);

    home.append(inner);
    await flush();
    expect(agentOf(inner)).toEqual(ON_BOARD);
  });

  it("opens a thread on the agent the provider names, asked in the task of the move", async () => {
    const { home, second, inner } = await pair();
    second.append(inner);
    second.chat = inner;
    second.chat = null;
    await flush();
    const asked: (string | null)[] = [];
    vi.spyOn(inner, "switchThread").mockImplementation(() => {
      asked.push(inner.getAttribute("endpoint"));
      return Promise.resolve();
    });

    home.append(inner);
    await home.openThread("board", "t1");

    expect(asked).toEqual(["/board/"]);
  });

  it("is on the agent the provider was given while the chat was away", async () => {
    const { home, inner } = await pair();
    inner.remove();
    await flush();
    home.agent = "support";

    home.append(inner);
    await flush();

    expect(agentOf(inner)).toEqual(ON_SUPPORT);
  });

  it("is mounted once by a provider that lists its directory after the move", async () => {
    const { second, inner } = await pair();
    const late = provider("board");
    const heard = switches(late);
    late.append(inner);
    await flush();
    second.chat = inner;
    second.chat = null;
    expect(agentOf(inner)).toEqual(ON_SUPPORT);

    document.body.append(late);
    await flush();

    expect(agentOf(inner)).toEqual(ON_BOARD);
    expect(heard).toEqual(["board"]);
  });

  it("is mounted by a provider that is off the page, and stays so when that comes back", async () => {
    const { home, second, inner } = await pair();
    second.append(inner);
    await flush();
    home.remove();

    home.append(inner);
    await flush();
    expect(agentOf(inner)).toEqual(ON_BOARD);

    fetchMock.mockResolvedValue(new Response(null, { status: 304 }));
    document.body.append(home);
    await flush();
    expect(agentOf(inner)).toEqual(ON_BOARD);
  });

  it("ends its run with the move, as any move does, and sends what is next to the new agent", async () => {
    const { second, inner } = await pair();
    const runs: string[] = [];
    inner.agentFactory = ({ endpoint }) =>
      makeFakeAgent({
        script: (emit) => {
          emit.runStart();
          runs.push(endpoint);
          return new Promise<void>(() => undefined);
        },
      }).agent;
    void inner.sendMessage("to the board");
    await vi.waitFor(() => expect(runs).toEqual(["/board/"]));
    expect(inner.running).toBe(true);

    second.append(inner);
    await flush();
    expect(inner.running).toBe(false);

    void inner.sendMessage("to support");
    await vi.waitFor(() => expect(runs).toEqual(["/board/", "/support/"]));
  });

  it("has its open-thread requests answered by the provider it is in alone", async () => {
    const { home, second, inner } = await pair();
    second.append(inner);
    await flush();
    const switched = vi.spyOn(inner, "switchThread").mockResolvedValue(undefined);

    inner.dispatchEvent(
      new CustomEvent(OPEN_THREAD_EVENT, {
        detail: { agentId: "sales", threadId: "t9" },
        cancelable: true,
      }),
    );
    await flush();

    expect(home.agent).toBe("board");
    expect(second.agent).toBe("sales");
    expect(agentOf(inner)).toEqual({ endpoint: "/sales/", store: "sales" });
    expect(switched).toHaveBeenCalledWith("t9");
  });
});

describe("a chat that is on its provider's agent already", () => {
  it("is not mounted again by a move inside the provider", async () => {
    const { home, inner } = await pair();
    const place = document.createElement("div");
    home.append(place);
    const heard = switches(home);
    const taken = vi.spyOn(inner, "remove");

    place.append(inner);
    await flush();
    home.prepend(inner);
    await flush();

    expect(taken).not.toHaveBeenCalled();
    expect(heard).toEqual([]);
    expect(agentOf(inner)).toEqual(ON_BOARD);
  });

  it("is not mounted again by a second provider on that agent, nor by its next listing", async () => {
    const { second, inner } = await pair("board");
    const taken = vi.spyOn(inner, "remove");

    second.append(inner);
    await flush();
    await second.refresh();

    expect(taken).not.toHaveBeenCalled();
    Object.assign(inner, { conversationStore: undefined });
    expect(agentOf(inner)).toEqual(ON_BOARD);
  });
});

describe("a chat a second <ag-ui-agents> borrows by its `chat` property", () => {
  it("stays on the borrower's agent inside the first, until it is released", async () => {
    const { home, second, inner } = await pair();
    second.chat = inner;
    const taken = vi.spyOn(inner, "remove");
    await flush();
    await home.refresh();
    await second.refresh();

    expect(taken).not.toHaveBeenCalled();
    expect(agentOf(inner)).toEqual(ON_SUPPORT);

    second.chat = null;
    await flush();

    expect(taken).toHaveBeenCalledTimes(1);
    expect(agentOf(inner)).toEqual(ON_BOARD);
  });

  it("goes back to the provider that has it by property too, outside both", async () => {
    const { home, second } = await pair();
    const outside = makeChat();
    document.body.append(outside);
    home.chat = outside;
    second.chat = outside;
    expect(agentOf(outside)).toEqual(ON_SUPPORT);

    second.chat = null;

    expect(home.agent).toBe("board");
    expect(agentOf(outside)).toEqual(ON_BOARD);
  });

  it("goes back to the provider that has it by property once it is moved out of the other", async () => {
    const { home, second } = await pair();
    const borrowed = makeChat();
    document.body.append(borrowed);
    home.chat = borrowed;
    second.append(borrowed);
    second.agent = "sales";
    await flush();
    expect(borrowed.getAttribute("endpoint")).toBe("/sales/");

    document.body.append(borrowed);
    await flush();

    expect(agentOf(borrowed)).toEqual(ON_BOARD);
  });

  it("keeps the store of the provider that has it by property, outside both", async () => {
    const { home, second } = await pair();
    const outside = makeChat();
    document.body.append(outside);
    home.chat = outside;
    second.chat = outside;
    second.chat = null;

    Object.assign(outside, { conversationStore: undefined });

    expect(agentOf(outside).store).toBe("board");
  });

  it("keeps the last agent's URLs, and no agent's store, once no provider has it", async () => {
    const { second } = await pair();
    const outside = makeChat();
    document.body.append(outside);
    second.chat = outside;
    second.chat = null;
    await flush();

    Object.assign(outside, { conversationStore: undefined });

    expect(agentOf(outside)).toEqual({ endpoint: "/support/", store: null });
  });
});

/** Two listed providers on the page, `board` and `support`, and a chat outside both. */
async function apart(): Promise<{ board: AgUiAgents; support: AgUiAgents; outside: AgUiChat }> {
  const board = provider("board");
  const support = provider("support");
  const outside = makeChat();
  document.body.append(board, support, outside);
  await flush();
  return { board, support, outside };
}

/** The providers `chat` still refers to, which no public member tells. */
function kept(chat: AgUiChat): readonly AgUiAgents[] {
  const key = Object.getOwnPropertySymbols(chat).find((symbol) => symbol.description === "mount");
  return (chat as unknown as Record<symbol, { holders: AgUiAgents[] }>)[key as symbol]
    ?.holders as AgUiAgents[];
}

describe("an <ag-ui-agents> that has left the page", () => {
  it.each(["before", "after"])(
    "does not have its chat back, having left %s the other took it",
    async (when) => {
      const { board, support, outside } = await apart();
      board.chat = outside;
      if (when === "before") {
        board.remove();
      }
      support.chat = outside;
      board.remove();
      const heard = switches(board);

      support.chat = null;

      expect(agentOf(outside)).toEqual(ON_SUPPORT);
      expect(heard).toEqual([]);
    },
  );

  it("is not kept by the chat once another mounts it", async () => {
    const { support, outside } = await apart();
    support.chat = outside;
    for (let turn = 0; turn < 20; turn += 1) {
      const passing = provider("board");
      passing.chat = outside;
      document.body.append(passing);
      await flush();
      passing.remove();
    }
    const last = provider("sales");
    document.body.append(last);
    await flush();

    last.chat = outside;

    expect(kept(outside)).toEqual([last, support]);
  });

  it("takes a chat set before it was ever on the page", async () => {
    const outside = makeChat();
    document.body.append(outside);
    const early = provider("support");
    early.chat = outside;

    document.body.append(early);
    await flush();

    expect(agentOf(outside)).toEqual(ON_SUPPORT);
  });

  it("takes its chat when it is added back", async () => {
    const { board, outside } = await apart();
    board.chat = outside;
    board.remove();

    document.body.append(board);
    await flush();
    Object.assign(outside, { conversationStore: undefined });

    expect(agentOf(outside)).toEqual(ON_BOARD);
  });

  it.each([
    ["a listing", () => Promise.resolve(Response.json({ agents: [entry("board")] }))],
    ["a 304", () => Promise.resolve(new Response(null, { status: 304 }))],
  ])(
    "takes its chat back when it is added back and reads %s, once no other has it",
    async (_, answer) => {
      const { board, support, outside } = await apart();
      board.chat = outside;
      board.remove();
      support.chat = outside;
      support.chat = null;
      expect(agentOf(outside)).toEqual(ON_SUPPORT);

      fetchMock.mockImplementation(answer);
      document.body.append(board);
      await flush();

      expect(agentOf(outside)).toEqual(ON_BOARD);
    },
  );

  it("does not take its chat from the one that borrowed it meanwhile, until that lets go", async () => {
    const { board, support, outside } = await apart();
    board.chat = outside;
    board.remove();
    support.chat = outside;

    document.body.append(board);
    await flush();
    expect(agentOf(outside)).toEqual(ON_SUPPORT);

    support.chat = null;

    expect(agentOf(outside)).toEqual(ON_BOARD);
  });
});

describe("a chat an <ag-ui-agents> has let go of", () => {
  it("does not keep that provider once another mounts it", async () => {
    const { board, support, outside } = await apart();
    board.chat = outside;
    board.chat = null;

    support.chat = outside;

    expect(kept(outside)).toEqual([support]);
  });

  it("is held once by a provider that mounts it again or is moved on the page", async () => {
    const { board, outside } = await apart();
    board.chat = outside;

    board.agent = "sales";
    document.body.append(board);
    await flush();

    expect(kept(outside)).toEqual([board]);
  });
});

describe("a chat no <ag-ui-agents> ever had", () => {
  it("is left as it is when it is added after the listing, until the provider is asked", async () => {
    const home = provider("board");
    document.body.append(home);
    await flush();
    const inner = makeChat();
    inner.setAttribute("endpoint", "/own/");

    home.append(inner);
    await flush();
    expect(agentOf(inner)).toEqual({ endpoint: "/own/", store: null });

    home.agent = "support";
    expect(agentOf(inner)).toEqual(ON_SUPPORT);
  });
});
