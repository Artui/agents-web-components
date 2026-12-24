import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { holdPlace } from "../../src/ui/transcript/hold_place.js";

/**
 * A run the server started and ended between two checks is drawn under a person
 * who asked for nothing: their draft, their place in the transcript and their
 * focus stay as they were.
 *
 * A browser test because happy-dom lays nothing out, so it has no scroll
 * position to lose and fires no scroll event.
 */

const THREADS = "/agent/threads/";
const NEW_ANSWER = "The report is in";

/** The server: one thread, its messages, and the run its log names. */
class Server {
  runId = "r1";
  second = 1;
  messages = Array.from({ length: 40 }, (_, turn) => ({
    id: `m${turn}`,
    role: turn % 2 === 0 ? "user" : "assistant",
    content: `Turn ${turn}, long enough to fill a line of the transcript.`,
  }));
  /** What the next load of the thread waits for. */
  hold: Promise<void> | null = null;
  /** Whether the loads of the thread answer `503`. */
  refuses = false;
  /** How many times the thread was asked for. */
  loads = 0;
  /** Resolves each list the chat is waiting for, so a test says when it hears of a change. */
  #tell: (() => void) | null = null;

  handle = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = String(input);
    if (url === THREADS) {
      return this.#list(init);
    }
    if (url.includes("/events/")) {
      return Response.json({ thread_id: "t1", run_id: this.runId, status: "idle", events: [] });
    }
    const { messages } = this;
    if (url === `${THREADS}t1/`) {
      this.loads += 1;
      await this.hold;
      if (this.refuses) {
        return Response.json({}, { status: 503 });
      }
    }
    return Response.json({ messages });
  };

  /** Hold the loads of the thread until the function returned is called. */
  holdLoads(): () => void {
    let release!: () => void;
    this.hold = new Promise((resolve) => {
      release = resolve;
    });
    return release;
  }

  /** End a run on the thread and say so in the list. */
  endRun(): void {
    this.runId = "r2";
    this.second += 1;
    this.messages = [...this.messages, { id: "m-r2", role: "assistant", content: NEW_ANSWER }];
    this.#tell?.();
  }

  #list(init: RequestInit | undefined): Response {
    if (new Headers(init?.headers).get("accept") !== "text/event-stream") {
      return Response.json({ threads: [this.#row()] });
    }
    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      start: (controller) => {
        this.#tell = () =>
          controller.enqueue(
            encoder.encode(
              `id: "e${this.second}"\ndata: ${JSON.stringify({ threads: [this.#row()] })}\n\n`,
            ),
          );
        this.#tell();
      },
    });
    return new Response(body, { headers: { "Content-Type": "text/event-stream" } });
  }

  #row(): Record<string, unknown> {
    return {
      thread_id: "t1",
      title: "Report",
      updated_at: `2026-01-01T00:00:0${this.second}.000000+00:00`,
      preview: "",
      status: "idle",
      last_read_at: null,
    };
  }
}

async function open(): Promise<{ el: AgUiChat; server: Server; root: ShadowRoot }> {
  const server = new Server();
  vi.stubGlobal("fetch", vi.fn(server.handle));
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("placement", "embedded");
  el.setAttribute("data-threads-url", THREADS);
  el.setAttribute("data-detach-runs", "");
  el.setAttribute("data-thread-status", "stream");
  el.setAttribute("data-attachments-url", "/agent/attachments/");
  el.style.height = "480px";
  document.body.append(el);
  await el.switchThread("t1");
  const root = el.shadowRoot as ShadowRoot;
  await vi.waitFor(() => expect(root.querySelectorAll(".message").length).toBe(40));
  await frames();
  return { el, server, root };
}

/** Two frames: a scroll is heard in the first, and what it changes is drawn by the second. */
async function frames(): Promise<void> {
  for (let i = 0; i < 2; i += 1) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
}

/** End a run and wait until the chat has asked for the thread again, the answer still out. */
async function endRunAndSeeItAsked(server: Server): Promise<void> {
  const asked = server.loads;
  server.endRun();
  await vi.waitFor(() => expect(server.loads).toBe(asked + 1));
  await frames();
}

async function seeIt(root: ShadowRoot): Promise<void> {
  await vi.waitFor(() =>
    expect(root.querySelector(".messages")?.textContent).toContain(NEW_ANSWER),
  );
  await frames();
}

async function endRunAndSeeIt(server: Server, root: ShadowRoot): Promise<void> {
  server.endRun();
  await vi.waitFor(() =>
    expect(root.querySelector(".messages")?.textContent).toContain(NEW_ANSWER),
  );
  await frames();
}

