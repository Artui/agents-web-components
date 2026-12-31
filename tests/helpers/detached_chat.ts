/**
 * The chat over the stubbed server, run by the element's own agent, `createHttpAgent`'s. Only
 * the real client applies the enforcement and verification a replay has to pass, which a fake
 * agent would skip.
 */

import { afterEach, beforeAll, beforeEach, vi } from "vitest";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import type { ClientConversationStore } from "../../src/core/conversation_store.js";
import { defineChat } from "../../src/core/define_chat.js";
import recorded from "../fixtures/detached_runs.json";
import { type Call, type Live, live, Server, THREADS } from "./detached_server.js";

/**
 * What the files share: the chat defined, an empty page and storage for each test, and fake
 * timers, so that a wait costs no time and no timer outlives its test.
 */
export function useDetachedChat(): void {
  beforeAll(() => {
    defineChat();
  });

  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = "";
    sessionStorage.clear();
  });

  afterEach(async () => {
    // A chat still running ends here, and not in the next test's storage.
    document.body.innerHTML = "";
    // One frame, so that what the removed chat had asked a frame for runs while it is this test's.
    await vi.advanceTimersByTimeAsync(16);
    vi.useRealTimers();
    await new Promise((resolve) => setTimeout(resolve, 0));
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
}

export function mount(
  attrs: Record<string, string> = { "data-detach-runs": "" },
  store?: ClientConversationStore,
  prepare: (server: Server) => void = () => {},
): {
  el: AgUiChat;
  server: Server;
} {
  const server = new Server();
  prepare(server);
  vi.stubGlobal("fetch", vi.fn(server.handle));
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("data-threads-url", THREADS);
  el.setAttribute("data-start-open", "");
  for (const [name, value] of Object.entries(attrs)) {
    el.setAttribute(name, value);
  }
  if (store !== undefined) {
    el.conversationStore = store;
    el.removeAttribute("data-threads-url");
  }
  document.body.appendChild(el);
  if (store !== undefined) {
    // Set once connected, so it names the run routes without wrapping the host's store.
    el.setAttribute("data-threads-url", THREADS);
  }
  return { el, server };
}

export function shadow(el: AgUiChat): ShadowRoot {
  const root = el.shadowRoot;
  if (root === null) {
    throw new Error("expected a shadow root");
  }
  return root;
}

export function transcriptText(el: AgUiChat): string {
  return shadow(el).querySelector(".messages")?.textContent ?? "";
}

/** Longer, on the fake clock, than the client waits for a joined run's claim to be let go before it asks again. */
export async function releaseWait(): Promise<void> {
  await vi.advanceTimersByTimeAsync(400);
  await settle();
}

/** Long enough for the stubbed requests, the streams and the answer's frame-paced render. */
export async function settle(): Promise<void> {
  for (let i = 0; i < 6; i += 1) {
    await vi.advanceTimersByTimeAsync(10);
  }
  // A part the chat fetches when first used, which no timer stands for.
  await vi.dynamicImportSettled();
}

/** Start a run on `t1` that the server keeps going: the recorded stream up to where its client left. */
export async function startLiveRun(
  el: AgUiChat,
  server: Server,
  text = "Tell me the rest",
): Promise<Live> {
  let stream: Live | undefined;
  server.starts.push((init) => {
    server.running.add("t1");
    stream = live(init, recorded.liveUntilDetach);
    return stream.response;
  });
  void el.sendMessage(text);
  await settle();
  if (stream === undefined) {
    throw new Error("the run never started");
  }
  return stream;
}

export function startInit(server: Server, index = 0): RequestInit | undefined {
  return server.calls.filter((call) => call.url === "/agent/")[index]?.init;
}

export function quietAgentErrors(): void {
  vi.spyOn(console, "error").mockImplementation(() => {});
}

/** The replays asked for, the probe aside. */
export function replays(server: Server): Call[] {
  return server.to("events/").filter((call) => !call.url.includes("limit"));
}

export function failedText(el: AgUiChat): string {
  return shadow(el).querySelector(".message--failed")?.textContent ?? "";
}

export function composerSend(el: AgUiChat, text: string): void {
  const input = shadow(el).querySelector<HTMLTextAreaElement>("textarea");
  if (input === null) {
    throw new Error("no composer");
  }
  input.value = text;
  shadow(el).querySelector<HTMLButtonElement>(".send")?.click();
}

export function lastUserTurn(body: Record<string, unknown> | undefined): unknown {
  const messages = (body?.["messages"] ?? []) as { role: string; content: unknown }[];
  return messages.filter((message) => message.role === "user").at(-1)?.content;
}
