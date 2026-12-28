import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import recorded from "../fixtures/rejoin.json";
import {
  finishedRun,
  json,
  type Live,
  live,
  Server,
  sse,
  THREADS,
} from "../helpers/detached_server.js";

/**
 * A run joined in a real engine, on the streams django-ag-ui 0.130.0 sends: the whole thread is
 * drawn, and what was drawn stays while the replay is slow, or never comes.
 */

const { secondTurn } = recorded;
const THREAD = "t-second";
/** The thread as the server stores it while its second run is still going. */
const STORED = secondTurn.stored.slice(0, 7);
const TURNS = ["Draw it", "partial answer and the rest", "Tell me the rest"];
/** The replay up to its opening snapshot, and what follows. */
const [opening = "", rest = ""] = secondTurn.replay.split(/(?<="MESSAGES_SNAPSHOT".*\n\n)/);

beforeAll(() => {
  defineChat();
});

afterEach(() => {
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function mount(): { el: AgUiChat; server: Server } {
  const server = new Server();
  vi.stubGlobal("fetch", vi.fn(server.handle));
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("data-threads-url", THREADS);
  el.setAttribute("data-detach-runs", "");
  el.setAttribute("data-start-open", "");
  document.body.append(el);
  return { el, server };
}

function transcript(el: AgUiChat): HTMLElement {
  const found = el.shadowRoot?.querySelector<HTMLElement>(".messages");
  if (found === null || found === undefined) {
    throw new Error("no transcript");
  }
  return found;
}

/** Each bubble and answer on screen, top to bottom, with the thoughts folded away. */
function drawn(el: AgUiChat): string[] {
  return [...transcript(el).querySelectorAll<HTMLElement>(".message--user, .message--assistant")]
    .filter((part) => part.offsetHeight > 0)
    .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)
    .map((part) => (part.textContent ?? "").trim());
}

/** The thread opened with its run going, whose replay is what `answer` gives. */
async function opened(answer: (init: RequestInit | undefined) => Response) {
  const { el, server } = mount();
  server.stored.set(THREAD, STORED);
  server.running.add(THREAD);
  server.replays.push(answer);
  await el.switchThread(THREAD);
  return { el, server };
}

/** What was on screen after each change to the transcript, from now on. */
function watch(el: AgUiChat): string[][] {
  const seen: string[][] = [];
  new MutationObserver(() => seen.push(drawn(el))).observe(transcript(el), {
    childList: true,
    subtree: true,
    characterData: true,
  });
  return seen;
}

/** The opening snapshot with a host's own activity in it, which its renderer draws. */
function openingWithCard(): string {
  const card = { id: "card", role: "activity", activityType: "host-card", content: {} };
  return opening.replace('"messages":[', () => `"messages":[${JSON.stringify(card)},`);
}

interface Posted {
  readonly id: string;
  readonly role: string;
  readonly toolCallId?: string;
  readonly content?: unknown;
  readonly metadata?: unknown;
}

function posted(server: Server): Posted[][] {
  return server.starts_().map((body) => body["messages"] as Posted[]);
}

function waiting(el: AgUiChat): string[] {
  const chips = el.shadowRoot?.querySelectorAll<HTMLElement>(".queued-chip") ?? [];
  return [...chips].filter((chip) => chip.offsetHeight > 0).map((chip) => chip.textContent ?? "");
}

/** `text` typed into the composer and sent with Enter, which queues it behind a run. */
function type(el: AgUiChat, text: string): void {
  const input = el.shadowRoot?.querySelector("textarea");
  if (input === null || input === undefined) {
    throw new Error("no composer");
  }
  input.value = text;
  input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
}

/** The last message of each request, which is the question it asks. */
function asked(server: Server): unknown[] {
  return posted(server).map((messages) => messages.at(-1)?.content);
}

describe("joining a run", () => {
  it("shows the whole thread, in order and once", async () => {
    const { el } = await opened(() => sse(secondTurn.replay));

    await vi.waitFor(() => expect(drawn(el)).toEqual([...TURNS, "partial answer and the rest"]));
    expect(el.running).toBe(false);
  });

  it("leaves the thread on screen until a slow replay answers, and never blanks it", async () => {
    let stream: Live | undefined;
    const { el } = await opened((init) => {
      stream = live(init, "");
      return stream.response;
    });
    await vi.waitFor(() => expect(stream).toBeDefined());
    await vi.waitFor(() => expect(drawn(el)).toEqual(TURNS));
    const seen = watch(el);
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(drawn(el)).toEqual(TURNS);

    stream?.push(secondTurn.replay);
    stream?.end();
    await vi.waitFor(() => expect(drawn(el)).toEqual([...TURNS, "partial answer and the rest"]));
    expect(seen.length).toBeGreaterThan(0);
    for (const step of seen) {
      expect(step.slice(0, TURNS.length)).toEqual(TURNS);
    }
  });

  it("keeps the thread on screen when the replay fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { el } = await opened(() => json(503, { error: "down" }));

    await vi.waitFor(() => expect(el.running).toBe(false));
    expect(drawn(el).slice(0, TURNS.length)).toEqual(TURNS);
    expect(transcript(el).querySelector(".message--failed")).not.toBeNull();
  });

  it("sends the next turn on the history the screen shows", async () => {
    const { el, server } = mount();
    await el.switchThread(THREAD);
    // Asked here with the turn before it never loaded, so this page holds only the thread's end.
    // Under a run id of its own: a refusal that names a run this page saw end is not joined.
    const answered = secondTurn.replay
      .replace(/^data: .*"MESSAGES_SNAPSHOT".*\n\n/m, "")
      .replaceAll('"runId":"t-second-2"', '"runId":"t-own"');
    expect(answered).toContain("t-own");
    expect(answered).not.toContain("MESSAGES_SNAPSHOT");
    server.starts.push(
      () => sse(answered),
      () => json(409, { error: "busy", thread_id: THREAD, run_id: "t-second-2" }),
      () => sse(finishedRun("r9", "Afterwards", THREAD)),
    );
    // That turn under the id this page gave it, as the server that was posted it has it.
    server.replays.push(() => {
      const [asked] = (server.starts_()[0]?.["messages"] ?? []) as { id: string }[];
      return sse(secondTurn.replay.replaceAll("u-t-second-2", asked?.id ?? ""));
    });
    await el.sendMessage("Tell me the rest");
    // Refused, since a second tab's run holds the thread: joined, then sent again.
    await el.sendMessage("And then?");
    await vi.waitFor(() => expect(drawn(el)).toContain("Afterwards"));

    const posted = (server.starts_().at(-1)?.["messages"] ?? []) as {
      role: string;
      content?: unknown;
    }[];
    const said = posted
      .filter(({ role, content }) => role !== "tool" && role !== "reasoning" && Boolean(content))
      .map(({ content }) => content);
    expect(said.slice(0, 1)).toEqual(["Draw it"]);
    expect([...said, "Afterwards"]).toEqual(drawn(el));
  });
});

