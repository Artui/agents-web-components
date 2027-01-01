import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgUiAgents } from "../src/agents/ag_ui_agents.js";
import { defineAgents } from "../src/agents/define_agents.js";
import type { AgentEntry } from "../src/agents/types.js";
import {
  AGENTS_TAG,
  CUSTOM_AGENT_EVENT,
  ELEMENT_TAG,
  OPEN_EDITOR_EVENT,
  SKILL_DRAFT_EVENT,
  SKILLS_CHANGED_CUSTOM_NAME,
  SKILLS_TAG,
  SUBMIT_EVENT,
} from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import type { OpenEditorDetail } from "../src/core/events/open_editor_detail.js";
import type { AgUiSkills } from "../src/skills/ag_ui_skills.js";
import { defineSkills } from "../src/skills/define_skills.js";
import recorded from "./fixtures/skill_editor.json";
import { finishedRun, type Live, live, Server, THREADS } from "./helpers/detached_server.js";

const EDITOR = "/a/skills/editor/";
const LIST = `${EDITOR}?include=readonly`;
const CATALOG = "/a/skills/";
const REPORT = recorded.answers.list.body.skills[0] as Record<string, unknown>;

interface Seen {
  readonly url: string;
  readonly method: string;
  readonly headers: Headers;
}

let seen: Seen[];
let skills: Record<string, unknown>[];

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function install(): void {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const method = init.method ?? "GET";
      seen.push({ url, method, headers: new Headers(init.headers) });
      if (url === "/agents/") {
        const entry: AgentEntry = {
          id: "a",
          name: "a",
          description: "a",
          endpoint: "/a/",
          tools_url: null,
          threads_url: null,
          runs_url: null,
          skills_url: null,
          skill_editor_url: EDITOR,
          attachments_url: null,
          transcribe_url: null,
        };
        return json(200, { agents: [entry] });
      }
      if (url === CATALOG) {
        return json(200, []);
      }
      if (url === EDITOR || url === LIST) {
        return json(200, { skills });
      }
      if (url.startsWith(EDITOR) && method === "PATCH") {
        const body = JSON.parse(init.body as string) as { enabled: boolean };
        return json(200, { ...REPORT, enabled: body.enabled });
      }
      return json(404, {});
    }),
  );
}

