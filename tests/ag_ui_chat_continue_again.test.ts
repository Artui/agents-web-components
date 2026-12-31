import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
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
import { DROPPED, pageCall, type Round, refused, SILENT, says } from "./helpers/scripted_rounds.js";

/** What is on screen once a run that Continue started has failed, and what pressing it again sends. */

/** Three rounds that call the page's tool, which is the limit, then `after`, one for each request. */
const fillsThen =
  (...after: readonly Round[]): Round =>
  (at, input) =>
    (after[at - 3] ?? fillsUntil(3))(at, input);

const answers: Round = () => says("All filled.");

/** An answer cut short. A delta is drawn with the one after it, so there are two. */
const HALF = [...says("Half an ans").slice(0, 2), ...says("Half an ans").slice(1, 2)];

/** Every button that goes on from the results, wherever it stands. */
function continues(el: AgUiChat): HTMLButtonElement[] {
  return [...shadow(el).querySelectorAll("button")].filter(
    ({ textContent }) => textContent === "Continue",
  );
}

function press(el: AgUiChat): Promise<void> {
  const [button] = continues(el);
  if (button === undefined) {
    throw new Error("expected Continue");
  }
  button.click();
  return settle();
}

const retries = (el: AgUiChat): number =>
  shadow(el).querySelectorAll(".message-action--retry").length;

const failures = (el: AgUiChat): string[] =>
  [...shadow(el).querySelectorAll(".message--failed")].map(({ textContent }) => `${textContent}`);

const asks = ({ asked }: Filling, at: number): string[] =>
  (asked[at]?.input.messages ?? []).flatMap(({ role, content }) =>
    role === "user" ? [String(content)] : [],
  );

/** Meet the limit from a message, then press Continue. */
async function continued(
  round: Round,
  attributes?: Readonly<Record<string, string>>,
): Promise<Filling> {
  const chat = mountFilling(round, attributes);
  await chat.el.sendMessage("Fill the form.");
  await settle();
  await press(chat.el);
  return chat;
}

/** Continue is the one way on: it is there once, and nothing would run the page's tools again. */
function expectOnlyContinue(el: AgUiChat): void {
  expect(continues(el)).toHaveLength(1);
  expect(continues(el)[0]?.disabled).toBe(false);
  expect(retries(el)).toBe(0);
  expect(failures(el)).toHaveLength(1);
}