describe("a run that ended between two checks, drawn in the open chat", () => {
  beforeAll(() => {
    defineChat();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  it("keeps the draft, its file, the caret and the composer's focus", async () => {
    const { el, server, root } = await open();
    const input = root.querySelector<HTMLTextAreaElement>(".input") as HTMLTextAreaElement;
    input.focus();
    input.value = "Half a thought";
    input.setSelectionRange(4, 4);
    el.attachFile(new File(["a"], "notes.txt", { type: "text/plain" }));
    await vi.waitFor(() => expect(root.textContent).toContain("notes.txt"));
    await endRunAndSeeIt(server, root);

    expect(input.value).toBe("Half a thought");
    expect(input.selectionStart).toBe(4);
    expect(root.activeElement).toBe(input);
    expect(root.textContent).toContain("notes.txt");
  });

  it("keeps the place of a reader further up, and says there is something below", async () => {
    const { server, root } = await open();
    const messages = root.querySelector<HTMLElement>(".messages") as HTMLElement;
    messages.scrollTop = 200;
    await frames();
    await endRunAndSeeIt(server, root);

    expect(messages.scrollHeight - messages.clientHeight).toBeGreaterThan(400);
    expect(messages.scrollTop).toBe(200);
    expect(root.querySelector<HTMLElement>("[data-missed]")?.dataset["missed"]).toBe("true");
  });

  it("shows a reader at the foot the new answer", async () => {
    const { server, root } = await open();
    const messages = root.querySelector<HTMLElement>(".messages") as HTMLElement;
    await endRunAndSeeIt(server, root);

    const below = messages.scrollHeight - messages.scrollTop - messages.clientHeight;
    expect(messages.scrollTop).toBeGreaterThan(200);
    expect(below).toBeLessThanOrEqual(4);
  });

  it("keeps focus on the control of the transcript that had it", async () => {
    const { server, root } = await open();
    const buttons = (): HTMLElement[] => [
      ...root.querySelectorAll<HTMLElement>(".messages .message-action"),
    ];
    const at = 1;
    const before = buttons()[at];
    before?.focus({ preventScroll: true });
    expect(root.activeElement).toBe(before);
    await endRunAndSeeIt(server, root);

    expect(before?.isConnected).toBe(false);
    expect(root.activeElement).toBe(buttons()[at]);
  });

  it("moves nothing in a thread the person opened while it loaded", async () => {
    const { el, server, root } = await open();
    const messages = root.querySelector<HTMLElement>(".messages") as HTMLElement;
    messages.scrollTop = 200;
    await frames();
    const answer = server.holdLoads();
    await endRunAndSeeItAsked(server);
    expect(root.querySelectorAll(".message").length).toBe(40);
    await el.switchThread("t2");
    await frames();
    const at = messages.scrollTop;
    expect(at).toBeGreaterThan(200);
    answer();
    await new Promise((resolve) => setTimeout(resolve, 50));
    await frames();

    expect(messages.scrollTop).toBe(at);
  });

  it("keeps the messages on screen while the new ones load", async () => {
    const { el, server, root } = await open();
    const answer = server.holdLoads();
    await endRunAndSeeItAsked(server);

    expect(root.querySelectorAll(".message").length).toBe(40);
    // It hides a greeting and moves the composer of a thread with nothing in it.
    expect(el.hasAttribute("data-restoring")).toBe(false);
    answer();
    await seeIt(root);
    expect(root.querySelectorAll(".message").length).toBe(41);
  });

  it("changes nothing when the load is refused", async () => {
    const { el, server, root } = await open();
    const messages = root.querySelector<HTMLElement>(".messages") as HTMLElement;
    messages.scrollTop = 200;
    await frames();
    const before = messages.innerHTML;
    server.refuses = true;
    await endRunAndSeeItAsked(server);
    await new Promise((resolve) => setTimeout(resolve, 50));
    await frames();

    expect(messages.innerHTML).toBe(before);
    expect(messages.scrollTop).toBe(200);
    expect(el.hasAttribute("data-empty")).toBe(false);
  });

  it("keeps the place a reader scrolled to while it loaded", async () => {
    const { server, root } = await open();
    const messages = root.querySelector<HTMLElement>(".messages") as HTMLElement;
    messages.scrollTop = 200;
    await frames();
    const answer = server.holdLoads();
    await endRunAndSeeItAsked(server);
    messages.scrollTop = 500;
    await frames();
    answer();
    await seeIt(root);

    expect(messages.scrollTop).toBe(500);
  });

  it.each(["the composer", "a field of the host's page"])(
    "leaves focus on %s when the person moved it there while it loaded",
    async (target) => {
      const { server, root } = await open();
      const field = document.createElement("input");
      document.body.append(field);
      const composer = root.querySelector<HTMLTextAreaElement>(".input") as HTMLTextAreaElement;
      root.querySelector<HTMLElement>(".messages .message-action")?.focus({ preventScroll: true });
      const answer = server.holdLoads();
      await endRunAndSeeItAsked(server);
      const chosen = target === "the composer" ? composer : field;
      chosen.focus();
      answer();
      await seeIt(root);

      expect(chosen.matches(":focus")).toBe(true);
    },
  );
});

describe("holdPlace", () => {
  it("takes focus from nothing that has it by the time the transcript is redrawn", () => {
    const viewport = document.createElement("div");
    viewport.innerHTML = '<button class="copy">Copy</button>';
    const field = document.createElement("input");
    document.body.append(viewport, field);
    viewport.querySelector("button")?.focus();
    const putBack = holdPlace(viewport);
    viewport.innerHTML = '<button class="copy">Copy</button>';
    field.focus();
    putBack();

    expect(document.activeElement).toBe(field);
    viewport.remove();
    field.remove();
  });

  it("focuses nothing when the control in that place is of another kind", () => {
    const viewport = document.createElement("div");
    viewport.innerHTML = '<button class="copy">Copy</button>';
    document.body.append(viewport);
    viewport.querySelector("button")?.focus();
    const putBack = holdPlace(viewport);
    viewport.innerHTML = '<button class="retry">Retry</button>';

    expect(putBack()).toBe(false);
    expect(document.activeElement).toBe(document.body);
    viewport.remove();
  });
});