async function flush(): Promise<void> {
  for (let i = 0; i < 3; i += 1) {
    for (let j = 0; j < 20; j += 1) {
      await Promise.resolve();
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

function editor(attrs: Record<string, string> = {}): AgUiSkills {
  const el = document.createElement(SKILLS_TAG) as AgUiSkills;
  for (const [name, value] of Object.entries(attrs)) {
    el.setAttribute(name, value);
  }
  return el;
}

function chat(attrs: Record<string, string> = {}): AgUiChat {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.id = "chat";
  el.setAttribute("endpoint", "/a/");
  el.setAttribute("data-start-open", "");
  for (const [name, value] of Object.entries(attrs)) {
    el.setAttribute(name, value);
  }
  return el;
}

function root(el: Element): ShadowRoot {
  return el.shadowRoot as ShadowRoot;
}

function q<T extends Element = HTMLElement>(el: Element, selector: string): T {
  const found = root(el).querySelector<T>(selector);
  if (found === null) {
    throw new Error(`expected ${selector}`);
  }
  return found;
}

function buttons(el: Element): string[] {
  return [...root(el).querySelectorAll(".panel-view-body button, .panel-view-footer button")].map(
    (button) => button.textContent ?? "",
  );
}

function byText(el: Element, text: string): HTMLButtonElement {
  const found = [...root(el).querySelectorAll<HTMLButtonElement>("button")].find(
    (button) => button.textContent === text,
  );
  if (found === undefined) {
    throw new Error(`expected a button "${text}"`);
  }
  return found;
}

function editorGets(): number {
  return seen.filter((s) => s.url === LIST && s.method === "GET").length;
}

describe("<ag-ui-skills>", () => {
  beforeAll(() => {
    defineChat();
    defineAgents();
    defineSkills();
  });

  beforeEach(() => {
    document.body.replaceChildren();
    sessionStorage.clear();
    seen = [];
    skills = [];
    install();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("alone, draws the empty state with Write it yourself and no draft button", async () => {
    const el = editor({ "data-skill-editor-url": EDITOR, "data-csrf-token": "tok" });
    document.body.append(el);
    await flush();
    expect(q(el, ".panel-view-title").textContent).toBe("Skills");
    expect(q(el, ".header-btn--back").hidden).toBe(true);
    expect(buttons(el)).toEqual(["Write it yourself"]);
    expect(seen[0]?.headers.get("X-CSRFToken")).toBe("tok");
  });

  it("alone, lists the skills, opens one and steps back, and a write needs no chat", async () => {
    skills = [{ ...REPORT, enabled: false }];
    const el = editor({ "data-skill-editor-url": EDITOR });
    document.body.append(el);
    await flush();
    expect(q(el, ".skill-row-name").textContent).toBe("/weekly-report");
    expect(buttons(el)).not.toContain("Draft one with the agent");
    byText(el, "Turn on").click();
    await flush();
    expect(seen.at(-1)?.method).toBe("PATCH");
    expect(q(el, ".skill-row").className).toBe("skill-row");

    q<HTMLButtonElement>(el, ".skill-row-open").click();
    expect(q(el, ".header-btn--back").hidden).toBe(false);
    expect(q(el, ".header-btn--back").getAttribute("aria-label")).toBe("Back to the skills");
    q<HTMLButtonElement>(el, ".header-btn--back").click();
    expect(q(el, ".panel-view-title").textContent).toBe("Skills");
  });

  it("treats a back at the list as nothing to step back to", async () => {
    const el = editor({ "data-skill-editor-url": EDITOR });
    document.body.append(el);
    await flush();
    q<HTMLButtonElement>(el, ".header-btn--back").click();
    expect(q(el, ".panel-view-title").textContent).toBe("Skills");
    expect(q(el, ".panel-view").hidden).toBe(false);
  });

  it("bound to a chat, refreshes its palette after a write, and reloads on a saved skill", async () => {
    skills = [{ ...REPORT, enabled: false }];
    const host = chat({ "data-skill-editor-url": EDITOR, "data-skills-url": CATALOG });
    const el = editor({ for: "chat" });
    document.body.append(host, el);
    await flush();
    const catalogs = seen.filter((s) => s.url === CATALOG).length;
    byText(el, "Turn on").click();
    await flush();
    expect(seen.filter((s) => s.url === CATALOG).length).toBe(catalogs + 1);

    const before = editorGets();
    host.dispatchEvent(
      new CustomEvent(CUSTOM_AGENT_EVENT, { detail: { name: "other", value: null } }),
    );
    host.dispatchEvent(
      new CustomEvent(CUSTOM_AGENT_EVENT, {
        detail: { name: SKILLS_CHANGED_CUSTOM_NAME, value: null },
      }),
    );
    await flush();
    expect(editorGets()).toBe(before + 1);
  });

  describe("Draft one with the agent", () => {
    type Bind = (el: AgUiSkills, host: AgUiChat) => void;
    const BINDINGS: readonly (readonly [string, Bind])[] = [
      ["for", (el) => el.setAttribute("for", "chat")],
      [
        "the property",
        (el, host) => {
          el.chat = host;
        },
      ],
    ];

    /** A chat with one stored conversation open, and the editor bound to it. */
    async function drafting(bind: Bind = (el) => el.setAttribute("for", "chat")) {
      const host = chat({ "data-skill-editor-url": EDITOR });
      const el = editor();
      document.body.append(host, el);
      bind(el, host);
      await flush();
      const store = host.conversationStore;
      const open = host.threadId as string;
      store.saveMessages(open, [
        { id: "u-1", role: "user", content: "hi" },
        { id: "a-1", role: "assistant", content: "hello" },
      ] as never);
      await host.reload();
      await flush();
      const threads: string[] = [];
      host.addEventListener(SUBMIT_EVENT, () => threads.push(host.threadId as string));
      expect(host.threadId).toBe(open);
      expect(root(host).querySelector(".message--assistant")?.textContent).toBe("hello");
      return { store, open, host, el, threads };
    }

    it.each(BINDINGS)(
      "sends in a new conversation of the chat bound by %s",
      async (_name, bind) => {
        const { store, open, host, el, threads } = await drafting(bind);
        const sent = vi.spyOn(host, "sendMessage");

        byText(el, "Draft one with the agent").click();
        await flush();

        expect(sent.mock.calls).toEqual([["/create-skill"]]);
        expect(threads).toHaveLength(1);
        expect(threads[0]).not.toBe(open);
        expect(root(host).querySelector(".message--user")?.textContent).toBe("/create-skill");
        expect(root(host).activeElement).toBe(q(host, "textarea"));
        const kept = (await store.loadMessages(open)) ?? [];
        expect(kept.map((message) => message.id)).toEqual(["u-1", "a-1"]);
      },
    );

    it("sends one draft for two presses in one task", async () => {
      const { el, threads } = await drafting();

      byText(el, "Draft one with the agent").click();
      byText(el, "Draft one with the agent").click();
      await flush();

      expect(seen.filter((s) => s.url === "/a/")).toHaveLength(1);
      expect(threads).toHaveLength(1);
    });

    it("starts another once the draft has ended", async () => {
      const { el, threads } = await drafting();

      byText(el, "Draft one with the agent").click();
      await flush();
      byText(el, "Draft one with the agent").click();
      await flush();

      expect(seen.filter((s) => s.url === "/a/")).toHaveLength(2);
      expect(new Set(threads).size).toBe(2);
    });

    it("starts another once a draft whose send threw has ended", async () => {
      const { host, el } = await drafting();
      const failure = new Error("the store is full");
      // Not a spy, which would handle the rejection it returns.
      let sent = 0;
      host.sendMessage = () => {
        sent += 1;
        return sent === 1 ? Promise.reject(failure) : Promise.resolve(true);
      };
      const unhandled: unknown[] = [];
      const take = (reason: unknown) => unhandled.push(reason);
      process.on("unhandledRejection", take);

      byText(el, "Draft one with the agent").click();
      await flush();
      byText(el, "Draft one with the agent").click();
      await flush();
      process.off("unhandledRejection", take);

      expect(sent).toBe(2);
      expect(unhandled).toEqual([failure]);
    });

    it("starts one on the next press where a new conversation could not start", async () => {
      const { host, el, threads } = await drafting();
      const failure = new Error("the store is full");
      vi.spyOn(host, "newChat").mockImplementationOnce(() => {
        throw failure;
      });

      expect(() => byText(el, "Draft one with the agent").click()).toThrow(failure);
      await flush();
      expect(threads).toHaveLength(0);

      byText(el, "Draft one with the agent").click();
      await flush();
      expect(threads).toHaveLength(1);
    });

    it("holds nothing for a host that prevented the event", async () => {
      const { host, el } = await drafting();
      const sent = vi.spyOn(host, "sendMessage");
      document.addEventListener(SKILL_DRAFT_EVENT, (event) => event.preventDefault(), {
        once: true,
      });

      byText(el, "Draft one with the agent").click();
      byText(el, "Draft one with the agent").click();
      await flush();

      expect(sent.mock.calls).toEqual([["/create-skill"]]);
    });

    it("leaves the step to a host that prevents the event", async () => {
      const { open, host, el, threads } = await drafting();
      const sent = vi.spyOn(host, "sendMessage");
      const heard: EventTarget[] = [];
      const take = (event: Event) => {
        heard.push(event.target as EventTarget);
        event.preventDefault();
      };
      document.addEventListener(SKILL_DRAFT_EVENT, take);

      byText(el, "Draft one with the agent").click();
      await flush();
      document.removeEventListener(SKILL_DRAFT_EVENT, take);

      expect(heard).toEqual([el]);
      expect(sent).not.toHaveBeenCalled();
      expect(threads).toEqual([]);
      expect(host.threadId).toBe(open);
    });

    it("is heard outside the shadow root of what wraps the element", async () => {
      const { el } = await drafting((bound, host) => {
        bound.chat = host;
      });
      const wrapper = document.createElement("div");
      wrapper.attachShadow({ mode: "open" }).append(el);
      document.body.append(wrapper);
      await flush();
      const heard: Event[] = [];
      const take = (event: Event) => {
        heard.push(event);
        event.preventDefault();
      };
      document.addEventListener(SKILL_DRAFT_EVENT, take);

      byText(el, "Draft one with the agent").click();
      document.removeEventListener(SKILL_DRAFT_EVENT, take);

      expect(heard).toHaveLength(1);
    });

    it("keeps what was typed in the composer", async () => {
      const { host, el } = await drafting();
      const input = q<HTMLTextAreaElement>(host, "textarea");
      input.value = "half a question";

      byText(el, "Draft one with the agent").click();
      await flush();

      expect(input.value).toBe("half a question");
    });

    it("leaves no empty conversation behind when the open one had no message", async () => {
      const { store, open, host, el, threads } = await drafting();
      host.newChat();
      const empty = host.threadId;
      expect(empty).not.toBe(open);

      byText(el, "Draft one with the agent").click();
      await flush();

      const ids = (await store.listThreads()).map((thread) => thread.threadId);
      expect(ids).not.toContain(empty);
      expect(ids).toContain(open);
      expect(threads[0]).not.toBe(empty);
    });
  });

  describe("Draft one with the agent, over runs that stay open", () => {
    afterEach(() => {
      document.body.replaceChildren();
    });

    /**
     * A chat whose runs go on until it lets go of them, and the editor bound to it. `server`
     * holds the chat's requests; a run's stream is in `streams`, in the order they were asked for.
     */
    async function running(attrs: Record<string, string>) {
      const server = new Server();
      const streams: Live[] = [];
      const answer = fetch;
      vi.stubGlobal(
        "fetch",
        vi.fn((url: string, init?: RequestInit) =>
          url.startsWith("/agent/") ? server.handle(url, init) : answer(url, init),
        ),
      );
      for (let i = 0; i < 2; i += 1) {
        server.starts.push((init) => {
          const stream = live(init, "");
          streams.push(stream);
          return stream.response;
        });
      }
      const host = chat({
        endpoint: "/agent/",
        "data-threads-url": THREADS,
        "data-skill-editor-url": EDITOR,
        ...attrs,
      });
      const el = editor({ for: "chat" });
      document.body.append(host, el);
      await flush();
      const signals = () =>
        server.calls.filter((call) => call.url === "/agent/").map((call) => call.init?.signal);
      const press = async () => {
        byText(el, "Draft one with the agent").click();
        await flush();
      };
      return { server, streams, host, signals, press };
    }

    const DETACH: readonly (readonly [string, Record<string, string>])[] = [
      ["without data-detach-runs", {}],
      ["with data-detach-runs", { "data-detach-runs": "" }],
    ];

    it.each(DETACH)("ignores a press while its draft runs, %s", async (_name, attrs) => {
      const { server, host, signals, press } = await running(attrs);
      await press();
      const drafted = host.threadId;

      await press();

      expect(server.starts_()).toHaveLength(1);
      expect(signals()[0]?.aborted).toBe(false);
      expect(host.threadId).toBe(drafted);
    });

    type Leave = (host: AgUiChat) => void;
    const LEAVES: readonly (readonly [string, Leave])[] = [
      ["New chat", (host) => host.newChat()],
      [
        "another conversation",
        (host) => {
          void host.switchThread("t1");
        },
      ],
    ];

    it.each(
      DETACH.flatMap(([how, attrs]) =>
        LEAVES.map(([where, leave]) => [where, how, attrs, leave] as const),
      ),
    )("drafts again after the reader left it for %s, %s", async (_where, _how, attrs, leave) => {
      const { server, host, press } = await running(attrs);
      server.stored.set("t1", [{ id: "u-1", role: "user", content: "hi" }]);
      await press();

      leave(host);
      await flush();
      await press();

      expect(server.starts_()).toHaveLength(2);
    });

    it("starts another once a held draft has finished", async () => {
      const { server, streams, host, press } = await running({});
      await press();

      streams[0]?.push(finishedRun("r1", "Here is one", host.threadId as string));
      streams[0]?.end();
      await flush();
      await press();

      expect(server.starts_()).toHaveLength(2);
    });

    it.each([
      ["stops the run in flight, without data-detach-runs", {}, {}],
      [
        "lets go of the run in flight for the server to finish, with data-detach-runs",
        { "data-detach-runs": "" },
        { detach: true },
      ],
    ])("%s", async (_name, attrs, asked) => {
      const { server, host, signals, press } = await running(attrs);
      void host.sendMessage("Tell me the rest");
      await flush();
      const open = host.threadId;

      await press();

      const [first, second] = server.starts_();
      // A run that asked to detach is what the server keeps once its request is dropped.
      expect(first?.["forwardedProps"]).toEqual(asked);
      expect(signals()[0]?.aborted).toBe(true);
      expect(server.to("cancel/")).toEqual([]);
      expect(second?.["threadId"]).not.toBe(open);
      expect(second?.["messages"]).toMatchObject([{ content: "/create-skill" }]);
    });
  });

  it("sends a list it loaded before its chat appeared through that chat, so the chat's headers go with it", async () => {
    const el = editor({ for: "chat", "data-skill-editor-url": EDITOR });
    document.body.append(el);
    await flush();
    const host = chat();
    host.headers = { Authorization: "Bearer x" };
    document.body.append(host);
    await flush();
    expect(el.chat).toBe(host);
    const lists = seen.filter((s) => s.url === LIST && s.method === "GET");
    expect(lists.at(-1)?.headers.get("Authorization")).toBe("Bearer x");
  });

  it("with the chat's editors external, answers the palette's Manage skills and the header button", async () => {
    const host = chat({
      "data-skill-editor-url": EDITOR,
      "data-skill-editor-button": "",
      "data-editors": "external",
    });
    const el = editor({ for: "chat" });
    const heard: OpenEditorDetail[] = [];
    document.addEventListener(OPEN_EDITOR_EVENT, (event) => {
      heard.push((event as CustomEvent<OpenEditorDetail>).detail);
    });
    document.body.append(host, el);
    await flush();
    q<HTMLButtonElement>(host, ".header-btn--skills").click();
    expect(heard).toEqual([{ editor: "skills", fromConversation: false }]);
    expect(q(host, ".panel-view").hidden).toBe(true);
    expect(root(el).activeElement).toBe(q(el, ".panel-view-title"));
  });

  it("under <ag-ui-agents>, takes the entry's editor URL and the provider's request", async () => {
    const home = document.createElement(AGENTS_TAG) as AgUiAgents;
    home.setAttribute("data-agents-url", "/agents/");
    home.getHeaders = () => ({ "X-Live": "1" });
    home.setAttribute("credentials", "include");
    home.append(chat());
    const el = editor();
    home.append(el);
    document.body.append(home);
    await flush();
    expect(el.url).toBe(EDITOR);
    const sent = seen.find((s) => s.url === EDITOR);
    expect(sent?.headers.get("X-Live")).toBe("1");
  });
});
