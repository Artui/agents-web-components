import type { Message } from "@ag-ui/core";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import {
  type ClientConversationStore,
  SessionStorageStore,
} from "../src/core/conversation_store.js";
import { defineChat } from "../src/core/define_chat.js";
import { RemoteConversationStore } from "../src/core/remote_conversation_store.js";
import {
  FILLED,
  type Filling,
  fillsUntil,
  mountFilling,
  notices,
  results,
  settle,
  shadow,
} from "./helpers/filling_chat.js";
import {
  calls,
  continues,
  filledToTheLimit,
  type Held,
  held,
  LIMIT,
  press,
  records,
  reloaded,
  retries,
  SERVED,
  serve,
  statuses,
} from "./helpers/reloaded_chat.js";
import {
  pageCall,
  type Round,
  refused,
  SILENT,
  says,
  UNANSWERED,
} from "./helpers/scripted_rounds.js";

/** Continue after a page reload in the same tab: where it is there again, and where it is not. */

const answers: Round = () => says("All filled.");

/** Three rounds that call the page's tool, which is the limit, then `after`, one for each request. */
const fillsThen =
  (...after: readonly Round[]): Round =>
  (at, input) =>
    (after[at - 3] ?? fillsUntil(3))(at, input);

const failures = (el: AgUiChat): string[] =>
  [...shadow(el).querySelectorAll(".message-failed-text")].map(
    ({ textContent }) => `${textContent}`,
  );

const INTERRUPTED = expect.stringContaining("Not finished") as unknown as string;

beforeAll(() => {
  defineChat();
});

beforeEach(() => {
  // The client logs each failure these tests are about.
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  sessionStorage.clear();
});

describe.each([
  ["this browser", LIMIT, () => undefined],
  [
    "a server that was never sent the last round's results",
    SERVED,
    (asked: Parameters<typeof held>[0]) => held(asked, calls("c3")),
  ],
] as const)("a run at its limit, its thread kept by %s", (_, attributes, server) => {
  it("offers Continue after a reload as it did before, and goes on from the results", async () => {
    const before = await filledToTheLimit(fillsUntil(3), attributes);
    const [said] = notices(before.el).map(({ outerHTML }) => outerHTML);
    const chat = await reloaded(before, answers, attributes, server(before.asked));

    expect(notices(chat.el).map(({ outerHTML }) => outerHTML)).toEqual([said]);
    expect(statuses(chat.el)).toEqual(["done", "done", "done"]);
    expect(continues(chat.el)).toHaveLength(1);
    expect(retries(chat.el)).toBe(0);
    expect(chat.announced).toEqual([]);

    await press(chat.el);

    expect(chat.asked).toHaveLength(1);
    expect(results(chat, 0)).toEqual(FILLED);
    expect(chat.filled).toEqual([]);
    expect(shadow(chat.el).textContent).toContain("All filled.");
    expect(continues(chat.el)).toEqual([]);
    expect(records()).toEqual([]);
  });

  it("sends the results with a message sent in place of Continue", async () => {
    const before = await filledToTheLimit(fillsUntil(3), attributes);
    const chat = await reloaded(before, answers, attributes, server(before.asked));
    await chat.el.sendMessage("Leave it there.");
    await settle();

    expect(results(chat, 0)).toEqual(FILLED);
    expect(continues(chat.el)).toEqual([]);
    expect(records()).toEqual([]);
  });

  it("offers Continue under the failure of a run it started, which goes on without half an answer", async () => {
    const half = says("Half an ans").slice(0, 2);
    const fails: Round = () => [...half, { type: "RUN_ERROR", message: "Broke.", code: "error" }];
    const before = await filledToTheLimit(fillsThen(fails), attributes);
    await press(before.el);
    const said = failures(before.el);
    // The run failed before the server stored any of it.
    const stored = server(before.asked.slice(0, 3));
    const chat = await reloaded(before, answers, attributes, stored);

    expect(said).toHaveLength(1);
    expect(failures(chat.el)).toEqual(said);
    expect(notices(chat.el)).toEqual([]);
    expect(statuses(chat.el)).toEqual(["done", "done", "done"]);
    expect(continues(chat.el)).toHaveLength(1);
    expect(retries(chat.el)).toBe(0);

    await press(chat.el);

    expect(results(chat, 0)).toEqual(FILLED);
    expect(chat.asked[0]?.input.messages.at(-1)?.role).toBe("tool");
    expect(chat.filled).toEqual([]);
    expect(failures(chat.el)).toEqual([]);
    expect(shadow(chat.el).textContent).toContain("All filled.");
  });

  it("offers it again when the run Continue starts after a reload fails too", async () => {
    const before = await filledToTheLimit(fillsUntil(3), attributes);
    const stored = server(before.asked);
    const middle = await reloaded(before, refused, attributes, stored);
    await press(middle.el);
    const chat = await reloaded(middle, answers, attributes, stored);

    expect(failures(chat.el)).toHaveLength(1);
    await press(chat.el);
    expect(results(chat, 0)).toEqual(FILLED);
    expect(chat.filled).toEqual([]);
  });
});

