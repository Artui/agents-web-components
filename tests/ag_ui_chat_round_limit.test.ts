import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { RUN_FINISHED_EVENT } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import type { RunFinishedDetail } from "../src/core/events/run_finished_detail.js";
import {
  pageCall,
  type Round,
  type ScriptedRounds,
  says,
  scriptedRounds,
} from "./helpers/scripted_rounds.js";

/** What a run that used every tool round it may leaves on screen, and what Continue sends. */

interface Mounted extends ScriptedRounds {
  /** The ids of the calls the page's tool ran, in order. */
  readonly filled: string[];
  /** Everything the screen-reader status region said, in order. */
  readonly announced: string[];
  readonly finished: RunFinishedDetail[];
}

/** Every round calls the page's tool, until `rounds` of them have. */
const fillsUntil =
  (rounds: number): Round =>
  (at) =>
    at < rounds ? pageCall(`c${at + 1}`) : says("All filled.");

/** Three results, as the requests carry them. */
const FILLED = ['c1: "filled"', 'c2: "filled"', 'c3: "filled"'];

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 30));

function shadow(el: AgUiChat): ShadowRoot {
  return el.shadowRoot as ShadowRoot;
}

function mount(
  round: Round,
  attributes: Readonly<Record<string, string>> = { "data-max-tool-rounds": "3" },
  prepare: (el: AgUiChat) => void = () => {},
): Mounted {
  const filled: string[] = [];
  const announced: string[] = [];
  const finished: RunFinishedDetail[] = [];
  const mounted = scriptedRounds(
    (fetch) => vi.stubGlobal("fetch", fetch),
    round,
    attributes,
    (el) => {
      el.registerTool({
        name: "fill_field",
        description: "Fill a field",
        parameters: { type: "object" },
        handler: () => {
          filled.push(`c${filled.length + 1}`);
          return "filled";
        },
      });
      prepare(el);
    },
  );
  mounted.el.addEventListener(RUN_FINISHED_EVENT, (event) => {
    finished.push((event as CustomEvent<RunFinishedDetail>).detail);
  });
  const region = shadow(mounted.el).querySelector(".sr-only[role=status]") as HTMLElement;
  new MutationObserver(() => {
    announced.push(region.textContent as string);
  }).observe(region, { childList: true });
  return { ...mounted, filled, announced, finished };
}

function notices(el: AgUiChat): Element[] {
  return [...shadow(el).querySelectorAll(".run-notice--round-limit")];
}

function continueButton(el: AgUiChat): HTMLButtonElement {
  const button = notices(el)[0]?.querySelector("button");
  if (!button) {
    throw new Error("expected the notice's button");
  }
  return button;
}

/** The results `asked` carries, as `id: content`. */
function results({ asked }: Mounted, at: number): string[] {
  return (asked[at]?.input.messages ?? []).flatMap((message) =>
    message.role === "tool" ? [`${message.toolCallId}: ${String(message.content)}`] : [],
  );
}

