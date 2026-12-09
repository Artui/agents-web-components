import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  type MockInstance,
  vi,
} from "vitest";
import type { AgUiAgents } from "../src/agents/ag_ui_agents.js";
import { defineAgents } from "../src/agents/define_agents.js";
import type { AgentEntry } from "../src/agents/types.js";
import type { AgUiConnectors } from "../src/connectors/ag_ui_connectors.js";
import { defineConnectors } from "../src/connectors/define_connectors.js";
import {
  AGENTS_TAG,
  CONNECTORS_TAG,
  ELEMENT_TAG,
  OPEN_EDITOR_EVENT,
  ROUTINES_TAG,
  SKILLS_TAG,
  THREAD_EVENT,
} from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import type { OpenEditorDetail } from "../src/core/events/open_editor_detail.js";
import type { AgUiRoutines } from "../src/routines/ag_ui_routines.js";
import { defineRoutines } from "../src/routines/define_routines.js";
import type { AgUiSkills } from "../src/skills/ag_ui_skills.js";
import { defineSkills } from "../src/skills/define_skills.js";

type Editor = AgUiRoutines | AgUiSkills | AgUiConnectors;

interface Spec {
  readonly tag: string;
  readonly attribute: string;
  readonly surface: string;
  readonly editor: OpenEditorDetail["editor"];
  readonly entryKey: "routines_url" | "skill_editor_url" | null;
}

const SPECS: readonly Spec[] = [
  {
    tag: ROUTINES_TAG,
    attribute: "data-routines-url",
    surface: "routines",
    editor: "routines",
    entryKey: "routines_url",
  },
  {
    tag: SKILLS_TAG,
    attribute: "data-skill-editor-url",
    surface: "skill-editor",
    editor: "skills",
    entryKey: "skill_editor_url",
  },
  {
    tag: CONNECTORS_TAG,
    attribute: "data-connectors-url",
    surface: "connectors",
    editor: "connectors",
    entryKey: null,
  },
];

const URL = "/one/editor/";
const OTHER_URL = "/two/editor/";
const DOC = "/a/capabilities/";
const OTHER_DOC = "/b/capabilities/";