describe("a failed run whose turn the server kept", () => {
  it("goes on from the results the run itself had, and from the one it was sent", async () => {
    const looksUp: Round = () => [
      ...pageCall("s1", "look_up"),
      { type: "TOOL_CALL_RESULT", messageId: "r-s1", toolCallId: "s1", content: "found" },
      ...says("Half").slice(0, 2),
      { type: "RUN_ERROR", message: "Broke.", code: "error" },
    ];
    const before = await filledToTheLimit(fillsThen(looksUp), SERVED);
    await press(before.el);
    const half = { id: "said-Half", role: "assistant", content: "Half" } as Message;
    const kept = before.asked[3]?.input.messages.filter(
      (message) => message.role !== "tool" || message.toolCallId !== "c3",
    );
    const own = calls("s1", "s1-turn", "look_up");
    const chat = await reloaded(before, answers, SERVED, {
      messages: [...(kept ?? []), own, half],
    });

    expect(statuses(chat.el)).toEqual(["done", "done", "done", "done"]);
    await press(chat.el);
    expect(results(chat, 0)).toEqual([...FILLED, "s1: found"]);
  });

  it("says why it failed in the host's words, as it did before", async () => {
    const words = (el: AgUiChat): void => {
      el.formatRunError = ({ code, status, message }) => `${code} ${status} ${message}`;
    };
    const coded: Round = () => Response.json({ error: "Too many.", code: "busy" }, { status: 429 });
    const before = await filledToTheLimit(fillsThen(coded), LIMIT, words);
    await press(before.el);
    const chat = await reloaded(before, answers, LIMIT, undefined, words);

    expect(failures(before.el)).toEqual(["busy 429 Too many."]);
    expect(failures(chat.el)).toEqual(["busy 429 Too many."]);
  });

  it("keeps what the run was sent when it failed before its request went out", async () => {
    let broken = false;
    const before = await filledToTheLimit(fillsUntil(3), SERVED, (el) => {
      el.getContext = () => {
        if (broken) {
          throw new Error("No context.");
        }
        return [];
      };
    });
    broken = true;
    await press(before.el);
    const stored = held(before.asked, calls("c3"));
    const middle = await reloaded(before, answers, SERVED, stored, (el) => {
      el.getContext = () => {
        throw new Error("No context.");
      };
    });
    await press(middle.el);
    const chat = await reloaded(middle, answers, SERVED, stored);
    await press(chat.el);

    expect(results(chat, 0)).toEqual(FILLED);
  });
});

describe("a thread left and opened again in the same tab", () => {
  it("offers Continue again", async () => {
    const chat = await filledToTheLimit(fillsThen(answers));
    const { threadId } = chat.el;
    chat.el.newChat();
    expect(continues(chat.el)).toEqual([]);
    await chat.el.switchThread(`${threadId}`);

    expect(notices(chat.el)).toHaveLength(1);
    await press(chat.el);
    expect(results(chat, 3)).toEqual(FILLED);
    expect(chat.filled).toHaveLength(3);
  });

  it("offers nothing in another thread", async () => {
    const chat = await filledToTheLimit(fillsThen(answers, answers));
    chat.el.newChat();
    await chat.el.sendMessage("Something else.");
    await settle();
    await chat.el.reload();

    expect(continues(chat.el)).toEqual([]);
  });
});