beforeAll(() => {
  defineChat();
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe("a run Continue started, refused by the server", () => {
  it("can be continued again, from the stored results and with no call run twice", async () => {
    const chat = await continued(fillsThen(refused, answers));
    expect(chat.asked).toHaveLength(4);
    expectOnlyContinue(chat.el);

    await press(chat.el);

    expect(chat.asked).toHaveLength(5);
    expect(results(chat, 4)).toEqual(FILLED);
    expect(asks(chat, 4)).toEqual(["Fill the form."]);
    expect(chat.filled).toEqual(["c1", "c2", "c3"]);
    expect(shadow(chat.el).textContent).toContain("All filled.");
    expect(failures(chat.el)).toEqual([]);
    expect(continues(chat.el)).toEqual([]);
    expect(chat.finished.map(({ outcome }) => outcome)).toEqual([
      "round-limit",
      "failed",
      "completed",
    ]);
  });

  it("can be continued after failing twice in a row, with one failure on screen", async () => {
    const chat = await continued(fillsThen(refused, refused, answers));
    await press(chat.el);
    expectOnlyContinue(chat.el);

    await press(chat.el);

    expect(results(chat, 5)).toEqual(FILLED);
    expect(chat.filled).toHaveLength(3);
    expect(shadow(chat.el).textContent).toContain("All filled.");
  });

  it("says once that it failed", async () => {
    const chat = await continued(fillsThen(refused));

    expect(chat.announced).toEqual([
      "Assistant is responding",
      "The agent stopped at its limit of 3 steps.",
      "Assistant is responding",
      "The response failed",
    ]);
  });

  it("can be continued when a host's action started the first run", async () => {
    const chat = mountFilling(fillsThen(refused, answers));
    await chat.el.run({ forwardedProps: { action: "fill" } });
    await settle();
    await press(chat.el);
    expectOnlyContinue(chat.el);

    await press(chat.el);

    expect(results(chat, 4)).toEqual(FILLED);
    expect(chat.asked[4]?.input.forwardedProps).toEqual({});
    expect(chat.filled).toHaveLength(3);
    expect(shadow(chat.el).textContent).toContain("All filled.");
  });

  it("keeps Continue off a host's row of actions, which selects among the built-in ones", async () => {
    const chat = await continued(fillsThen(refused), {
      "data-max-tool-rounds": "3",
      "data-message-actions": "retry",
    });

    expectOnlyContinue(chat.el);
    expect(shadow(chat.el).querySelector(".message-actions")).toBeNull();
  });

  it("takes Retry off what the agent said on the way", async () => {
    const chat = await continued((at) =>
      at < 3 ? [...says(`Field ${at + 1}.`), ...pageCall(`c${at + 1}`)] : refused(),
    );

    expectOnlyContinue(chat.el);
  });

  it("leaves a file waiting in the composer where it is", async () => {
    const chat = mountFilling(fillsThen(refused, answers), undefined, (el) => {
      el.uploadHandler = async () => ({ id: "f1", name: "a.txt", mime: "text/plain", size: 1 });
    });
    await chat.el.sendMessage("Fill the form.");
    await settle();
    await press(chat.el);
    await chat.el.attachFile(new File(["a"], "a.txt", { type: "text/plain" }));
    await press(chat.el);

    expect(shadow(chat.el).querySelector(".attachment-tray")?.textContent).toContain("a.txt");
  });

  it("draws the host's words for the failure, with Continue under them", async () => {
    const chat = mountFilling(fillsThen(refused), undefined, (el) => {
      el.formatRunError = ({ status }) => `Failed with ${status}.`;
    });
    await chat.el.sendMessage("Fill the form.");
    await settle();
    await press(chat.el);

    expect(failures(chat.el)).toEqual(["Failed with 500."]);
    expectOnlyContinue(chat.el);
  });
});

describe("a run Continue started that fails part-way", () => {
  it("keeps the calls it made, and does not run them again", async () => {
    const chat = await continued(
      fillsThen(
        () => pageCall("c4"),
        refused,
        () => pageCall("c5"),
        answers,
      ),
    );
    expect(chat.filled).toEqual(["c1", "c2", "c3", "c4"]);
    expectOnlyContinue(chat.el);

    await press(chat.el);

    expect(results(chat, 5)).toEqual([...FILLED, 'c4: "filled"']);
    expect(results(chat, 6)).toEqual([...FILLED, 'c4: "filled"', 'c5: "filled"']);
    expect(chat.filled).toHaveLength(5);
    const cards = [...shadow(chat.el).querySelectorAll(".tool-call")];
    expect(cards.map((card) => card.getAttribute("data-status"))).toEqual(Array(5).fill("done"));
  });

  it("asks again without the half of an answer it left, on screen and in the request", async () => {
    const chat = await continued(
      fillsThen(() => [...HALF, SILENT], answers),
      { "data-max-tool-rounds": "3", "data-stall-seconds": "0.1" },
    );
    await vi.waitFor(() => {
      expect(failures(chat.el)).toHaveLength(1);
    });
    expect(shadow(chat.el).textContent).toContain("Half an ans");
    expectOnlyContinue(chat.el);

    await press(chat.el);

    expect(chat.asked[4]?.input.messages.at(-1)).toMatchObject({ role: "tool", toolCallId: "c3" });
    expect(shadow(chat.el).textContent).not.toContain("Half an ans");
    expect(shadow(chat.el).textContent).toContain("All filled.");
  });

  it("answers a call the failure kept from running as not finished", async () => {
    const chat = await continued(
      fillsThen(() => [...pageCall("c4"), { type: "RUN_ERROR", message: "Broke." }], answers),
    );
    await press(chat.el);

    expect(chat.filled).toHaveLength(3);
    expect(results(chat, 4).slice(0, 3)).toEqual(FILLED);
    expect(results(chat, 4)[3]).toMatch(/^c4: Not finished/);
    const cards = [...shadow(chat.el).querySelectorAll(".tool-call")];
    expect(cards.at(-1)?.getAttribute("data-status")).toBe("interrupted");
  });

  it("can be continued after its stream dropped", async () => {
    const chat = await continued(fillsThen(() => [...HALF, DROPPED], answers));
    expect(failures(chat.el)).toEqual(["Connection lost"]);
    expectOnlyContinue(chat.el);

    await press(chat.el);

    expect(results(chat, 4)).toEqual(FILLED);
    expect(chat.filled).toHaveLength(3);
  });

  it("can be continued after its stream went silent for data-stall-seconds", async () => {
    const chat = await continued(
      fillsThen(() => [SILENT], answers),
      { "data-max-tool-rounds": "3", "data-stall-seconds": "0.1" },
    );
    await vi.waitFor(() => {
      expect(failures(chat.el)).toEqual(["The response stopped arriving."]);
    });
    expectOnlyContinue(chat.el);

    await press(chat.el);

    expect(results(chat, 4)).toEqual(FILLED);
    expect(shadow(chat.el).textContent).toContain("All filled.");
  });

  it("ends as any run does when the person stops it, with nothing to continue", async () => {
    const chat = await continued(
      fillsThen(() => [SILENT]),
      { "data-max-tool-rounds": "3" },
    );
    await chat.el.stop();
    await settle();

    expect(continues(chat.el)).toEqual([]);
    expect(failures(chat.el)).toEqual([]);
    expect(shadow(chat.el).querySelector(".stopped-note")).not.toBeNull();
    expect(chat.finished.at(-1)?.outcome).toBe("stopped");
  });

  it("meets the limit again as a first run does", async () => {
    const chat = await continued((at) => (at === 3 ? refused() : pageCall(`c${at}`)));
    await press(chat.el);

    expect(chat.asked).toHaveLength(7);
    expect(notices(chat.el)).toHaveLength(1);
    expect(continues(chat.el)).toHaveLength(1);
    expect(failures(chat.el)).toEqual([]);
  });
});

describe("Continue, when the host's getContext throws", () => {
  it("is offered once, and goes on from the stored results", async () => {
    const chat = mountFilling(fillsThen(answers));
    await chat.el.sendMessage("Fill the form.");
    await settle();
    const context = chat.el.getContext;
    chat.el.getContext = () => {
      throw new Error("no page");
    };
    await press(chat.el);
    expect(chat.asked).toHaveLength(3);
    expect(failures(chat.el)).toEqual(["no page"]);
    expectOnlyContinue(chat.el);

    await press(chat.el);
    expect(chat.asked).toHaveLength(3);
    expectOnlyContinue(chat.el);

    chat.el.getContext = context;
    await press(chat.el);

    expect(results(chat, 3)).toEqual(FILLED);
    expect(chat.filled).toHaveLength(3);
    expect(shadow(chat.el).textContent).toContain("All filled.");
  });
});

describe("a failed run Continue started, left behind", () => {
  it("goes with the next message, which carries the results", async () => {
    const chat = await continued(fillsThen(refused, answers));
    await chat.el.sendMessage("Leave the rest.");
    await settle();

    expect(continues(chat.el)).toEqual([]);
    expect(results(chat, 4)).toEqual(FILLED);
    expect(asks(chat, 4)).toEqual(["Fill the form.", "Leave the rest."]);
  });

  it.each([
    ["is refused", 1],
    ["could not start, as getContext threw", 0],
  ])("gives way to the next message's own Retry when that %s", async (_, asked) => {
    const chat = await continued(fillsThen(refused, refused, answers));
    const context = chat.el.getContext;
    if (asked === 0) {
      chat.el.getContext = () => {
        throw new Error("no page");
      };
    }
    await chat.el.sendMessage("Leave the rest.");
    await settle();
    expect(chat.asked).toHaveLength(4 + asked);
    expect(continues(chat.el)).toEqual([]);
    expect(retries(chat.el)).toBe(1);

    chat.el.getContext = context;
    await chat.el.retryLastTurn();
    await settle();

    expect(results(chat, 4 + asked)).toEqual(FILLED);
    expect(asks(chat, 4 + asked)).toEqual(["Fill the form.", "Leave the rest."]);
    expect(chat.filled).toHaveLength(3);
  });

  it("leaves a host's own action its Retry", async () => {
    const chat = await continued(fillsThen(refused, refused));
    await chat.el.run({ forwardedProps: { action: "save" } });
    await settle();

    expect(continues(chat.el)).toEqual([]);
    expect(retries(chat.el)).toBe(1);
  });

  it("leaves a turn the host asks again its Retry", async () => {
    const chat = await continued(fillsThen(refused, refused));
    await chat.el.retryLastTurn();
    await settle();

    expect(results(chat, 4)).toEqual([]);
    expect(continues(chat.el)).toEqual([]);
    expect(retries(chat.el)).toBe(1);
  });

  it("is drawn again by a reload, and gives way to the next message's own Retry", async () => {
    const chat = await continued(fillsThen(refused, refused));
    await chat.el.reload();
    expectOnlyContinue(chat.el);
    await chat.el.sendMessage("Leave the rest.");
    await settle();

    expect(continues(chat.el)).toEqual([]);
    expect(retries(chat.el)).toBe(1);
  });

  it.each([
    ["New chat", (el: AgUiChat) => el.newChat()],
    ["a switch of thread", (el: AgUiChat) => el.switchThread("another")],
  ])("is not carried past %s", async (_, leave) => {
    const chat = await continued(fillsThen(refused, refused));
    await leave(chat.el);
    await settle();
    expect(continues(chat.el)).toEqual([]);

    await chat.el.sendMessage("Hello.");
    await settle();
    expect(continues(chat.el)).toEqual([]);
    expect(retries(chat.el)).toBe(1);
  });

  it("stops with the conversation a host's store replaced as it saved it", async () => {
    const chat = await continued(
      fillsThen(() => [...pageCall("c4"), { type: "RUN_ERROR", message: "Broke." }], answers),
    );
    const { el } = chat;
    const store = el.conversationStore;
    const save = vi.spyOn(store, "saveMessages").mockImplementationOnce(() => {
      el.newChat();
      el.appendMessage("assistant", "A new conversation.");
    });
    await press(el);

    expect(save).toHaveBeenCalled();
    expect(chat.asked).toHaveLength(4);
    expect(shadow(el).textContent).toContain("A new conversation.");
    expect(shadow(el).querySelectorAll(".tool-call")).toHaveLength(0);
  });

  it("stops with the conversation a host's renderer replaced as it was drawn again", async () => {
    let leaves = false;
    const chat = mountFilling(fillsThen(refused, answers), undefined, (el) => {
      el.registerTool({
        name: "fill_field",
        description: "Fill a field",
        parameters: { type: "object" },
        handler: () => "filled",
        render: () => {
          if (leaves) {
            leaves = false;
            el.newChat();
          }
          return null;
        },
      });
    });
    await chat.el.sendMessage("Fill the form.");
    await settle();
    await press(chat.el);
    leaves = true;
    await press(chat.el);

    expect(leaves).toBe(false);
    expect(chat.asked).toHaveLength(4);
    expect(shadow(chat.el).querySelectorAll(".tool-call")).toHaveLength(0);
  });
});

describe("a run continued from a checkpoint that met the limit", () => {
  async function resume(el: AgUiChat): Promise<void> {
    el.openCheckpoints();
    await settle();
    (shadow(el).querySelector("textarea") as HTMLTextAreaElement).value = "Fill the form.";
    shadow(el).querySelector<HTMLButtonElement>(".checkpoint-resume")?.click();
    await settle();
  }

  /** The checkpoint's run is `round`'s, resumed from its row; every run list has that row. */
  async function resumed(round: Round): Promise<Filling> {
    const chat = mountFilling(round, {
      "data-max-tool-rounds": "3",
      "data-runs-url": "/agent/runs/",
    });
    const played = globalThis.fetch;
    vi.stubGlobal("fetch", ((input: RequestInfo | URL, init?: RequestInit) => {
      const row = {
        run_id: "r1",
        thread_id: chat.el.threadId,
        parent_run_id: null,
        started_at: "2026-07-27T12:00:00+00:00",
        continuable: true,
      };
      return init?.method === "POST" ? played(input, init) : Response.json({ runs: [row] });
    }) as typeof globalThis.fetch);
    await resume(chat.el);
    return chat;
  }

  it("is continued again from the results after a failure", async () => {
    const chat = await resumed(fillsThen(refused, answers));
    expect(chat.asked[0]?.url).toContain("/resume/r1/");
    await press(chat.el);
    expectOnlyContinue(chat.el);

    await press(chat.el);

    expect(chat.asked[4]?.url).toBe("/agent/");
    expect(results(chat, 4)).toEqual(FILLED);
    expect(asks(chat, 4)).toEqual(["Fill the form."]);
    expect(chat.filled).toHaveLength(3);
  });

  it("has its Retry when it fails itself, after a failed run Continue started", async () => {
    const chat = await resumed(fillsThen(refused, refused));
    await press(chat.el);
    expectOnlyContinue(chat.el);
    await resume(chat.el);

    expect(chat.asked[4]?.url).toContain("/resume/r1/");
    expect(continues(chat.el)).toEqual([]);
    expect(retries(chat.el)).toBe(1);
  });
});

describe("a run nobody continued", () => {
  it("fails with its Retry, which asks the question again", async () => {
    const chat = mountFilling((at) => (at === 0 ? refused() : says("Hello.")));
    await chat.el.sendMessage("Hello?");
    await settle();
    expect(continues(chat.el)).toEqual([]);
    expect(retries(chat.el)).toBe(1);

    shadow(chat.el).querySelector<HTMLButtonElement>(".message-action--retry")?.click();
    await settle();

    expect(asks(chat, 1)).toEqual(["Hello?"]);
    expect(shadow(chat.el).textContent).toContain("Hello.");
  });

  it("fails with its Retry after one that was continued and answered", async () => {
    const chat = await continued(fillsThen(answers, refused));
    await chat.el.sendMessage("And the next one.");
    await settle();

    expect(continues(chat.el)).toEqual([]);
    expect(retries(chat.el)).toBe(1);
  });
});
