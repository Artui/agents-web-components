import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CAPABILITIES_ERROR_EVENT, ELEMENT_TAG, RUN_FINISHED_EVENT } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import type { CapabilitiesErrorDetail } from "../src/core/events/capabilities_error_detail.js";
import { defineRoutines } from "../src/routines/define_routines.js";
import { makeFakeAgent } from "./helpers/fake_agent.js";
import { settleChunks } from "./helpers/settle_chunks.js";

defineChat();
defineRoutines();

const DOC = "/agent/capabilities/";
const OTHER = "/other/capabilities/";
const DOCUMENT = { contractVersion: 1, surfaces: ["routines"] };

const up = async (): Promise<Response> => Response.json(DOCUMENT);
const down = async (): Promise<Response> => new Response("down", { status: 503 });

/** What the server answers for each document. */
let answers: Record<string, () => Promise<Response>>;
let asked: string[];
/** What the page's one listener on the document heard. */
let heard: CapabilitiesErrorDetail[];

const onError = (event: Event): void => {
  heard.push((event as CustomEvent<CapabilitiesErrorDetail>).detail);
};

beforeEach(() => {
  answers = { [DOC]: down, [OTHER]: up };
  asked = [];
  heard = [];
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubGlobal("fetch", (url: string) => {
    asked.push(url);
    return answers[url]?.() ?? Promise.resolve(Response.json({ routines: [], grantable: [] }));
  });
  document.addEventListener(CAPABILITIES_ERROR_EVENT, onError);
});