describe("no Continue after a reload", () => {
  const stops = (el: AgUiChat): void => {
    el.registerTool({
      name: "stops",
      description: "Stopped as it runs",
      parameters: { type: "object" },
      handler: () => {
        void el.stop();
        return "stopped";
      },
    });
  };

  it("for a run stopped while its last page tool ran", async () => {
    const round: Round = (at) => pageCall(`c${at + 1}`, at === 2 ? "stops" : undefined);
    const before = await filledToTheLimit(round, LIMIT, stops);
    expect(records()).toEqual([]);
    const chat = await reloaded(before, answers);

    expect(statuses(chat.el)).toHaveLength(3);
    expect(continues(chat.el)).toEqual([]);
  });

  it("for a continued run that was stopped", async () => {
    const before = await filledToTheLimit(fillsThen(() => [SILENT]));
    await press(before.el);
    await before.el.stop();
    await settle();
    const chat = await reloaded(before, answers);

    expect(continues(chat.el)).toEqual([]);
  });

  it("for a Continue stopped before its request went out", async () => {
    let stop = false;
    const before = await filledToTheLimit(fillsUntil(3), LIMIT, (el) => {
      el.getContext = () => {
        if (stop) {
          void el.stop();
        }
        return [];
      };
    });
    stop = true;
    await press(before.el);

    expect(before.asked).toHaveLength(3);
    expect(records()).toEqual([]);
  });

  it("for a run that was still going, whether or not it had started from Continue", async () => {
    const before = await filledToTheLimit(fillsThen(() => [SILENT]));
    await press(before.el);
    expect(records()).toEqual([]);
    const chat = await reloaded(before, answers);

    expect(continues(chat.el)).toEqual([]);
  });

  it("for a run waiting on an approval", async () => {
    const interrupts = [
      { id: "i1", reason: "tool_call", toolCallId: "g1", metadata: { kind: "approval" } },
    ];
    const gated: Round = () => [
      ...pageCall("g1", "book"),
      { type: "RUN_FINISHED", outcome: { type: "interrupt", interrupts } },
    ];
    const before = await filledToTheLimit(fillsThen(gated), SERVED);
    await press(before.el);
    const row = { title: "", updated_at: null, preview: "", status: "waiting", interrupts };
    const chat = await reloaded(before, answers, SERVED, {
      ...held(before.asked, calls("g1", "g1-turn", "book")),
      rows: [{ thread_id: before.el.threadId, ...row }],
    });

    expect(continues(chat.el)).toEqual([]);
    expect(shadow(chat.el).querySelectorAll("[part~=approval-approve]")).toHaveLength(1);
  });

  it.each([
    ["running", []],
    [
      "waiting",
      [{ id: "i1", reason: "tool_call", toolCallId: "z", metadata: { kind: "approval" } }],
    ],
  ])("while the server says the thread is %s", async (status, interrupts) => {
    const before = await filledToTheLimit(fillsUntil(3), SERVED);
    const row = { title: "", updated_at: null, preview: "", status, interrupts };
    const rows = [{ thread_id: before.el.threadId, ...row }];
    const stored = held(before.asked, calls("c3"));
    const chat = await reloaded(before, answers, SERVED, { ...stored, rows });
    // The interrupts are asked for with the thread, the status is heard as the list is drawn.
    expect(continues(chat.el)).toHaveLength(interrupts.length === 0 ? 1 : 0);
    chat.el.openThreads();
    await settle();
    await chat.el.reload();

    expect(statuses(chat.el).slice(0, 3)).toEqual(["done", "done", "done"]);
    expect(continues(chat.el)).toEqual([]);
  });

  it("where the thread list could not be read, so what the run waits on is unknown", async () => {
    const before = await filledToTheLimit(fillsUntil(3), SERVED);
    const stored = held(before.asked, calls("c3"));
    const chat = await reloaded(before, answers, SERVED, stored, () => {
      const played = globalThis.fetch;
      vi.stubGlobal("fetch", ((input: RequestInfo | URL, init?: RequestInit) =>
        String(input).endsWith("/threads/")
          ? Promise.resolve(new Response("", { status: 503 }))
          : played(input, init)) as typeof globalThis.fetch);
    });

    expect(continues(chat.el)).toEqual([]);
    expect(records()).toHaveLength(1);

    serve(stored);
    await chat.el.reload();
    expect(continues(chat.el)).toHaveLength(1);
  });

  it.each([
    ["a message", [{ id: "u2", role: "user", content: "From my phone." }]],
    [
      "an answer",
      [
        { id: "t3", role: "tool", toolCallId: "c3", content: "filled" },
        { id: "a9", role: "assistant", content: "All done elsewhere." },
      ],
    ],
    ["another round", [calls("c4")]],
  ] as [string, Message[]][])("once the history has %s from elsewhere", async (_, newer) => {
    const before = await filledToTheLimit(fillsUntil(3), SERVED);
    const stored: Held = held(before.asked, calls("c3"), ...newer);
    const chat = await reloaded(before, answers, SERVED, stored);

    expect(continues(chat.el)).toEqual([]);
    expect(records()).toEqual([]);
  });

  it("where the page asked for the messages to stay out of the browser", async () => {
    const attributes = { ...SERVED, "data-threads-cache": "false" };
    const before = await filledToTheLimit(fillsUntil(3), attributes);
    expect(continues(before.el)).toHaveLength(1);
    expect(JSON.stringify({ ...sessionStorage })).not.toContain("filled");
    const chat = await reloaded(before, answers, attributes, held(before.asked, calls("c3")));

    expect(continues(chat.el)).toEqual([]);
    await chat.el.sendMessage("Go on.");
    expect(results(chat, 0)).toEqual([...FILLED.slice(0, 2), INTERRUPTED]);
  });

  it("once the page asks for that, letting go of what an earlier page kept", async () => {
    const before = await filledToTheLimit(fillsUntil(3), SERVED);
    expect(records()).toHaveLength(1);
    const attributes = { ...SERVED, "data-threads-cache": "false" };
    const chat = await reloaded(before, answers, attributes, held(before.asked, calls("c3")));

    expect(continues(chat.el)).toEqual([]);
    expect(records()).toEqual([]);
  });

  it("over a host's store that has no place to keep it", async () => {
    const kept = new Map<string, readonly Message[]>();
    const store: ClientConversationStore = {
      threadId: () => "t1",
      loadMessages: async (threadId) => kept.get(threadId) ?? null,
      saveMessages: (threadId, messages) => {
        kept.set(threadId, [...messages]);
      },
      loadCheckpoint: () => null,
      saveCheckpoint: () => {},
      clear: () => {},
      listThreads: async () => [],
      setActiveThread: () => {},
      renameThread: () => {},
    };
    const inject = (el: AgUiChat): void => {
      el.conversationStore = store;
    };
    const before = await filledToTheLimit(fillsUntil(3), LIMIT, inject);
    expect(continues(before.el)).toHaveLength(1);
    const chat = await reloaded(before, answers, LIMIT, undefined, inject);

    expect(statuses(chat.el)).toEqual(["done", "done", "done"]);
    expect(continues(chat.el)).toEqual([]);
    await chat.el.sendMessage("Go on.");
    expect(results(chat, 0)).toEqual(FILLED);
  });

  it("over a server's store wrapped around such a one", async () => {
    const wrap = (el: AgUiChat): void => {
      const local = new SessionStorageStore("help");
      Object.assign(local, { loadContinue: undefined, saveContinue: undefined });
      el.conversationStore = new RemoteConversationStore("/threads/", undefined, local);
    };
    const before = await filledToTheLimit(fillsUntil(3), LIMIT, wrap);
    const stored = held(before.asked, calls("c3"));
    const chat = await reloaded(before, answers, LIMIT, stored, wrap);

    expect(continues(before.el)).toHaveLength(1);
    expect(continues(chat.el)).toEqual([]);
    expect(statuses(chat.el)).toEqual(["done", "done", "interrupted"]);
  });
});

