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
 * A run joined in a real engine, on the streams django-ag-ui 0.128.0 sends: the whole thread is
 * drawn, and what was drawn stays while the replay is slow, or never comes.
 */

const { secondTurn } = recorded;
const THREAD = "t-second";
/** The thread as the server stores it while its second run is still going. */
const STORED = secondTurn.stored.slice(0, 7);
const TURNS = ["Draw it", "partial answer and the rest", "Tell me the rest"];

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
    const answered = secondTurn.replay.replace(/^data: .*"MESSAGES_SNAPSHOT".*\n\n/m, "");
    expect(answered).not.toBe(secondTurn.replay);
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