afterEach(() => {
  document.removeEventListener(CAPABILITIES_ERROR_EVENT, onError);
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function settle(): Promise<void> {
  for (let i = 0; i < 20; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  await settleChunks();
}

function chat(attributes: Record<string, string> = {}): AgUiChat {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  for (const [name, value] of Object.entries({
    id: "chat",
    endpoint: "/agent/",
    "data-routines-url": "/agent/routines/",
    "data-capabilities-url": DOC,
    ...attributes,
  })) {
    el.setAttribute(name, value);
  }
  return el;
}

async function mount(attributes: Record<string, string> = {}): Promise<AgUiChat> {
  const el = chat(attributes);
  document.body.append(el);
  await settle();
  return el;
}

const routines = (el: AgUiChat) => el.shadowRoot?.querySelector(".header-btn--routines") ?? null;
const documents = () => asked.filter((url) => url === DOC || url === OTHER);

describe("the ag-ui-capabilities-error event", () => {
  it.each<[string, () => Promise<Response>, number]>([
    ["an error status", down, 503],
    ["a body that is not JSON", async () => new Response("<html>"), 200],
    ["a body that is not an object", async () => Response.json([]), 200],
    ["no answer", () => Promise.reject(new TypeError("Failed to fetch")), 0],
  ])("reaches the page once for %s", async (_, answer, status) => {
    answers[DOC] = answer;
    await mount();
    expect(heard).toEqual([{ url: DOC, status }]);
  });

  it.each<[string, unknown]>([
    ["names the surface", DOCUMENT],
    ["names none", { contractVersion: 1, surfaces: [] }],
    ["has no list of surfaces", { contractVersion: 1 }],
  ])("does not fire for a document that %s", async (_, body) => {
    answers[DOC] = async () => Response.json(body);
    await mount();
    expect(documents()).toEqual([DOC]);
    expect(heard).toEqual([]);
  });

  it("does not fire for the failed read of a URL replaced by another read", async () => {
    let fail: () => void = () => {};
    answers[DOC] = () =>
      new Promise((resolve) => {
        fail = () => resolve(new Response("down", { status: 503 }));
      });
    const el = await mount();
    el.setAttribute("data-capabilities-url", OTHER);
    expect(await el.getCapabilities()).toEqual(DOCUMENT);
    fail();
    await settle();
    expect(heard).toEqual([]);
  });

  it("leaves a page that listens too late the answer of getCapabilities(), with no request", async () => {
    const el = await mount();
    expect(await el.getCapabilities()).toBeUndefined();
    expect(documents()).toEqual([DOC]);
  });
});

describe("retryCapabilities()", () => {
  it("brings the surfaces back after a failed read, and keeps the draft", async () => {
    const el = await mount();
    el.draft = "half a question";
    expect(routines(el)).toBeNull();
    answers[DOC] = up;
    expect(await el.retryCapabilities()).toEqual(DOCUMENT);
    expect(routines(el)).not.toBeNull();
    expect(el.draft).toBe("half a question");
    expect(heard).toHaveLength(1);
  });

  it("fires the event again and resolves undefined when the read fails again", async () => {
    const el = await mount();
    expect(await el.retryCapabilities()).toBeUndefined();
    expect(heard).toEqual([
      { url: DOC, status: 503 },
      { url: DOC, status: 503 },
    ]);
    expect(documents()).toEqual([DOC, DOC]);
  });

  it("can be called from a listener of the event", async () => {
    const el = chat();
    el.addEventListener(
      CAPABILITIES_ERROR_EVENT,
      () => {
        answers[DOC] = up;
        void el.retryCapabilities();
      },
      { once: true },
    );
    document.body.append(el);
    await settle();
    expect(documents()).toEqual([DOC, DOC]);
    expect(routines(el)).not.toBeNull();
  });

  it("does nothing after a good read but resolve the document", async () => {
    answers[DOC] = up;
    const el = await mount();
    const button = routines(el);
    asked = [];
    expect(await el.retryCapabilities()).toEqual(DOCUMENT);
    await settle();
    expect(asked).toEqual([]);
    expect(routines(el)).toBe(button);
  });

  it("shares a read in flight, the first one or a retry", async () => {
    let release: (response: Response) => void = () => {};
    const slow = () =>
      new Promise<Response>((resolve) => {
        release = resolve;
      });
    answers[DOC] = slow;
    const el = await mount();
    const first = el.retryCapabilities();
    release(await down());
    expect(await first).toBeUndefined();
    const both = [el.retryCapabilities(), el.retryCapabilities()];
    release(await up());
    expect(await Promise.all(both)).toEqual([DOCUMENT, DOCUMENT]);
    expect(documents()).toEqual([DOC, DOC]);
  });

  it("asks nothing before the chat is on the page, or before its first read", async () => {
    const el = chat();
    expect(await el.retryCapabilities()).toBeUndefined();
    expect(asked).toEqual([]);
    document.body.append(el);
    const early = el.retryCapabilities();
    expect(asked).toEqual([]);
    expect(await early).toBeUndefined();
    await settle();
    expect(documents()).toEqual([DOC]);
  });

  it("asks nothing off the page, and works again once the chat is back", async () => {
    const el = await mount();
    answers[DOC] = up;
    el.remove();
    expect(await el.retryCapabilities()).toBeUndefined();
    expect(documents()).toEqual([DOC]);
    document.body.append(el);
    await settle();
    expect(documents()).toEqual([DOC]);
    expect(await el.retryCapabilities()).toEqual(DOCUMENT);
    expect(routines(el)).not.toBeNull();
  });

  it("asks nothing without a capabilities URL", async () => {
    const el = await mount({ "data-capabilities-url": "" });
    asked = [];
    expect(await el.retryCapabilities()).toBeUndefined();
    expect(asked).toEqual([]);
    expect(routines(el)).not.toBeNull();
  });

  it("reads the URL the attribute names now, when that changed after the failure", async () => {
    const el = await mount();
    el.setAttribute("data-capabilities-url", OTHER);
    expect(await el.retryCapabilities()).toEqual(DOCUMENT);
    expect(documents()).toEqual([DOC, OTHER]);
    expect(routines(el)).not.toBeNull();
  });

  it("lets a run in flight end before the surfaces come back", async () => {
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
    const el = chat();
    el.agentFactory = () => handle.agent;
    const outcomes: string[] = [];
    el.addEventListener(RUN_FINISHED_EVENT, (event) => {
      outcomes.push((event as CustomEvent<{ outcome: string }>).detail.outcome);
    });
    document.body.append(el);
    await settle();
    void el.sendMessage("hello");
    await settle();
    answers[DOC] = up;
    await el.retryCapabilities();
    await settle();
    expect([handle.abortRuns, el.running, routines(el)]).toEqual([0, true, null]);
    finish();
    await settle();
    expect(outcomes).toEqual(["completed"]);
    expect(routines(el)).not.toBeNull();
  });
});

describe("an <ag-ui-routines> bound to the chat, when either reads again", () => {
  const editor = (attributes: Record<string, string> = {}): HTMLElement => {
    const el = document.createElement("ag-ui-routines");
    for (const [name, value] of Object.entries({ for: "chat", ...attributes })) {
      el.setAttribute(name, value);
    }
    document.body.append(el);
    return el;
  };
  const failed = (el: HTMLElement) =>
    el.shadowRoot?.querySelector<HTMLElement>('[part="editor-retry"]') ?? null;

  it("has the chat fire the event for a press of its Try again that fails", async () => {
    await mount();
    const el = editor();
    await settle();
    expect(heard).toHaveLength(1);
    failed(el)?.click();
    await settle();
    expect(heard).toHaveLength(2);
    expect(documents()).toEqual([DOC, DOC]);
  });

  it("opens when the page retries and the chat takes the surface up", async () => {
    const el = await mount();
    const beside = editor();
    await settle();
    expect(failed(beside)).not.toBeNull();
    answers[DOC] = up;
    await el.retryCapabilities();
    await settle();
    expect(failed(beside)).toBeNull();
    expect(documents()).toEqual([DOC, DOC]);
  });

  it("waits for its own button, which asks nothing more, when the chat had nothing to take up", async () => {
    const el = chat();
    el.removeAttribute("data-routines-url");
    document.body.append(el);
    const beside = editor({ "data-routines-url": "/agent/routines/" });
    await settle();
    answers[DOC] = async () => Response.json(DOCUMENT);
    await el.retryCapabilities();
    await settle();
    expect(failed(beside)).not.toBeNull();
    failed(beside)?.click();
    await settle();
    expect(failed(beside)).toBeNull();
    expect(documents()).toEqual([DOC, DOC]);
  });
});