describe("any run that starts, or the end of the thread, forgets it", () => {
  it.each([
    ["a message", (el: AgUiChat) => el.sendMessage("Next.")],
    ["a host's action", (el: AgUiChat) => el.run({ forwardedProps: { action: "go" } })],
    ["Retry", (el: AgUiChat) => el.retryLastTurn()],
  ])("%s", async (_, start) => {
    const chat = await filledToTheLimit(fillsThen(() => [SILENT]));
    expect(records()).toHaveLength(1);
    void start(chat.el);
    await settle();

    expect(chat.asked).toHaveLength(4);
    expect(records()).toEqual([]);
  });

  it("a Continue not answered yet, once it is stopped", async () => {
    const before = await filledToTheLimit(fillsThen(() => [UNANSWERED]));
    await press(before.el);
    expect(records()).toHaveLength(1);
    await before.el.stop();
    await settle();

    expect(records()).toEqual([]);
  });

  it("but not an ordinary run that failed before it started", async () => {
    let broken = false;
    const chat = await filledToTheLimit(fillsUntil(3), LIMIT, (el) => {
      el.getContext = () => {
        if (broken) {
          throw new Error("No context.");
        }
        return [];
      };
    });
    broken = true;
    await chat.el.sendMessage("Next.");
    await settle();

    expect(continues(chat.el)).toEqual([]);
    expect(records()).toHaveLength(1);
  });

  it.each([
    ["this browser", LIMIT],
    ["a server", SERVED],
  ])("deleting the thread, kept by %s", async (_, attributes) => {
    const chat = await filledToTheLimit(fillsUntil(3), attributes);
    chat.el.conversationStore.clear(`${chat.el.threadId}`);

    expect(records()).toEqual([]);
  });
});

