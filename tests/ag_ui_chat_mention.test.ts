import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import { MentionsServer } from "./helpers/mentions_server.js";
import { settleChunks } from "./helpers/settle_chunks.js";

const WEEKLY = { id: "weekly-report", kind: "agent", label: "Weekly report" };

let server: MentionsServer;

beforeAll(() => {
  defineChat();
});

beforeEach(() => {
  server = new MentionsServer();
  vi.stubGlobal("fetch", server.fetch);
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

const settle = async (ms = 20): Promise<void> => {
  await settleChunks();
  await new Promise((resolve) => setTimeout(resolve, ms));
};

async function mounted(attributes: Readonly<Record<string, string>> = {}) {
  const chat = document.createElement(ELEMENT_TAG) as AgUiChat;
  for (const [name, value] of Object.entries({ endpoint: "/agent/", ...attributes })) {
    chat.setAttribute(name, value);
  }
  document.body.append(chat);
  await settle();
  const root = chat.shadowRoot as ShadowRoot;
  const input = root.querySelector("textarea.input") as HTMLTextAreaElement;
  const enter = async (): Promise<void> => {
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", cancelable: true }));
    await settle();
  };
  return { chat, root, input, enter };
}

/** The last message of each run: what it says and what it mentions. */
const sent = () =>
  server.runs.map(({ messages }) => {
    const last = messages.at(-1);
    return [last?.content, last?.metadata?.["mentions"]];
  });

it("puts the mention behind what is typed, with the caret after it, and sends nothing", async () => {
  const { chat, root, input } = await mounted();
  input.value = "Good morning";
  chat.mention(WEEKLY);
  await settle();
  expect(input.value).toBe("Good morning @Weekly report ");
  expect([input.selectionStart, input.selectionEnd]).toEqual([28, 28]);
  expect(root.activeElement).toBe(input);
  expect(server.runs).toEqual([]);
});

it("adds no second space to a draft that ends in one", async () => {
  const { chat, input } = await mounted();
  input.value = "Ask\n";
  chat.mention(WEEKLY);
  expect(input.value).toBe("Ask\n@Weekly report ");
});

it("is the mention that a pick from the menu leaves, in the message too", async () => {
  const { chat, input, enter } = await mounted({ "data-mentions-url": "/agent/mentions/" });
  server.next.push(() => Response.json([WEEKLY]));
  input.value = "@we";
  input.setSelectionRange(3, 3);
  input.dispatchEvent(new Event("input", { bubbles: true }));
  await settle(200);
  await enter();
  const picked = input.value;
  input.value += "what is new?";
  await enter();

  chat.mention(WEEKLY);
  expect(input.value).toBe(picked);
  input.value += "what is new?";
  await enter();

  const mentions = [{ ...WEEKLY, text: "@Weekly report" }];
  const message = ["@Weekly report what is new?", mentions];
  expect(sent()).toEqual([message, message]);
});

it("is not put in twice, while another kind or id with the same name is", async () => {
  const { chat, input, enter } = await mounted();
  chat.mention(WEEKLY);
  input.setSelectionRange(0, 0);
  chat.mention(WEEKLY);
  expect(input.value).toBe("@Weekly report ");
  expect(input.selectionStart).toBe(15);
  chat.mention({ ...WEEKLY, id: "other", label: "Other" });
  chat.mention({ ...WEEKLY, kind: "person", label: "Person" });
  expect(input.value).toBe("@Weekly report @Other @Person ");
  await enter();
  expect(sent()[0]?.[1]).toMatchObject([
    { id: "weekly-report", kind: "agent" },
    { id: "other", kind: "agent" },
    { id: "weekly-report", kind: "person" },
  ]);
});

it("is put in again once its text was taken out of the draft", async () => {
  const { chat, input } = await mounted();
  chat.mention(WEEKLY);
  input.value = "Ask ";
  chat.mention(WEEKLY);
  expect(input.value).toBe("Ask @Weekly report ");
});

it("opens a collapsed chat", async () => {
  const { chat, root, input } = await mounted({ placement: "floating" });
  chat.setCollapsed(true);
  chat.mention(WEEKLY);
  await settle();
  expect(chat.collapsed).toBe(false);
  expect(input.value).toBe("@Weekly report ");
  expect(root.activeElement).toBe(input);
});

it("writes a name on one line", async () => {
  const { chat, input } = await mounted();
  chat.mention({ ...WEEKLY, label: "  Weekly\n report " });
  expect(input.value).toBe("@Weekly report ");
});

it("does nothing for a blank label, in an open chat or a collapsed one", async () => {
  const { chat, root, input } = await mounted({ placement: "floating" });
  input.value = "Draft";
  chat.setCollapsed(true);
  chat.mention({ ...WEEKLY, label: " \n " });
  await settle();
  expect(chat.collapsed).toBe(true);
  expect(input.value).toBe("Draft");
  expect(root.activeElement).not.toBe(input);
});
