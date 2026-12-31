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

/** What Stop says while a page tool it cannot interrupt is still finishing. */

/** A page tool's handler, held until the test ends it. */
interface Held {
  readonly done: (result?: string) => void;
  readonly fail: (message: string) => void;
}

interface Mounted extends ScriptedRounds {
  /** One per handler that has started, in order. */
  readonly held: Held[];
  /** Everything the screen-reader status region said, in order. */
  readonly announced: string[];
  /** Every accessible name the composer's button was given, in order. */
  readonly names: string[];
  readonly finished: RunFinishedDetail[];
}

const WORDS = "Finishing its last step";

const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 30));

function shadow(el: AgUiChat): ShadowRoot {
  return el.shadowRoot as ShadowRoot;
}

function button(el: AgUiChat): HTMLButtonElement {
  return shadow(el).querySelector(".send") as HTMLButtonElement;
}

/** What the composer's button says and whether it can be pressed. */
function look(el: AgUiChat): Record<string, string | boolean | null> {
  const send = button(el);
  return {
    name: send.getAttribute("aria-label"),
    title: send.title,
    busy: send.getAttribute("aria-busy") === "true",
    disabled: send.getAttribute("aria-disabled") === "true",
    spinner: send.querySelector(".busy-spinner") !== null,
  };
}

const STOPPING = {
  name: "Stopping",
  title: "Stopping",
  busy: true,
  disabled: true,
  spinner: true,
};

const STOP = { name: "Stop", title: "Stop", busy: false, disabled: false, spinner: false };

const SEND = { name: "Send", title: "Send", busy: false, disabled: false, spinner: false };

function words(el: AgUiChat): string[] {
  return [...shadow(el).querySelectorAll(".tool-call-stopping")].map((line) => {
    const card = line.closest(".tool-call") as HTMLElement;
    return `${card.getAttribute("data-tool-name")}: ${line.textContent}`;
  });
}

function notes(el: AgUiChat): string[] {
  return [...shadow(el).querySelectorAll(".tool-group-note--stopping")].map(
    (note) => note.textContent as string,
  );
}

function mount(
  round: Round,
  attributes: Readonly<Record<string, string>> = {},
  stub: (fetch: typeof globalThis.fetch) => void = (fetch) => vi.stubGlobal("fetch", fetch),
  prepare: (el: AgUiChat) => void = () => {},
): Mounted {
  const held: Held[] = [];
  const announced: string[] = [];
  const names: string[] = [];
  const finished: RunFinishedDetail[] = [];
  const mounted = scriptedRounds(stub, round, attributes, (el) => {
    prepare(el);
    el.registerTool({
      name: "fill_field",
      description: "Fill a field",
      parameters: { type: "object" },
      handler: () =>
        new Promise((resolve, reject) => {
          held.push({
            done: (result = "filled") => resolve(result),
            fail: (message) => reject(new Error(message)),
          });
        }),
    });
  });
  mounted.el.addEventListener(RUN_FINISHED_EVENT, (event) => {
    finished.push((event as CustomEvent<RunFinishedDetail>).detail);
  });
  const region = shadow(mounted.el).querySelector(".sr-only[role=status]") as HTMLElement;
  new MutationObserver(() => {
    announced.push(region.textContent as string);
  }).observe(region, { childList: true });
  new MutationObserver((records) => {
    for (const record of records) {
      names.push((record.target as HTMLElement).getAttribute("aria-label") as string);
    }
  }).observe(button(mounted.el), { attributeFilter: ["aria-label"] });
  return { ...mounted, held, announced, names, finished };
}

/** A chat whose page tool is running, asked for by the first round of `calls`. */
async function running(
  calls: readonly unknown[] = pageCall("c1"),
  attributes: Readonly<Record<string, string>> = {},
): Promise<Mounted> {
  const mounted = mount((at) => (at === 0 ? calls : says("Done.")), attributes);
  mounted.el.sendMessage("go");
  await settle();
  expect(mounted.held).toHaveLength(1);
  expect(look(mounted.el)).toEqual(STOP);
  return mounted;
}