/** Load the page again as a browser does, which runs nothing of the page left behind. */
async function loadedAgain(chat: Filling, attributes: Record<string, string>, server?: Held) {
  const left = Object.entries({ ...sessionStorage });
  chat.el.remove();
  await settle();
  sessionStorage.clear();
  for (const [key, value] of left) {
    sessionStorage.setItem(key, String(value));
  }
  return reloaded(chat, answers, attributes, server);
}

describe("a request the server never started a run for", () => {
  /** The limit, then a request that fails, over a server which stored nothing of it. */
  const failing: Round = (at, input) => (at === 3 ? refused() : fillsUntil(3)(at, input));

  it("leaves the results to go on from, where a message was refused", async () => {
    const before = await filledToTheLimit(failing, SERVED);
    await before.el.sendMessage("Go on.");
    await settle();
    expect(continues(before.el)).toEqual([]);
    const stored = held(before.asked.slice(0, 3), calls("c3"));
    const chat = await reloaded(before, answers, SERVED, stored);
    await press(chat.el);

    expect(results(chat, 0)).toEqual(FILLED);
    expect(chat.filled).toEqual([]);
    expect(records()).toEqual([]);
  });

  it.each([
    ["this browser", LIMIT, () => undefined],
    ["a server", SERVED, (chat: Filling) => held(chat.asked.slice(0, 3), calls("c3"))],
  ])("leaves them where Continue was not answered, over %s", async (_, attributes, stored) => {
    const before = await filledToTheLimit(
      fillsThen(() => [UNANSWERED]),
      attributes,
    );
    await press(before.el);
    expect(continues(before.el)).toEqual([]);
    const chat = await loadedAgain(before, attributes, stored(before));
    await press(chat.el);

    expect(results(chat, 0)).toEqual(FILLED);
    expect(chat.filled).toEqual([]);
  });

  it("offers nothing over this browser, whose history has the refused message", async () => {
    const before = await filledToTheLimit(failing);
    await before.el.sendMessage("Go on.");
    await settle();
    const chat = await reloaded(before, answers);

    expect(continues(chat.el)).toEqual([]);
    expect(records()).toEqual([]);
  });
});

