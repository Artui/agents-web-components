import { readFileSync } from "node:fs";
import { Ajv2020 } from "ajv/dist/2020.js";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG, SUBMIT_EVENT } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import type { SubmitDetail } from "../src/core/events/submit_detail.js";
import type { MentionRef } from "../src/core/mention.js";
import type { ComposerMentions } from "../src/ui/composer/composer_mentions.js";
import { DEFAULT_UI_STRINGS } from "../src/ui/ui_strings.js";
import { FakeAgUiServer } from "./helpers/fake_ag_ui_server.js";

/** Every holder an element made, so that a test chooses a mention as a menu will. */
const { made } = vi.hoisted(() => ({ made: [] as ComposerMentions[] }));

vi.mock("../src/ui/composer/composer_mentions.js", async (original) => {
  const real = (await original()) as { ComposerMentions: typeof ComposerMentions };
  return {
    ComposerMentions: class extends real.ComposerMentions {
      constructor() {
        super();
        made.push(this);
      }
    },
  };
});

const ANA: MentionRef = { id: "42", kind: "person", label: "Ana Silva", text: "@Ana Silva" };
const PLAN: MentionRef = { id: "7", kind: "thread", label: "Plan", text: "#Plan" };
const FILE = { id: "f1", name: "a.png", mime: "image/png", size: 1 };

let server: FakeAgUiServer;

beforeAll(() => {
  defineChat();
});

beforeEach(() => {
  sessionStorage.clear();
  made.length = 0;
  server = new FakeAgUiServer();
  vi.stubGlobal("fetch", server.fetch);
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 30));

async function mount(attributes: Record<string, string> = {}) {
  document.body.replaceChildren();
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  for (const [name, value] of Object.entries(attributes)) {
    el.setAttribute(name, value);
  }
  document.body.appendChild(el);
  await settle();
  const root = el.shadowRoot as ShadowRoot;
  const input = root.querySelector("textarea.input") as HTMLTextAreaElement;
  const held = made.at(-1) as ComposerMentions;
  return {
    el,
    root,
    input,
    /** Choose `mention` and put its text at the end of the composer. */
    choose: (mention: MentionRef) => {
      held.add(mention, input.value);
      input.value += mention.text;
    },
    press: (key: string) =>
      input.dispatchEvent(new KeyboardEvent("keydown", { key, cancelable: true })),
    send: async () => {
      (root.querySelector("button.send") as HTMLButtonElement).click();
      await settle();
    },
    marked: () =>
      [...root.querySelectorAll(".message--user [part=mention]")].map((each) => each.textContent),
  };
}

/** The `metadata` of the last message each request posted. */
const posted = () => server.posts.map(({ messages }) => messages.at(-1)?.metadata);

describe("a host's sendMessage with mentions", () => {
  it("posts metadata.mentions as the contract's schema says, beside the attachments", async () => {
    const { el } = await mount();
    await el.sendMessage("Ask @Ana Silva", { attachments: [FILE], mentions: [ANA] });

    expect(posted()).toEqual([{ attachments: [FILE], mentions: [ANA] }]);
    const schema = JSON.parse(readFileSync("docs/contract/mentions.schema.json", "utf8"));
    const validate = new Ajv2020().addSchema(schema).getSchema(`${schema.$id}#/$defs/mentions`);
    expect(validate?.(posted()[0]?.["mentions"])).toBe(true);
  });

  it("posts the mentions alone when nothing is attached", async () => {
    const { el } = await mount();
    await el.sendMessage("Ask @Ana Silva", { mentions: [ANA] });
    expect(posted()).toEqual([{ mentions: [ANA] }]);
  });

  it("leaves out a mention whose text is not in the message, and the key with none", async () => {
    const { el } = await mount();
    await el.sendMessage("Open #Plan", { mentions: [ANA, PLAN] });
    await el.sendMessage("Ask @Ana", { mentions: [ANA] });
    expect(posted()).toEqual([{ mentions: [PLAN] }, undefined]);
  });

  it("carries what is sent on the submit event", async () => {
    const { el } = await mount();
    const seen: SubmitDetail[] = [];
    el.addEventListener(SUBMIT_EVENT, (e) => seen.push((e as CustomEvent<SubmitDetail>).detail));
    await el.sendMessage("Ask @Ana Silva", { mentions: [ANA, PLAN] });
    expect(seen).toEqual([{ content: "Ask @Ana Silva", attachments: [], mentions: [ANA] }]);
  });

  it("still takes the attachments alone, or nothing, after the content", async () => {
    const { el, root } = await mount();
    expect(await el.sendMessage("see this", [FILE])).toBe(true);
    expect(await el.sendMessage("plain")).toBe(true);
    expect(await el.sendMessage("", [FILE])).toBe(true);
    expect(await el.sendMessage("", [])).toBe(false);
    expect(posted()).toEqual([{ attachments: [FILE] }, undefined, { attachments: [FILE] }]);
    expect(root.querySelectorAll(".message--user .attachment-chip")).toHaveLength(2);
  });

  it("sends nothing for an empty message, whatever it was said to mention", async () => {
    const { el, root } = await mount();
    expect(await el.sendMessage("", {})).toBe(false);
    expect(await el.sendMessage("", { mentions: [ANA] })).toBe(false);
    expect(root.querySelector(".message--user")).toBeNull();
  });
});