beforeAll(() => {
  defineChat();
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe("a run that uses every tool round it may", () => {
  it("says so, naming the host's limit, and does not announce an answer", async () => {
    const chat = mount(fillsUntil(Number.POSITIVE_INFINITY));
    await chat.el.sendMessage("Fill the form.");
    await settle();

    expect(chat.asked).toHaveLength(3);
    const words = "The agent stopped at its limit of 3 steps.";
    expect(chat.announced).toEqual(["Assistant is responding", words]);
    expect(notices(chat.el)).toHaveLength(1);
    expect(notices(chat.el)[0]?.querySelector("[part=run-notice-text]")?.textContent).toBe(words);
    expect(continueButton(chat.el).textContent).toBe("Continue");
    expect(continueButton(chat.el).getAttribute("part")).toBe("run-notice-continue");
    expect(chat.finished.map(({ outcome }) => outcome)).toEqual(["round-limit"]);
    expect(chat.el.running).toBe(false);
  });

  it("has nothing moving under the notice", async () => {
    const chat = mount(fillsUntil(Number.POSITIVE_INFINITY));
    await chat.el.sendMessage("Fill the form.");
    await settle();

    expect(notices(chat.el)[0]?.nextElementSibling).toBeNull();
    expect(shadow(chat.el).querySelector(".pending")).toBeNull();
  });

  it("speaks the host's language", async () => {
    const strings = { roundLimitReached: "Nach {n} Schritten angehalten.", continueRun: "Weiter" };
    const chat = mount(fillsUntil(Number.POSITIVE_INFINITY), {
      "data-max-tool-rounds": "2",
      "data-strings": JSON.stringify(strings),
    });
    await chat.el.sendMessage("Fill the form.");
    await settle();

    expect(notices(chat.el)[0]?.textContent).toContain("Nach 2 Schritten angehalten.");
    expect(continueButton(chat.el).textContent).toBe("Weiter");
  });

  it("still ends with what it cost", async () => {
    const usage = [{ provider: "p", model: "m", inputTokens: 5, outputTokens: 1 }];
    const chat = mount((at) => [...pageCall(`c${at + 1}`), { type: "RUN_FINISHED", usage }], {
      "data-max-tool-rounds": "2",
      "show-usage": "",
    });
    await chat.el.sendMessage("Fill the form.");
    await settle();

    expect(notices(chat.el)).toHaveLength(1);
    expect(shadow(chat.el).querySelector(".usage-line")?.textContent).toBe("10 in · 2 out tokens");
  });
});

describe("Continue, under a run that met the limit", () => {
  it("goes on from the results already there, and calls nothing again", async () => {
    const chat = mount(fillsUntil(4));
    await chat.el.sendMessage("Fill the form.");
    await settle();
    continueButton(chat.el).click();
    await settle();

    // The next run has rounds of its own: the fourth call, then the answer.
    expect(chat.asked).toHaveLength(5);
    expect(results(chat, 3)).toEqual(FILLED);
    const said = chat.asked[3]?.input.messages.filter(({ role }) => role === "user");
    expect(said).toHaveLength(1);
    expect(chat.filled).toEqual(["c1", "c2", "c3", "c4"]);
    expect(notices(chat.el)).toHaveLength(0);
    expect(shadow(chat.el).textContent).toContain("All filled.");
    expect(chat.finished.map(({ outcome }) => outcome)).toEqual(["round-limit", "completed"]);
    expect(chat.announced.at(-1)).toBe("Assistant answered");
  });

  it("starts one run however often it is pressed", async () => {
    const chat = mount(fillsUntil(3));
    await chat.el.sendMessage("Fill the form.");
    await settle();
    const button = continueButton(chat.el);
    button.click();
    expect(button.disabled).toBe(true);
    button.disabled = false;
    button.click();
    await settle();

    expect(chat.asked).toHaveLength(4);
  });

  it("offers itself again when the next run meets the limit too", async () => {
    const chat = mount(fillsUntil(Number.POSITIVE_INFINITY));
    await chat.el.sendMessage("Fill the form.");
    await settle();
    continueButton(chat.el).click();
    await settle();

    expect(chat.asked).toHaveLength(6);
    expect(notices(chat.el)).toHaveLength(1);
    expect(continueButton(chat.el).disabled).toBe(false);
  });
});

describe("Continue, when no run could start", () => {
  it("can be pressed again when the host's getContext throws", async () => {
    const chat = mount(fillsUntil(3));
    await chat.el.sendMessage("Fill the form.");
    await settle();
    const context = chat.el.getContext;
    chat.el.getContext = () => {
      throw new Error("no page");
    };
    continueButton(chat.el).click();
    await settle();

    expect(chat.asked).toHaveLength(3);
    expect(notices(chat.el)).toHaveLength(1);
    expect(continueButton(chat.el).disabled).toBe(false);

    chat.el.getContext = context;
    continueButton(chat.el).click();
    await settle();

    expect(chat.asked).toHaveLength(4);
    expect(notices(chat.el)).toHaveLength(0);
    expect(shadow(chat.el).textContent).toContain("All filled.");
  });
});

describe("the limit's notice", () => {
  it("goes when the person sends something else, which carries the results", async () => {
    const chat = mount(fillsUntil(3));
    await chat.el.sendMessage("Fill the form.");
    await settle();
    await chat.el.sendMessage("Leave the rest.");
    await settle();

    expect(notices(chat.el)).toHaveLength(0);
    expect(results(chat, 3)).toEqual(FILLED);
  });

  it("gives way to a message that was waiting for the run to end", async () => {
    const chat = mount((at) => {
      if (at === 2) {
        const input = shadow(chat.el).querySelector(".input") as HTMLTextAreaElement;
        input.value = "And the date.";
        input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      }
      return fillsUntil(3)(at, chat.asked[0]?.input as never);
    });
    await chat.el.sendMessage("Fill the form.");
    await settle();

    expect(chat.asked).toHaveLength(4);
    expect(chat.finished[0]?.outcome).toBe("round-limit");
    expect(notices(chat.el)).toHaveLength(0);
  });

  it("is not drawn when the last allowed round is the one that answers", async () => {
    const chat = mount(fillsUntil(2));
    await chat.el.sendMessage("Fill the form.");
    await settle();

    expect(chat.asked).toHaveLength(3);
    expect(notices(chat.el)).toHaveLength(0);
    expect(chat.finished.map(({ outcome }) => outcome)).toEqual(["completed"]);
  });

  it("is not drawn over a Stop pressed while the last round's tool ran", async () => {
    const chat = mount(
      (at) => pageCall(`c${at + 1}`, at === 2 ? "stops" : undefined),
      { "data-max-tool-rounds": "3" },
      (el) => {
        el.registerTool({
          name: "stops",
          description: "Stopped as it runs",
          parameters: { type: "object" },
          handler: () => {
            void el.stop();
            return "stopped";
          },
        });
      },
    );
    await chat.el.sendMessage("Fill the form.");
    await settle();

    expect(notices(chat.el)).toHaveLength(0);
    expect(chat.finished.map(({ outcome }) => outcome)).toEqual(["stopped"]);
  });

  it("does not come back with a stored conversation, whose results are all there", async () => {
    const chat = mount(fillsUntil(3));
    await chat.el.sendMessage("Fill the form.");
    await settle();
    await chat.el.reload();
    await settle();

    expect(notices(chat.el)).toHaveLength(0);
    const cards = [...shadow(chat.el).querySelectorAll(".tool-call")];
    expect(cards.map((card) => card.getAttribute("data-status"))).toEqual(["done", "done", "done"]);
    await chat.el.sendMessage("Go on.");
    expect(results(chat, 3)).toEqual(FILLED);
  });
});

describe("an approval given in the last allowed round", () => {
  it("is sent, whatever the limit", async () => {
    const interrupts = [{ id: "i1", reason: "tool_call", toolCallId: "gated" }];
    const chat = mount(
      (_, { resume }) =>
        resume === undefined
          ? [
              ...pageCall("gated", "book"),
              { type: "RUN_FINISHED", outcome: { type: "interrupt", interrupts } },
            ]
          : says("Booked."),
      { "data-max-tool-rounds": "1" },
    );
    const sent = chat.el.sendMessage("Book it.");
    await settle();
    shadow(chat.el).querySelector<HTMLButtonElement>("[part~=approval-approve]")?.click();
    await sent;
    await settle();

    expect(chat.asked[1]?.input.resume).toEqual([
      expect.objectContaining({ interruptId: "i1", status: "resolved" }),
    ]);
    expect(notices(chat.el)).toHaveLength(0);
    expect(shadow(chat.el).textContent).toContain("Booked.");
  });

  it("is sent each time in a chain longer than the limit, when the host's code gives it", async () => {
    const chat = mount(
      (at) =>
        at < 5
          ? [
              ...pageCall(`g${at}`, "book"),
              {
                type: "RUN_FINISHED",
                outcome: {
                  type: "interrupt",
                  interrupts: [{ id: `i${at}`, reason: "tool_call", toolCallId: `g${at}` }],
                },
              },
            ]
          : says("All booked."),
      { "data-max-tool-rounds": "3" },
      (el) => {
        el.approvalRenderer = async () => true;
      },
    );
    await chat.el.sendMessage("Book them.");
    await settle();

    const answered = chat.asked.flatMap(({ input }) => input.resume ?? []);
    expect(answered.map(({ interruptId }) => interruptId)).toEqual(["i0", "i1", "i2", "i3", "i4"]);
    expect(chat.asked).toHaveLength(6);
    expect(notices(chat.el)).toHaveLength(0);
    expect(shadow(chat.el).textContent).toContain("All booked.");
  });
});