describe("one person's results in a tab another person uses next", () => {
  const known = { ...LIMIT, id: "help", "user-key": "ada" };

  it("are gone when the user changes", async () => {
    const chat = await filledToTheLimit(fillsUntil(3), known);
    expect(records()).toHaveLength(1);
    chat.el.setAttribute("user-key", "bob");
    await settle();

    expect(JSON.stringify({ ...sessionStorage })).not.toContain("filled");
    expect(continues(chat.el)).toEqual([]);
  });

  it("are gone when the user signs out", async () => {
    const chat = await filledToTheLimit(fillsUntil(3), known);
    chat.el.removeAttribute("user-key");
    await settle();

    expect(JSON.stringify({ ...sessionStorage })).not.toContain("filled");
  });

  it("are gone when the user changed while the chat was off the page", async () => {
    const chat = await filledToTheLimit(fillsUntil(3), known);
    chat.el.remove();
    chat.el.setAttribute("user-key", "bob");
    document.body.append(chat.el);
    await settle();

    expect(JSON.stringify({ ...sessionStorage })).not.toContain("filled");
    expect(continues(chat.el)).toEqual([]);
  });

  it("stay with the person who was there before the page knew their name", async () => {
    const chat = await filledToTheLimit(fillsUntil(3), { ...LIMIT, id: "help" });
    const [anonymous] = records();
    chat.el.setAttribute("user-key", "ada");
    await settle();
    expect(records()).toHaveLength(1);
    expect(records()).not.toEqual([anonymous]);
    const after = await reloaded(chat, answers, known);

    expect(continues(after.el)).toHaveLength(1);
  });

  it("are not written by a run that ends after the user changed", async () => {
    const save = vi.spyOn(SessionStorageStore.prototype, "saveContinue");
    let done: (value: string) => void = () => {};
    const chat = mountFilling(
      (at) => pageCall(`c${at + 1}`, at === 2 ? "slow" : undefined),
      known,
      (el) => {
        el.registerTool({
          name: "slow",
          description: "Ends when it is let",
          parameters: { type: "object" },
          handler: () =>
            new Promise<string>((resolve) => {
              done = resolve;
            }),
        });
      },
    );
    void chat.el.sendMessage("Fill the form.");
    await settle();
    chat.el.setAttribute("user-key", "bob");
    save.mockClear();
    done("Ada's address");
    await settle();

    expect(save).not.toHaveBeenCalled();
    expect(records()).toEqual([]);
    expect(JSON.stringify({ ...sessionStorage })).not.toContain("Ada");
  });
});

describe("a record that is not one", () => {
  const result = { id: "r", role: "tool", toolCallId: "c3", content: "filled" };
  const good = { ending: { limit: 3 }, turn: [], results: [result] };

  it.each([
    ["no JSON", "{"],
    ["null", "null"],
    ["a list", "[]"],
    ["no ending", JSON.stringify({ ...good, ending: undefined })],
    ["an ending of no known kind", JSON.stringify({ ...good, ending: { error: { message: 1 } } })],
    ["no turn", JSON.stringify({ ...good, turn: 1 })],
    ["no results", JSON.stringify({ ...good, results: {} })],
    ["an empty list of results", JSON.stringify({ ...good, results: [] })],
    ["a result that is null", JSON.stringify({ ...good, results: [null] })],
    ["a result with no id", JSON.stringify({ ...good, results: [{ ...result, id: 1 }] })],
    ["another role", JSON.stringify({ ...good, results: [{ ...result, role: "user" }] })],
    ["no call", JSON.stringify({ ...good, results: [{ ...result, toolCallId: null }] })],
    ["no content", JSON.stringify({ ...good, results: [{ ...result, content: 7 }] })],
  ])("is ignored: %s", async (_, value) => {
    const before = await filledToTheLimit(fillsUntil(3));
    sessionStorage.setItem(records()[0] as string, value);
    const chat = await reloaded(before, answers);

    expect(statuses(chat.el)).toEqual(["done", "done", "done"]);
    expect(continues(chat.el)).toEqual([]);
  });

  it("is used when it is whole, with content in parts and a failure without a code", async () => {
    const before = await filledToTheLimit(fillsUntil(3));
    const parts = [{ type: "text", text: "filled" }];
    sessionStorage.setItem(
      records()[0] as string,
      JSON.stringify({
        ending: { error: { message: "Broke.", code: 5, status: "x" } },
        turn: [],
        results: [{ ...result, content: parts }],
      }),
    );
    const chat = await reloaded(before, answers);

    expect(failures(chat.el)).toEqual(["Broke."]);
    expect(continues(chat.el)).toHaveLength(1);
  });
});