describe("a mention chosen in the composer", () => {
  it("is sent with the message and let go of after it", async () => {
    const { input, choose, send } = await mount();
    input.value = "Ask ";
    choose(ANA);
    await send();
    input.value = "@Ana Silva again";
    await send();
    expect(posted()).toEqual([{ mentions: [ANA] }, undefined]);
  });

  it.each([
    ["edited", "Ask @Ana Silv"],
    ["removed", "Ask"],
  ])("is not sent when its text was %s", async (_, text) => {
    const { input, choose, send, marked } = await mount();
    choose(ANA);
    input.value = text;
    await send();
    expect(posted()).toEqual([undefined]);
    expect(marked()).toEqual([]);
  });

  it("goes with a turn queued behind a run", async () => {
    server.runMs = 60;
    const { el, input, choose, send, marked } = await mount();
    void el.sendMessage("first");
    input.value = "Ask ";
    choose(ANA);
    await send();
    expect(server.posts).toHaveLength(1);
    await vi.waitFor(() => expect(server.posts).toHaveLength(2));
    expect(posted()[1]).toEqual({ mentions: [ANA] });
    expect(marked()).toEqual(["@Ana Silva"]);
  });

  it("comes back with its turn on the arrow key, each turn with its own", async () => {
    const { input, choose, press, send } = await mount();
    choose(ANA);
    await send();
    choose(PLAN);
    await send();
    press("ArrowUp");
    press("ArrowUp");
    expect(input.value).toBe("@Ana Silva");
    await send();
    expect(posted()).toEqual([{ mentions: [ANA] }, { mentions: [PLAN] }, { mentions: [ANA] }]);
  });

  it("is let go of when the walk leaves its turn for the empty composer", async () => {
    const { input, choose, press, send } = await mount();
    choose(ANA);
    await send();
    press("ArrowUp");
    press("ArrowDown");
    expect(input.value).toBe("");
    input.value = "@Ana Silva";
    await send();
    expect(posted()[1]).toBeUndefined();
  });

  it("is what a repeated turn is recalled with, when only the later one had it", async () => {
    const { input, choose, press, send } = await mount();
    input.value = "@Ana Silva";
    await send();
    choose(ANA);
    await send();
    press("ArrowUp");
    await send();
    press("ArrowUp");
    press("ArrowUp");
    expect(input.value).toBe("@Ana Silva");
    press("ArrowDown");
    expect(input.value).toBe("");
    expect(posted()).toEqual([undefined, { mentions: [ANA] }, { mentions: [ANA] }]);
  });

  it("comes back with a queued turn the person took off the queue to edit", async () => {
    server.runMs = 60;
    const { el, root, input, choose, press, send } = await mount();
    const first = el.sendMessage("first");
    choose(ANA);
    await send();
    (root.querySelector(".queued-chip") as HTMLButtonElement).click();
    await first;
    press("ArrowUp");
    input.value += ", please";
    await send();
    await vi.waitFor(() => expect(server.posts).toHaveLength(2));
    expect(posted()[1]).toEqual({ mentions: [ANA] });
  });

  it("goes with the text it was chosen in when the page sets draft", async () => {
    const { el, input, choose, send } = await mount();
    input.value = "Ask ";
    choose(ANA);
    el.draft = "Tell @Ana Silva";
    await send();
    expect(posted()).toEqual([undefined]);
  });

  it("stays when the page appends to draft", async () => {
    const { el, input, choose, send } = await mount();
    input.value = "Ask ";
    choose(ANA);
    el.draft += " about the plan";
    await send();
    expect(posted()).toEqual([{ mentions: [ANA] }]);
  });

  it("does not outlive the principal who chose it", async () => {
    const { el, input, choose, send } = await mount({ "user-key": "ana" });
    choose(PLAN);
    el.setAttribute("user-key", "bo");
    await settle();
    input.value = "#Plan";
    await send();
    expect(posted()).toEqual([undefined]);
  });
});