describe("a new question the server refuses because a run holds the thread", () => {
  it("waits in the row at once, before that run is replayed", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { el, server } = mount();
    let replay: Live | undefined;
    server.starts.push(() => json(409, { error: "busy", thread_id: THREAD, run_id: "t-second-2" }));
    server.replays.push((init) => {
      replay = live(init, "");
      return replay.response;
    });
    await el.switchThread(THREAD);
    void el.sendMessage("And then?");

    await vi.waitFor(() => expect(replay).toBeDefined());
    expect(waiting(el)).toEqual(["And then?"]);
    server.starts.push(() => sse(finishedRun("r9", "Afterwards", THREAD)));
    replay?.push(secondTurn.replay);
    replay?.end();
    await vi.waitFor(() => expect(drawn(el)).toContain("Afterwards"));
    expect(posted(server)).toHaveLength(2);
    expect(waiting(el)).toEqual([]);
  });
});

describe("the order of the row when a question is handed back", () => {
  const busy = (run: string) => () => json(409, { error: "busy", thread_id: THREAD, run_id: run });
  const answered = (run: string) => () => sse(finishedRun(run, `Answer ${run}`, THREAD));

  it("puts a refused new question ahead of the ones typed after it, each time", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { el, server } = mount();
    const replays: Live[] = [];
    let refuse = (): void => {};
    const refusal = new Promise<void>((resolve) => {
      refuse = resolve;
    });
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      const response = await server.handle(url, init);
      await (url === "/agent/" ? refusal : undefined);
      return response;
    });
    const joins = (init: RequestInit | undefined) => {
      const replay = live(init, "");
      replays.push(replay);
      return replay.response;
    };
    const end = (replay: Live | undefined): void => {
      replay?.push(secondTurn.replay);
      replay?.end();
    };
    server.starts.push(busy("t-second-2"), busy("t-second-3"));
    server.starts.push(answered("a1"), answered("a2"), answered("a3"));
    server.replays.push(joins, joins);
    await el.switchThread(THREAD);

    type(el, "First");
    await vi.waitFor(() => expect(asked(server)).toEqual(["First"]));
    type(el, "Second");
    type(el, "Third");
    expect(waiting(el)).toEqual(["Second", "Third"]);
    refuse();
    await vi.waitFor(() => expect(waiting(el)).toEqual(["First", "Second", "Third"]));
    await vi.waitFor(() => expect(replays).toHaveLength(1));
    end(replays[0]);
    await vi.waitFor(() => expect(replays).toHaveLength(2));
    expect(asked(server)).toEqual(["First", "First"]);
    expect(waiting(el)).toEqual(["First", "Second", "Third"]);
    end(replays[1]);

    await vi.waitFor(() => expect(drawn(el)).toContain("Answer a3"));
    expect(asked(server)).toEqual(["First", "First", "First", "Second", "Third"]);
    expect(waiting(el)).toEqual([]);
  });
});