let documents: Map<string, unknown>;
let directory: AgentEntry[];

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function flush(): Promise<void> {
  for (let i = 0; i < 3; i += 1) {
    for (let j = 0; j < 20; j += 1) {
      await Promise.resolve();
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

/** Serve `body` at `url` once the returned function is called. */
function hold(url: string, body: unknown): () => void {
  let release: () => void = () => undefined;
  documents.set(
    url,
    new Promise((resolve) => {
      release = () => resolve(body);
    }),
  );
  return release;
}

function declaring(...surfaces: unknown[]): unknown {
  return { contractVersion: 1, surfaces };
}

function chat(spec: Spec, attrs: Record<string, string>, id = "chat"): AgUiChat {
  const host = document.createElement(ELEMENT_TAG) as AgUiChat;
  host.id = id;
  host.setAttribute("endpoint", "/agent/");
  host.setAttribute(spec.attribute, URL);
  for (const [name, value] of Object.entries(attrs)) {
    host.setAttribute(name, value);
  }
  return host;
}

/** The editor, with a spy on the `request()` every one of its views calls through. */
function editor(spec: Spec, attrs: Record<string, string>): [Editor, MockInstance] {
  const el = document.createElement(spec.tag) as Editor;
  for (const [name, value] of Object.entries(attrs)) {
    el.setAttribute(name, value);
  }
  return [el, vi.spyOn(el as AgUiRoutines, "request")];
}

function mount(
  spec: Spec,
  attrs: Record<string, string>,
  bound = true,
): [Editor, MockInstance, AgUiChat] {
  const host = chat(spec, attrs);
  const [el, request] = editor(spec, bound ? { for: "chat" } : { [spec.attribute]: URL });
  document.body.append(host, el);
  return [el, request, host];
}

function urls(request: MockInstance): string[] {
  return request.mock.calls.map(([url]) => String(url));
}

function reached(request: MockInstance, base: string): boolean {
  return urls(request).some((url) => url.startsWith(base));
}

function entry(spec: Spec): AgentEntry {
  return {
    id: "a",
    name: "a",
    description: "a",
    endpoint: "/agent/",
    tools_url: null,
    threads_url: null,
    runs_url: null,
    skills_url: null,
    skill_editor_url: spec.entryKey === "skill_editor_url" ? URL : null,
    routines_url: spec.entryKey === "routines_url" ? URL : null,
    attachments_url: null,
    transcribe_url: null,
    capabilities_url: DOC,
  };
}

/** Dispatch the chat's open-editor event for `spec`'s editor, as a chat with external editors does. */
function ask(host: AgUiChat, spec: Spec): CustomEvent<OpenEditorDetail> {
  const asked = new CustomEvent<OpenEditorDetail>(OPEN_EDITOR_EVENT, {
    detail: { editor: spec.editor, fromConversation: true, connectorId: "7" },
    bubbles: true,
    composed: true,
    cancelable: true,
  });
  host.dispatchEvent(asked);
  return asked;
}

describe.each(SPECS)("a bound <$tag> and the chat's capabilities document", (spec) => {
  beforeAll(() => {
    defineChat();
    defineAgents();
    defineRoutines();
    defineSkills();
    defineConnectors();
  });

  beforeEach(() => {
    document.body.replaceChildren();
    documents = new Map([[DOC, declaring()]]);
    directory = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url === "/agents/") {
          return json({ agents: directory });
        }
        if (documents.has(url)) {
          const body = await documents.get(url);
          return body === null ? json({}, 404) : json(body);
        }
        return json({ routines: [], grantable: [], skills: [], connectors: [] });
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("makes no request to a surface the document omits", async () => {
    const [, request] = mount(spec, { "data-capabilities-url": DOC });
    await flush();
    expect(urls(request)).toEqual([]);
  });

  it(`reads a surface the document declares, by the name ${spec.surface}`, async () => {
    documents.set(DOC, declaring(spec.surface));
    const [, request] = mount(spec, { "data-capabilities-url": DOC });
    await flush();
    expect(reached(request, URL)).toBe(true);
  });

  it("reads nothing when the document cannot be read", async () => {
    documents.set(DOC, null);
    const [, request] = mount(spec, { "data-capabilities-url": DOC });
    await flush();
    expect(urls(request)).toEqual([]);
  });

  it("reads as before when the chat has no capabilities URL", async () => {
    const [, request] = mount(spec, {});
    await flush();
    expect(reached(request, URL)).toBe(true);
  });

  it("reads as before when the chat's capabilities URL is empty, which the chat reads as unset", async () => {
    const [, request] = mount(spec, { "data-capabilities-url": "" });
    await flush();
    expect(reached(request, URL)).toBe(true);
  });

  it("reads as before when unbound, whatever a chat beside it declares", async () => {
    const [, request] = mount(spec, { "data-capabilities-url": DOC }, false);
    await flush();
    expect(reached(request, URL)).toBe(true);
  });

  it("opens nothing when it is closed before the document answers", async () => {
    documents.set(DOC, declaring(spec.surface));
    const [el, request] = mount(spec, { "data-capabilities-url": DOC });
    el.remove();
    await flush();
    expect(urls(request)).toEqual([]);
  });

  it("reads a surfaces string as declaring nothing, not as a substring match", async () => {
    documents.set(DOC, { contractVersion: 1, surfaces: `${spec.surface},tools` });
    const [, request] = mount(spec, { "data-capabilities-url": DOC });
    await flush();
    expect(urls(request)).toEqual([]);
  });

  it("reads a surfaces object as declaring nothing, without a rejection", async () => {
    const rejections: unknown[] = [];
    const onRejection = (reason: unknown): void => {
      rejections.push(reason);
    };
    process.on("unhandledRejection", onRejection);
    try {
      documents.set(DOC, { contractVersion: 1, surfaces: { [spec.surface]: true } });
      const [, request] = mount(spec, { "data-capabilities-url": DOC });
      await flush();
      expect(urls(request)).toEqual([]);
      expect(rejections).toEqual([]);
    } finally {
      process.off("unhandledRejection", onRejection);
    }
  });

  it("does not open the old URL when the URL changes while the document is read", async () => {
    const release = hold(DOC, declaring(spec.surface));
    const [el, request, host] = mount(spec, { "data-capabilities-url": DOC });
    await flush();
    host.setAttribute(spec.attribute, OTHER_URL);
    el.reload();
    release();
    await flush();
    expect(reached(request, URL)).toBe(false);
    expect(reached(request, OTHER_URL)).toBe(true);
  });

  it("does not open through a chat it was re-pointed away from while the document was read", async () => {
    const release = hold(DOC, declaring(spec.surface));
    documents.set(OTHER_DOC, declaring());
    const [el, request] = mount(spec, { "data-capabilities-url": DOC });
    document.body.append(chat(spec, { "data-capabilities-url": OTHER_DOC }, "other"));
    await flush();
    el.setAttribute("for", "other");
    await flush();
    release();
    await flush();
    expect(urls(request)).toEqual([]);
  });

  it("follows a document the chat reads again after a failed read, opening once", async () => {
    documents.set(DOC, null);
    const [, request, host] = mount(spec, { "data-capabilities-url": DOC });
    await flush();
    expect(urls(request)).toEqual([]);
    documents.set(DOC, declaring(spec.surface));
    await host.reload();
    await flush();
    expect(reached(request, URL)).toBe(true);
    expect(urls(request)).toHaveLength(1);
  });

  it("does not answer the chat's open-editor event while the document holds it closed", async () => {
    const [, request, host] = mount(spec, { "data-capabilities-url": DOC });
    await flush();
    const asked = ask(host, spec);
    await flush();
    expect(urls(request)).toEqual([]);
    expect(asked.defaultPrevented).toBe(false);
  });

  it("answers the chat's open-editor event once the document declares the surface", async () => {
    documents.set(DOC, declaring(spec.surface));
    const [, , host] = mount(spec, { "data-capabilities-url": DOC });
    await flush();
    expect(ask(host, spec).defaultPrevented).toBe(true);
  });

  it("answers again on an ungated chat it was re-pointed to after a refusal", async () => {
    const [el, request] = mount(spec, { "data-capabilities-url": DOC });
    const other = chat(spec, {}, "other");
    document.body.append(other);
    await flush();
    el.setAttribute("for", "other");
    await flush();
    expect(reached(request, URL)).toBe(true);
    expect(ask(other, spec).defaultPrevented).toBe(true);
  });

  it("keeps answering on an ungated chat after the chat switches thread", async () => {
    const [, , host] = mount(spec, {});
    await flush();
    host.dispatchEvent(
      new CustomEvent(THREAD_EVENT, { detail: {}, bubbles: true, composed: true }),
    );
    await flush();
    expect(ask(host, spec).defaultPrevented).toBe(true);
  });

  it("is not gated under a provider, whose chat reads the entry's capabilities URL", async () => {
    directory = [entry(spec)];
    const home = document.createElement(AGENTS_TAG) as AgUiAgents;
    home.setAttribute("data-agents-url", "/agents/");
    home.setAttribute("agent", "a");
    const host = document.createElement(ELEMENT_TAG) as AgUiChat;
    host.setAttribute("endpoint", "/agent/");
    home.append(host);
    document.body.append(home);
    await flush();
    expect(host.getAttribute("data-capabilities-url")).toBe(DOC);
    const [el, request] = editor(spec, spec.entryKey === null ? { [spec.attribute]: URL } : {});
    home.append(el);
    await flush();
    expect(el.provider).toBe(home);
    expect(reached(request, URL)).toBe(true);
  });
});