describe("a mention in a turn that continues a run", () => {
  async function pick(verb: "resume" | "fork", chat: Awaited<ReturnType<typeof mount>>) {
    chat.el.openCheckpoints();
    await settle();
    chat.choose(ANA);
    chat.root.querySelector<HTMLButtonElement>(`.checkpoint-${verb}`)?.click();
  }

  it.each(["resume", "fork"] as const)("is posted, drawn and announced on %s", async (verb) => {
    const chat = await mount({
      "data-runs-url": "/agent/runs/",
      "data-threads-url": "/agent/threads/",
    });
    await chat.el.sendMessage("one");
    const seen: SubmitDetail[] = [];
    chat.el.addEventListener(SUBMIT_EVENT, (e) =>
      seen.push((e as CustomEvent<SubmitDetail>).detail),
    );
    await pick(verb, chat);
    await vi.waitFor(() => expect(server.posts).toHaveLength(2));
    await settle();
    expect(server.posts[1]?.path).toContain(`/${verb}/`);
    expect(posted()[1]).toEqual({ mentions: [ANA] });
    expect(chat.marked()).toEqual(["@Ana Silva"]);
    expect(seen).toEqual([{ content: "@Ana Silva", attachments: [], mentions: [ANA] }]);
  });

  it.each([
    ["is put back with the turn when the run cannot be resumed", "", "@Ana Silva"],
    ["stays with its turn when something was typed meanwhile", "#Plan", "#Plan"],
  ])("%s", async (_, typed, left) => {
    const chat = await mount({
      "data-runs-url": "/agent/runs/",
      "data-threads-url": "/agent/threads/",
    });
    await chat.el.sendMessage("one");
    chat.el.openCheckpoints();
    await settle();
    chat.choose(ANA);
    server.runsDown = true;
    chat.root.querySelector<HTMLButtonElement>(".checkpoint-resume")?.click();
    if (typed !== "") {
      chat.choose(PLAN);
    }
    await settle();
    expect(chat.root.querySelector(".skill-hint")?.textContent).toBe(
      DEFAULT_UI_STRINGS.conversationNotLoaded,
    );
    expect(chat.input.value).toBe(left);
    await chat.send();
    expect(posted()[1]).toEqual({ mentions: [typed === "" ? ANA : PLAN] });
  });
});

describe("a restored conversation", () => {
  it("marks the mentions it was sent with", async () => {
    const first = await mount();
    await first.el.sendMessage("Ask @Ana Silva and @Ana Silva", { mentions: [ANA] });
    expect(first.marked()).toEqual(["@Ana Silva", "@Ana Silva"]);

    const again = await mount();
    expect(again.marked()).toEqual(["@Ana Silva", "@Ana Silva"]);
    expect(again.root.querySelector(".message--user")?.textContent).toBe(
      "Ask @Ana Silva and @Ana Silva",
    );
  });

  it("draws a message with malformed mentions as plain text, and what follows it", async () => {
    const { el, root, marked } = await mount({ "data-threads-url": "/agent/threads/" });
    const mentions = [null, "x", 7, { ...ANA, id: 42 }, { ...ANA, text: undefined }];
    server.threads.set("t1", [
      { id: "u1", role: "user", content: "Ask @Ana Silva", metadata: { mentions } },
      { id: "u2", role: "user", content: "Ask @Ana Silva", metadata: { mentions: "@Ana Silva" } },
      { id: "u3", role: "user", content: "last" },
    ]);
    await el.switchThread("t1");
    await settle();
    expect(
      [...root.querySelectorAll(".message--user")].map((bubble) => bubble.textContent),
    ).toEqual(["Ask @Ana Silva", "Ask @Ana Silva", "last"]);
    expect(marked()).toEqual([]);
  });
});