describe("a Retry the server refuses because a run holds the thread", () => {
  const FILE = { id: "f1", name: "plan.png", mime: "image/png", size: 1 };
  const ANA = { id: "42", kind: "person", label: "Ana Silva", text: "@Ana Silva" };
  const QUESTION = "Ask @Ana Silva";
  const JOINED = [...TURNS, "partial answer and the rest"];

  function pressRetry(el: AgUiChat): void {
    const buttons = transcript(el).querySelectorAll<HTMLButtonElement>(".message-action--retry");
    [...buttons].at(-1)?.click();
  }

  /** `stream` with the question as the server stores it once a start carrying it was taken. */
  function holding(stream: string, server: Server): string {
    const asked = posted(server)[0]?.at(-1);
    return stream.replace(
      '{"id":"u-t-second-2"',
      () => `${JSON.stringify(asked)},{"id":"u-t-second-2"`,
    );
  }

  /** A question whose send failed, then its Retry refused and the run that holds the thread joined. */
  async function retried(firstSend: () => Response) {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { el, server } = mount();
    let replay: Live | undefined;
    server.starts.push(firstSend, () =>
      json(409, { error: "busy", thread_id: THREAD, run_id: "t-second-2" }),
    );
    server.replays.push((init) => {
      replay = live(init, "");
      return replay.response;
    });
    await el.switchThread(THREAD);
    await el.sendMessage(QUESTION, { attachments: [FILE], mentions: [ANA] });
    pressRetry(el);
    const joined = await vi.waitFor(() => {
      if (replay === undefined) {
        throw new Error("no run joined");
      }
      return replay;
    });
    return { el, server, joined };
  }

  it("waits in the row, whole, and goes out once when that run has ended", async () => {
    const { el, server, joined } = await retried(() => json(503, { error: "down" }));
    // Until the thread as the server has it arrives, the question stays where it was.
    expect(drawn(el).filter((text) => text.startsWith(QUESTION))).toHaveLength(1);
    expect(waiting(el)).toEqual([]);

    joined.push(opening);
    await vi.waitFor(() => expect(waiting(el)).toEqual([QUESTION]));
    expect(drawn(el)).toEqual(TURNS);
    server.starts.push(() => sse(finishedRun("r9", "Asked her", THREAD)));
    joined.push(rest);
    joined.end();

    await vi.waitFor(() => expect(drawn(el)).toContain("Asked her"));
    await vi.waitFor(() => expect(el.running).toBe(false));
    expect(waiting(el)).toEqual([]);
    expect(posted(server)).toHaveLength(3);
    const sent = posted(server)[2] ?? [];
    expect(sent.at(-1)).toMatchObject({
      content: QUESTION,
      metadata: { attachments: [FILE], mentions: [ANA] },
    });
    expect(sent.filter(({ content }) => content === QUESTION)).toHaveLength(1);
    const bubbles = drawn(el).filter((text) => text.startsWith(QUESTION));
    expect(bubbles).toHaveLength(1);
    expect(bubbles[0]).toContain(FILE.name);
    expect(transcript(el).querySelector(".mention")?.textContent).toBe(ANA.text);
  });

  it.each([
    ["the failed send had reached it", () => json(503, { error: "down" })],
    ["it had answered", () => sse(finishedRun("r1", "Asked her", THREAD))],
  ])("does not go out again when the server holds the question: %s", async (_name, firstSend) => {
    const { el, server, joined } = await retried(firstSend);

    joined.push(holding(secondTurn.replay, server));
    joined.end();

    await vi.waitFor(() => expect(drawn(el)).toHaveLength(JOINED.length + 1));
    await vi.waitFor(() => expect(el.running).toBe(false));
    expect(waiting(el)).toEqual([]);
    expect(posted(server)).toHaveLength(2);
    expect(drawn(el).filter((text) => text.startsWith(QUESTION))).toHaveLength(1);
  });

  it("goes out ahead of a question typed while the thread was on its way", async () => {
    const { el, server, joined } = await retried(() => json(503, { error: "down" }));
    type(el, "Second question");
    expect(waiting(el)).toEqual(["Second question"]);

    joined.push(opening);
    await vi.waitFor(() => expect(waiting(el)).toEqual([QUESTION, "Second question"]));
    server.starts.push(
      () => sse(finishedRun("r9", "Asked her", THREAD)),
      () => sse(finishedRun("r10", "And that", THREAD)),
    );
    joined.push(rest);
    joined.end();

    await vi.waitFor(() => expect(drawn(el)).toContain("And that"));
    expect(asked(server)).toEqual([QUESTION, QUESTION, QUESTION, "Second question"]);
  });

  it("keeps the question on screen, with its Retry, when joining that run fails", async () => {
    const { el, server, joined } = await retried(() => json(503, { error: "down" }));

    joined.end();

    await vi.waitFor(() => expect(el.running).toBe(false));
    expect(waiting(el)).toEqual([]);
    expect(drawn(el).filter((text) => text.startsWith(QUESTION))).toHaveLength(1);
    server.starts.push(() => sse(finishedRun("r9", "Asked her", THREAD)));
    pressRetry(el);
    await vi.waitFor(() => expect(drawn(el)).toContain("Asked her"));
    expect(posted(server)[2]?.at(-1)).toMatchObject({ content: QUESTION });
  });

  it("asks again and replaces the failure when it is not refused", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { el, server } = mount();
    await el.switchThread(THREAD);
    server.starts.push(
      () => json(503, { error: "down" }),
      () => sse(finishedRun("r9", "Asked her", THREAD)),
    );
    await el.sendMessage(QUESTION, { attachments: [FILE], mentions: [ANA] });
    pressRetry(el);

    await vi.waitFor(() => expect(drawn(el)).toContain("Asked her"));
    expect(transcript(el).querySelector(".message--failed")).toBeNull();
    expect(waiting(el)).toEqual([]);
    const [first, second] = posted(server);
    expect(second).toEqual(first);
    expect(drawn(el)).toHaveLength(2);
  });

  /** The snapshot of the run a Retry joins, which draws a host's own activity as `drawing` does. */
  async function redrawn(drawing: (el: AgUiChat) => void) {
    const { el, server, joined } = await retried(() => json(503, { error: "down" }));
    const saved = vi.spyOn(el.conversationStore, "saveMessages");
    const render = vi.fn(() => {
      drawing(el);
      return document.createElement("p");
    });
    el.registerActivityRenderer({ type: "host-card", render });
    // Would answer a request that should not be made.
    server.starts.push(() => sse(finishedRun("r9", "Asked her", THREAD)));
    joined.push(openingWithCard());
    await vi.waitFor(() => expect(render).toHaveBeenCalled());
    await vi.waitFor(() => expect(el.running).toBe(false));
    await new Promise((resolve) => setTimeout(resolve, 100));
    return { el, server, saved };
  }

  it.each([
    ["removes the chat", (el: AgUiChat) => el.remove()],
    [
      "stops the run",
      (el: AgUiChat) => el.shadowRoot?.querySelector<HTMLButtonElement>(".send")?.click(),
    ],
  ])("sends nothing and keeps the question when the redraw %s", async (_name, drawing) => {
    const { el, server, saved } = await redrawn(drawing);

    expect(posted(server)).toHaveLength(2);
    expect(waiting(el)).toEqual([]);
    const [thread, history = []] = saved.mock.lastCall ?? [];
    expect(thread).toBe(THREAD);
    expect(history.filter(({ content }) => content === QUESTION)).toHaveLength(1);
    expect(history.at(-1)).toMatchObject({
      content: QUESTION,
      metadata: { attachments: [FILE], mentions: [ANA] },
    });
    // With the thread the snapshot redrew.
    expect(history.map(({ id }) => id)).toContain("u-t-second-2");
    const last = [...transcript(el).querySelectorAll(".message--user")].at(-1);
    expect(last?.textContent).toContain(QUESTION);
  });
});

