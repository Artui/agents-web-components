import { Ajv2020 } from "ajv/dist/2020.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import schema from "../docs/contract/capabilities.schema.json";
import type { AgUiAgents } from "../src/agents/ag_ui_agents.js";
import { defineAgents } from "../src/agents/define_agents.js";
import type { AgentEntry } from "../src/agents/types.js";
import { AGENTS_TAG, ELEMENT_TAG } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import recorded from "./fixtures/capabilities.json";
import { makeFakeAgent } from "./helpers/fake_agent.js";

defineChat();
defineAgents();

const documents = Object.entries(recorded.documents).map(([mount, answer]) => ({
  mount,
  ...answer,
}));
const entries = recorded.directory.body.agents as readonly AgentEntry[];

function validate(source: object, body: unknown): boolean {
  return new Ajv2020({ allErrors: true }).compile(source)(body);
}

describe("capabilities.schema.json against the documents recorded from django-ag-ui", () => {
  it.each(documents)("the $mount mount's document validates", ({ status, body }) => {
    expect(status).toBe(200);
    expect(validate(schema, body)).toBe(true);
  });

  it("fails them once it requires a key none of them carries", () => {
    const mutated = structuredClone(schema);
    mutated.required.push("multiAgent");
    expect(documents.every(({ body }) => !validate(mutated, body))).toBe(true);
  });

  it("takes an optional maxContextChars, an integer from 1", () => {
    const document = { contractVersion: 1, surfaces: [] };
    expect(validate(schema, document)).toBe(true);
    expect(validate(schema, { ...document, maxContextChars: 20000 })).toBe(true);
    for (const maxContextChars of [0, 1.5, "20000", null]) {
      expect(validate(schema, { ...document, maxContextChars })).toBe(false);
    }
  });

  it("names connectors only where the mount serves them", () => {
    const named = documents.filter(({ body }) => body.surfaces.includes("connectors"));
    expect(named.map(({ mount }) => mount)).toEqual(["edited", "members"]);
  });
});

describe("<ag-ui-agents> mounts a recorded entry's capabilities and connectors URLs", () => {
  const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();

  beforeEach(() => {
    document.body.replaceChildren();
    sessionStorage.clear();
    fetchMock.mockReset();
    fetchMock.mockImplementation(async (url) =>
      url === "/home/agents/"
        ? new Response(JSON.stringify(recorded.directory.body), {
            status: 200,
            headers: { "content-type": "application/json", ETag: '"d1"' },
          })
        : new Response("{}", { status: 404 }),
    );
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    document.body.replaceChildren();
    vi.unstubAllGlobals();
  });

  it.each(entries)("the $id entry", async (entry) => {
    const inner = document.createElement(ELEMENT_TAG) as AgUiChat;
    inner.agentFactory = () => makeFakeAgent({ script: () => undefined }).agent;
    const home = document.createElement(AGENTS_TAG) as AgUiAgents;
    home.setAttribute("data-agents-url", "/home/agents/");
    home.setAttribute("agent", entry.id);
    home.append(inner);
    document.body.append(home);
    for (let i = 0; i < 30; i += 1) {
      await Promise.resolve();
    }

    expect(inner.getAttribute("data-capabilities-url")).toBe(entry.capabilities_url);
    expect(inner.getAttribute("data-connectors-url")).toBe(entry.connectors_url);
  });
});

describe("<ag-ui-agents> and a host's own data-connectors-url", () => {
  const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();

  beforeEach(() => {
    document.body.replaceChildren();
    sessionStorage.clear();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    document.body.replaceChildren();
    vi.unstubAllGlobals();
  });

  it("keeps it for an entry without the key, and follows an entry that has it", async () => {
    const { connectors_url: _, ...older } = entries[0] as AgentEntry;
    const agents = [older, { ...older, id: "null-key", connectors_url: null }];
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ agents }), {
        status: 200,
        headers: { "content-type": "application/json", ETag: '"d1"' },
      }),
    );
    const inner = document.createElement(ELEMENT_TAG) as AgUiChat;
    inner.agentFactory = () => makeFakeAgent({ script: () => undefined }).agent;
    inner.setAttribute("data-connectors-url", "/host/connectors/");
    const home = document.createElement(AGENTS_TAG) as AgUiAgents;
    home.setAttribute("data-agents-url", "/home/agents/");
    home.append(inner);
    document.body.append(home);
    for (let i = 0; i < 30; i += 1) {
      await Promise.resolve();
    }

    expect(inner.getAttribute("data-connectors-url")).toBe("/host/connectors/");
    home.agent = "null-key";
    expect(inner.hasAttribute("data-connectors-url")).toBe(false);
  });
});
