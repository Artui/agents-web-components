import type { Message } from "@ag-ui/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import type {
  ClientConversationStore,
  NavigationCheckpoint,
  ThreadMeta,
} from "../src/core/conversation_store.js";
import { defineChat } from "../src/core/define_chat.js";
import type { FooterMessage } from "../src/core/footer_message.js";
import fixture from "./fixtures/model_fallback.json";

defineChat();

const USER: Message = { id: "u1", role: "user", content: "hi" };
const STORED = [USER, ...(fixture.runs.fallback.stored as unknown as Message[])];
const FAILED = [
  { type: "RUN_STARTED", threadId: "t1", runId: "r1" },
  { type: "RUN_ERROR", message: "the model is down" },
]
  .map((event) => `data: ${JSON.stringify(event)}\n\n`)
  .join("");

beforeEach(() => {
  document.body.innerHTML = "";
  sessionStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function store(seed: readonly Message[]): ClientConversationStore {
  let saved = JSON.parse(JSON.stringify(seed)) as Message[];
  return {
    threadId: () => "t1",
    setActiveThread: () => {},
    loadMessages: (): Promise<readonly Message[] | null> =>
      Promise.resolve(saved.length === 0 ? null : saved),
    saveMessages: (_threadId: string, messages: readonly Message[]): void => {
      saved = [...messages];
    },
    loadCheckpoint: (): NavigationCheckpoint | null => null,
    saveCheckpoint: () => {},
    clear: () => {},
    listThreads: (): Promise<readonly ThreadMeta[]> => Promise.resolve([]),
    renameThread: () => {},
  };
}

async function settle(): Promise<void> {
  for (let i = 0; i < 8; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

function shadow(el: AgUiChat): ShadowRoot {
  return el.shadowRoot as ShadowRoot;
}

type Setup = (el: AgUiChat) => void;

function mount(seed: readonly Message[], setup: Setup): AgUiChat {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("data-start-open", "");
  el.conversationStore = store(seed);
  setup(el);
  document.body.appendChild(el);
  return el;
}

async function live(setup: Setup, sse = fixture.runs.fallback.sse): Promise<AgUiChat> {
  vi.stubGlobal(
    "fetch",
    vi.fn(() =>
      Promise.resolve(
        new Response(sse, { status: 200, headers: { "Content-Type": "text/event-stream" } }),
      ),
    ),
  );
  const el = mount([], setup);
  await settle();
  await el.sendMessage("hi");
  await settle();
  return el;
}

async function restored(setup: Setup): Promise<AgUiChat> {
  const el = mount(STORED, setup);
  await settle();
  return el;
}

function footers(el: AgUiChat): string[] {
  return Array.from(shadow(el).querySelectorAll(".message-footer"), (f) => f.outerHTML);
}

function note(text: string): Setup {
  return (el) => {
    el.setAttribute("data-answer-note", text);
  };
}

function hooked(seen: FooterMessage[]): Setup {
  return (el) => {
    el.setAttribute("data-answer-note", "From your data");
    el.renderMessageFooter = (message) => {
      seen.push(message);
      const tag = document.createElement("small");
      tag.textContent = `answer ${message.id ?? "?"}: ${message.content}`;
      return tag;
    };
  };
}

describe("the note and footer under each answer", () => {
  it("draws the note under the live answer, after its action row", async () => {
    const el = await live(note("From your data"));
    const footer = shadow(el).querySelector(".message-footer") as HTMLElement;
    expect(footer.getAttribute("part")).toBe("message-footer");
    expect(footer.querySelector(".answer-note")?.getAttribute("part")).toBe("answer-note");
    expect(footer.textContent).toBe("From your data");
    expect(footer.previousElementSibling?.classList.contains("message-actions")).toBe(true);
    expect(footer.previousElementSibling?.previousElementSibling?.textContent).toContain(
      "from the spare",
    );
  });

  it("draws the same note under the restored answer", async () => {
    const live1 = await live(note("From your data"));
    const drawnLive = footers(live1);
    document.body.innerHTML = "";
    const el = await restored(note("From your data"));
    expect(footers(el)).toEqual(drawnLive);
    expect(drawnLive).toHaveLength(1);
  });

  it("hands the hook the answer, live and restored, and draws the same footer for both", async () => {
    const seenLive: FooterMessage[] = [];
    const drawnLive = footers(await live(hooked(seenLive)));
    document.body.innerHTML = "";
    const seenRestored: FooterMessage[] = [];
    const drawnRestored = footers(await restored(hooked(seenRestored)));

    const metadata = { model_id: "function:function::spare", model_fallback: true };
    expect(seenLive).toEqual([{ id: "m0", content: "from the spare", metadata, restored: false }]);
    expect(seenRestored).toEqual([
      { id: "m0", content: "from the spare", metadata, restored: true },
    ]);
    expect(drawnRestored).toEqual(drawnLive);
    expect(drawnLive[0]).toContain("answer m0: from the spare");
  });

  it("hands a restored answer with an empty or non-string id no id", async () => {
    const answers = STORED.filter((message) => message.role === "assistant");
    for (const id of ["", 7]) {
      document.body.innerHTML = "";
      const seen: FooterMessage[] = [];
      const seed = STORED.map((message) =>
        message === answers[0] ? ({ ...message, id } as unknown as Message) : message,
      );
      mount(seed, hooked(seen));
      await settle();
      expect(seen.map((message) => message.id)).toEqual([undefined]);
    }
  });

  it("takes the note's text from a non-empty strings.answerNote", async () => {
    const el = await restored((host) => {
      host.setAttribute("data-answer-note", "From your data");
      host.strings = { answerNote: "Aus Ihren Daten" };
    });
    expect(shadow(el).querySelector(".answer-note")?.textContent).toBe("Aus Ihren Daten");
  });

  it("draws nothing for an empty note, and no footer without a note or a hook", async () => {
    expect(footers(await restored(note("  ")))).toEqual([]);
    document.body.innerHTML = "";
    const el = await restored(() => {});
    expect(footers(el)).toEqual([]);
    expect(shadow(el).querySelector(".message-actions")?.nextElementSibling).toBeNull();
  });

  it("sits straight after the answer when it has no action row", async () => {
    const el = await restored((host) => {
      host.setAttribute("data-answer-note", "From your data");
      host.setAttribute("data-message-actions", "false");
    });
    const footer = shadow(el).querySelector(".message-footer") as HTMLElement;
    expect(footer.previousElementSibling?.classList.contains("message--assistant")).toBe(true);
  });

  it("draws a footer from the hook alone, without a note", async () => {
    const el = await restored((host) => {
      host.renderMessageFooter = () => document.createElement("hr");
    });
    const footer = shadow(el).querySelector(".message-footer") as HTMLElement;
    expect(footer.querySelector(".answer-note")).toBeNull();
    expect(footer.querySelector("hr")).not.toBeNull();
  });

  it("gives a failed run's message neither", async () => {
    const el = await live(hooked([]), FAILED);
    expect(shadow(el).querySelector(".message--failed")).not.toBeNull();
    expect(footers(el)).toEqual([]);
  });

  it("survives a hook that throws, logging it and drawing the note alone", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const el = await restored((host) => {
      host.setAttribute("data-answer-note", "From your data");
      host.renderMessageFooter = () => {
        throw new Error("boom");
      };
    });
    expect(footers(el)).toHaveLength(1);
    expect(shadow(el).querySelector(".message-footer")?.textContent).toBe("From your data");
    expect(warn).toHaveBeenCalledWith(
      "ag-ui-chat: render failed for message footer",
      expect.any(Error),
    );
  });

  it("disposes each drawn node once, on a new chat and on disconnect", async () => {
    const disposed: Node[] = [];
    const setup: Setup = (host) => {
      host.renderMessageFooter = () => document.createElement("small");
      host.disposeMessageFooter = (node) => {
        disposed.push(node);
      };
    };
    const el = await restored(setup);
    const first = shadow(el).querySelector(".message-footer small");
    el.newChat();
    expect(disposed).toEqual([first]);
    el.newChat();
    expect(disposed).toHaveLength(1);

    const again = await restored(setup);
    const second = shadow(again).querySelector(".message-footer small");
    again.remove();
    expect(disposed).toEqual([first, second]);
  });

  it("logs a dispose that throws and carries on", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const el = await restored((host) => {
      host.renderMessageFooter = () => document.createElement("small");
      host.disposeMessageFooter = () => {
        throw new Error("boom");
      };
    });
    el.remove();
    expect(warn).toHaveBeenCalledWith(
      "ag-ui-chat: dispose failed for message footer",
      expect.any(Error),
    );
  });

  it("disposes nothing without a dispose hook", async () => {
    const el = await restored((host) => {
      host.renderMessageFooter = () => document.createElement("small");
    });
    expect(() => {
      el.remove();
    }).not.toThrow();
  });
});