describe("a question whose page tool ran before another tab's run took the thread", () => {
  const QUESTION = "Pick the red one";
  const TOOL = "pick_row";
  const CALL = "call-pick";
  const CALLED = [
    { type: "RUN_STARTED", threadId: THREAD, runId: "r1" },
    { type: "TOOL_CALL_START", toolCallId: CALL, toolCallName: TOOL, parentMessageId: "m-call" },
    { type: "TOOL_CALL_ARGS", toolCallId: CALL, delta: "{}" },
    { type: "TOOL_CALL_END", toolCallId: CALL },
    { type: "RUN_FINISHED", threadId: THREAD, runId: "r1" },
  ]
    .map((event) => `data: ${JSON.stringify(event)}\n\n`)
    .join("");

  /** The question's second round, which posts the tool's result, refused and the other run joined. */
  async function refusedAfterItsTool() {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { el, server } = mount();
    const picked = vi.fn(() => "picked row 7");
    el.registerTool({
      name: TOOL,
      description: "Pick a row.",
      parameters: { type: "object", properties: {} },
      handler: picked,
    });
    let replay: Live | undefined;
    server.starts.push(
      () => sse(CALLED),
      () => json(409, { error: "busy", thread_id: THREAD, run_id: "t-second-2" }),
    );
    server.replays.push((init) => {
      replay = live(init, "");
      return replay.response;
    });
    await el.switchThread(THREAD);
    void el.sendMessage(QUESTION);
    const joined = await vi.waitFor(() => {
      if (replay === undefined) {
        throw new Error("no run joined");
      }
      return replay;
    });
    return { el, server, joined, picked };
  }

  it("is in the thread once and goes out once, its result with it", async () => {
    const { el, server, joined, picked } = await refusedAfterItsTool();
    expect(waiting(el)).toEqual([]);
    // As the server has it: the first round, whose call this page was still answering.
    const [, second = []] = posted(server);
    const taken = second.filter(({ role }) => role !== "tool");
    expect(taken).toHaveLength(2);
    joined.push(
      secondTurn.replay.replace(
        '{"id":"u-t-second-2"',
        () => `${JSON.stringify(taken).slice(1, -1)},{"id":"u-t-second-2"`,
      ),
    );
    joined.end();

    await vi.waitFor(() => expect(el.running).toBe(false));
    expect(waiting(el)).toEqual([]);
    expect(posted(server)).toHaveLength(2);
    expect(drawn(el).filter((text) => text === QUESTION)).toHaveLength(1);
    expect(transcript(el).textContent).toContain("picked row 7");
    server.starts.push(() => sse(finishedRun("r9", "Afterwards", THREAD)));
    await el.sendMessage("And then?");

    const sent = posted(server).at(-1) ?? [];
    expect(sent.filter(({ content }) => content === QUESTION)).toHaveLength(1);
    const call = sent.findIndex(({ id }) => id === "m-call");
    expect(sent[call + 1]).toMatchObject({ toolCallId: CALL, content: '"picked row 7"' });
    expect(sent.filter(({ toolCallId }) => toolCallId === CALL)).toHaveLength(1);
    expect(picked).toHaveBeenCalledTimes(1);
  });

  it("waits in the row when the server turns out not to hold it", async () => {
    const { el, server, joined } = await refusedAfterItsTool();
    joined.push(opening);
    await vi.waitFor(() => expect(waiting(el)).toEqual([QUESTION]));
    server.starts.push(() => sse(finishedRun("r9", "Picked", THREAD)));
    joined.push(rest);
    joined.end();

    await vi.waitFor(() => expect(drawn(el)).toContain("Picked"));
    expect(posted(server)).toHaveLength(3);
    expect(posted(server)[2]?.filter(({ content }) => content === QUESTION)).toHaveLength(1);
  });

  it("is kept and not sent when the redraw without it removes the chat", async () => {
    const { el, server, joined } = await refusedAfterItsTool();
    const saved = vi.spyOn(el.conversationStore, "saveMessages");
    el.registerActivityRenderer({
      type: "host-card",
      render: () => {
        el.remove();
        return document.createElement("p");
      },
    });
    server.starts.push(() => sse(finishedRun("r9", "Picked", THREAD)));
    joined.push(openingWithCard());
    await vi.waitFor(() => expect(el.isConnected).toBe(false));
    await vi.waitFor(() => expect(el.running).toBe(false));
    await new Promise((resolve) => setTimeout(resolve, 100));

    expect(posted(server)).toHaveLength(2);
    const history = saved.mock.lastCall?.[1] ?? [];
    expect(history.filter(({ content }) => content === QUESTION)).toHaveLength(1);
  });
});