beforeAll(() => {
  defineChat();
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe("Stop while a page tool is running", () => {
  it("turns the button to Stopping at the press and says so on the card", async () => {
    const { el, announced } = await running();

    button(el).click();
    await tick();

    expect(look(el)).toEqual(STOPPING);
    expect(words(el)).toEqual([`fill_field: ${WORDS}`]);
    expect(notes(el)).toEqual([WORDS]);
    expect(announced.filter((said) => said === "Stopping")).toHaveLength(1);
  });

  it("draws the words under the card's head, under a part of their own", async () => {
    const { el } = await running(pageCall("c1"), { "data-tool-display": "full" });

    button(el).click();
    await tick();

    const line = shadow(el).querySelector(".tool-call-stopping") as HTMLElement;
    expect(line.getAttribute("part")).toBe("tool-card-stopping");
    expect(line.parentElement?.getAttribute("data-status")).toBe("pending");
  });

  it("ignores a further press, and says the first one once", async () => {
    const { el, held, asked, announced } = await running();

    button(el).click();
    void el.stop();
    await tick();
    button(el).click();
    shadow(el)
      .querySelector("textarea")
      ?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await tick();

    expect(look(el)).toEqual(STOPPING);
    expect(words(el)).toHaveLength(1);
    expect(announced.filter((said) => said === "Stopping")).toHaveLength(1);
    expect(held).toHaveLength(1);
    expect(asked).toHaveLength(1);
  });

  it("takes the same path from Escape", async () => {
    const { el } = await running();

    shadow(el)
      .querySelector("textarea")
      ?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await tick();

    expect(look(el)).toEqual(STOPPING);
  });

  it("takes the same path from stop()", async () => {
    const { el, held } = await running();

    const stopped = el.stop();
    await tick();
    expect(look(el)).toEqual(STOPPING);
    held[0]?.done();
    await stopped;

    expect(look(el)).toEqual(SEND);
  });

  it.each([
    ["returns", (held: Held) => held.done()],
    ["throws", (held: Held) => held.fail("no such field")],
  ])("is Send again, with nothing left on the card, once the handler %s", async (_, end) => {
    const { el, held, finished } = await running();
    button(el).click();
    await tick();

    end(held[0] as Held);
    await settle();

    expect(look(el)).toEqual(SEND);
    expect(words(el)).toEqual([]);
    expect(notes(el)).toEqual([]);
    expect(shadow(el).querySelector(".tool-call[data-stopping]")).toBeNull();
    expect(shadow(el).querySelector(".pending")).toBeNull();
    expect(finished.map((detail) => detail.outcome)).toEqual(["stopped"]);
  });

  it("is Send again for a new conversation, and stays so", async () => {
    const { el, held } = await running();
    button(el).click();
    await tick();

    el.newChat();

    expect(look(el)).toEqual(SEND);
    held[0]?.done();
    await settle();
    expect(look(el)).toEqual(SEND);
    expect(words(el)).toEqual([]);
  });

  it("is Send again after the element was moved", async () => {
    const { el, held } = await running();
    button(el).click();
    await tick();

    el.remove();
    document.body.append(el);
    held[0]?.done();
    await settle();

    expect(look(el)).toEqual(SEND);
    expect(words(el)).toEqual([]);
  });

  it("is Send again after the element was removed", async () => {
    const { el, held } = await running();
    button(el).click();
    await tick();

    el.remove();
    held[0]?.done();
    await settle();

    expect(look(el)).toEqual(SEND);
  });

  it("puts no words on a card already settled, which nothing would take away", async () => {
    const { el } = await running([
      ...pageCall("c1"),
      { type: "TOOL_CALL_RESULT", messageId: "r1", toolCallId: "c1", content: "done there" },
    ]);

    button(el).click();
    await tick();

    expect(look(el)).toEqual(STOPPING);
    expect(words(el)).toEqual([]);
    expect(notes(el)).toEqual([]);
  });

  it("holds no card for a skill load, which draws none", async () => {
    const { el } = await running([
      { type: "TOOL_CALL_START", toolCallId: "k1", toolCallName: "load_capability" },
      { type: "TOOL_CALL_ARGS", toolCallId: "k1", delta: '{"id":"triage"}' },
      { type: "TOOL_CALL_END", toolCallId: "k1" },
      ...pageCall("c1"),
    ]);

    button(el).click();
    await tick();

    expect(words(el)).toEqual([`fill_field: ${WORDS}`]);
  });

  it("leaves the card of a call it has not run without the words", async () => {
    const { el, held } = await running([...pageCall("c1"), ...pageCall("s1", "server_search")]);

    button(el).click();
    await tick();

    expect(words(el)).toEqual([`fill_field: ${WORDS}`]);
    held[0]?.done();
    await settle();
    expect(look(el)).toEqual(SEND);
  });
});

describe("Stop that ends the run at once", () => {
  /** A run whose request answers nothing until it is aborted. */
  const unanswered = (fetch: typeof globalThis.fetch): void => {
    vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) =>
      init?.method === "POST"
        ? new Promise<Response>((_, reject) => {
            init.signal?.addEventListener("abort", () =>
              reject(new DOMException("Aborted", "AbortError")),
            );
          })
        : fetch(input, init),
    );
  };

  async function stopped(mounted: Mounted): Promise<void> {
    await settle();
    mounted.names.length = 0;
    button(mounted.el).click();
    await settle();

    expect(look(mounted.el)).toEqual(SEND);
    expect(mounted.names).not.toContain("Stopping");
    expect(mounted.announced).not.toContain("Stopping");
    expect(words(mounted.el)).toEqual([]);
  }

  it("never says Stopping while a reply is awaited", async () => {
    const mounted = mount(() => [], {}, unanswered);
    mounted.el.sendMessage("go");

    await stopped(mounted);
  });

  it("never says Stopping while a question is open", async () => {
    const mounted = mount(
      () => [
        { type: "TOOL_CALL_START", toolCallId: "q1", toolCallName: "ask_user" },
        { type: "TOOL_CALL_ARGS", toolCallId: "q1", delta: '{"question":"Which?"}' },
        { type: "TOOL_CALL_END", toolCallId: "q1" },
      ],
      {},
      undefined,
      (el) => {
        el.askUser = true;
      },
    );
    mounted.el.sendMessage("go");
    await settle();
    expect(shadow(mounted.el).querySelector(".tool-call[data-asking]")).not.toBeNull();

    await stopped(mounted);
  });

  it("never says Stopping while a confirmation is open", async () => {
    const mounted = mount(() => pageCall("c1"));
    mounted.el.confirmPredicate = () => true;
    mounted.el.sendMessage("go");
    await settle();
    expect(shadow(mounted.el).querySelector(".tool-call[data-asking]")).not.toBeNull();

    await stopped(mounted);
    expect(mounted.held).toEqual([]);
  });

  it("says nothing of a handler still running for a conversation since left", async () => {
    const mounted = mount((at) => (at === 0 ? pageCall("c1") : []));
    mounted.el.sendMessage("go");
    await settle();
    expect(mounted.held).toHaveLength(1);
    mounted.el.newChat();
    unanswered(globalThis.fetch);
    mounted.el.sendMessage("again");

    await stopped(mounted);
  });
});
