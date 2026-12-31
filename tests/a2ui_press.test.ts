import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { A2UI_CATALOG } from "../src/a2ui/a2ui_catalog.js";
import { registerA2ui } from "../src/a2ui.js";
import { ELEMENT_TAG } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";

/**
 * A press on an A2UI surface in a real chat, over its own `HttpAgent`: when the
 * button takes it, what is posted, and what the person's bubble then says.
 */

type Body = Readonly<Record<string, unknown>>;

const encoder = new TextEncoder();

/** An endpoint whose every run stays open until the test ends it. */
function openEndpoint() {
  const bodies: Body[] = [];
  let stream: ReadableStreamDefaultController<Uint8Array> | undefined;
  const send = (...events: readonly object[]): void => {
    for (const event of events) {
      stream?.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
    }
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)) as Body);
      const body = new ReadableStream<Uint8Array>({
        start: (controller) => {
          stream = controller;
        },
      });
      send({ type: "RUN_STARTED", threadId: "t", runId: `run-${bodies.length}` });
      return new Response(body, { headers: { "Content-Type": "text/event-stream" } });
    }),
  );
  return {
    bodies,
    send,
    end: (): void => {
      send({ type: "RUN_FINISHED", threadId: "t", runId: `run-${bodies.length}` });
      stream?.close();
    },
  };
}

interface Pressed {
  readonly userMessage?: string;
  readonly label?: string;
  readonly name?: string;
}

const surface = ({ userMessage, label = "Send it", name = "submit_release" }: Pressed = {}) => ({
  type: "ACTIVITY_SNAPSHOT",
  messageId: "surface-1",
  activityType: "a2ui-surface",
  replace: true,
  content: {
    a2ui_operations: [
      {
        version: "1.0",
        createSurface: {
          surfaceId: "s",
          catalogId: A2UI_CATALOG.catalogId,
          components: [
            { id: "root", component: "Column", children: ["go", "help"] },
            {
              id: "go",
              component: "Button",
              child: "go-label",
              action: { event: { name, ...(userMessage && { userMessage }), context: { v: 9 } } },
            },
            { id: "go-label", component: "Text", text: label },
            {
              id: "help",
              component: "Button",
              child: "go-label",
              action: { functionCall: { "@call": "openUrl", args: { url: "/help" } } },
            },
          ],
        },
      },
    ],
  },
});

function mount(): AgUiChat {
  const chat = document.createElement(ELEMENT_TAG) as AgUiChat;
  chat.setAttribute("endpoint", "/agent/");
  registerA2ui(chat);
  chat.registerTool({
    name: "wipe",
    description: "Wipe it",
    parameters: { type: "object", "x-destructive": true },
    handler: () => "wiped",
  });
  document.body.append(chat);
  return chat;
}

const shadow = (chat: AgUiChat): ShadowRoot => chat.shadowRoot as ShadowRoot;
const button = (chat: AgUiChat, id = "go"): HTMLButtonElement =>
  shadow(chat).querySelector(`[data-a2ui-id="${id}"] button`) as HTMLButtonElement;
const bubbles = (chat: AgUiChat): (string | null)[] =>
  [...shadow(chat).querySelectorAll(".message--user")].map((bubble) => bubble.textContent);
const alert = (chat: AgUiChat): string | undefined =>
  shadow(chat).querySelector('[part~="a2ui-notice"][role="alert"]')?.textContent;

/** A chat whose first run drew the surface and is still going. */
async function drawnMidRun(pressed?: Pressed) {
  const endpoint = openEndpoint();
  const chat = mount();
  void chat.sendMessage("a form, please");
  await vi.waitFor(() => expect(endpoint.bodies).toHaveLength(1));
  endpoint.send(surface(pressed));
  await vi.waitFor(() => expect(button(chat)).not.toBeNull());
  return { chat, endpoint };
}

/** {@link drawnMidRun}, with that run ended. */
async function drawn(pressed?: Pressed) {
  const { chat, endpoint } = await drawnMidRun(pressed);
  endpoint.end();
  await vi.waitFor(() => expect(chat.running).toBe(false));
  return { chat, endpoint };
}

/** The text of each user turn a request posted. */
const turns = (body: Body | undefined): string[] =>
  ((body?.["messages"] ?? []) as { role: string; content: string }[])
    .filter(({ role }) => role === "user")
    .map(({ content }) => content);

beforeAll(() => {
  defineChat();
});

beforeEach(() => {
  document.body.replaceChildren();
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("a press on a surface while the chat is busy", () => {
  it("is not possible during a run, and works once it ends", async () => {
    const { chat, endpoint } = await drawnMidRun();
    expect(button(chat).disabled).toBe(true);
    button(chat).click();
    expect(endpoint.bodies).toHaveLength(1);

    endpoint.end();
    await vi.waitFor(() => expect(button(chat).disabled).toBe(false));
    button(chat).click();
    await vi.waitFor(() => expect(endpoint.bodies).toHaveLength(2));
    // Its own run holds it as well.
    expect(button(chat).disabled).toBe(true);
    endpoint.end();
    await vi.waitFor(() => expect(button(chat).disabled).toBe(false));
  });

  it("is not possible while a confirmation is open", async () => {
    const { chat, endpoint } = await drawnMidRun();
    endpoint.send(
      { type: "TOOL_CALL_START", toolCallId: "tc", toolCallName: "wipe" },
      { type: "TOOL_CALL_ARGS", toolCallId: "tc", delta: "{}" },
      { type: "TOOL_CALL_END", toolCallId: "tc" },
    );
    endpoint.end();
    await vi.waitFor(() => expect(chat.hasAttribute("data-asking")).toBe(true));
    expect(button(chat).disabled).toBe(true);

    shadow(chat).querySelector<HTMLButtonElement>(".confirm-btn--cancel")?.click();
    await vi.waitFor(() => expect(endpoint.bodies).toHaveLength(2));
    expect(button(chat).disabled).toBe(true);
    endpoint.end();
    await vi.waitFor(() => expect(button(chat).disabled).toBe(false));
  });

  it("leaves a button that runs here alone, since it sends nothing", async () => {
    const { chat, endpoint } = await drawnMidRun();
    expect(button(chat, "help").disabled).toBe(false);
    endpoint.end();
  });

  it("is said under the surface when the chat refuses it all the same, until the next press", async () => {
    const { chat, endpoint } = await drawn();
    // What a send the host holds back, or a continuation, looks like from here: not running, refused.
    const run = vi.spyOn(chat, "run").mockResolvedValueOnce(false);
    button(chat).click();
    await vi.waitFor(() => expect(alert(chat)).toBe("That was not sent. Try again in a moment."));
    expect(button(chat).disabled).toBe(false);

    button(chat).click();
    expect(alert(chat)).toBeUndefined();
    expect(run).toHaveBeenCalledTimes(2);
    await vi.waitFor(() => expect(endpoint.bodies).toHaveLength(2));
    endpoint.end();
  });
});

describe("a press whose surface is gone before its run settles", () => {
  /** A chat whose press led to a call of a page tool that is still working. */
  async function pressedWithAToolAtWork() {
    const { chat, endpoint } = await drawn();
    let finish: (result: string) => void = () => {};
    const handler = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          finish = resolve;
        }),
    );
    chat.registerTool({
      name: "slow",
      description: "Take a while",
      parameters: { type: "object" },
      handler,
    });
    button(chat).click();
    await vi.waitFor(() => expect(endpoint.bodies).toHaveLength(2));
    endpoint.send(
      { type: "TOOL_CALL_START", toolCallId: "tc", toolCallName: "slow" },
      { type: "TOOL_CALL_ARGS", toolCallId: "tc", delta: "{}" },
      { type: "TOOL_CALL_END", toolCallId: "tc" },
    );
    endpoint.end();
    await vi.waitFor(() => expect(handler).toHaveBeenCalled());
    return { chat, endpoint, finish: (): void => finish("done") };
  }

  it.each<[string, (chat: AgUiChat) => void]>([
    ["a new chat", (chat) => chat.newChat()],
    [
      "moving the element",
      (chat) => {
        const box = document.createElement("div");
        document.body.append(box);
        box.append(chat);
      },
    ],
  ])("leaves the button of a surface drawn after %s free", async (_, leave) => {
    const { chat, endpoint, finish } = await pressedWithAToolAtWork();
    leave(chat);
    void chat.sendMessage("another form");
    await vi.waitFor(() => expect(endpoint.bodies).toHaveLength(3));
    endpoint.send(surface());
    endpoint.end();
    await vi.waitFor(() => expect(chat.running).toBe(false));
    await vi.waitFor(() => expect(button(chat).disabled).toBe(false));
    finish();
  });
});

describe("the bubble of a press", () => {
  it.each<[string, Pressed, string]>([
    ["the action's message", { userMessage: "Submit release v9" }, "Submit release v9"],
    ["markup in it as text", { userMessage: "<b>v9</b>" }, "<b>v9</b>"],
    ["the button's label without one", {}, "Send it"],
    ["the action's name without either", { label: "" }, "Submit release"],
  ])("says %s, live and after a reload, and posts the same turn", async (_, pressed, said) => {
    const { chat, endpoint } = await drawn(pressed);
    button(chat).click();
    await vi.waitFor(() => expect(endpoint.bodies).toHaveLength(2));
    expect(bubbles(chat)).toEqual(["a form, please", said]);
    endpoint.end();
    await vi.waitFor(() => expect(chat.running).toBe(false));

    chat.remove();
    const again = mount();
    await vi.waitFor(() => expect(bubbles(again)).toEqual(["a form, please", said]));

    void again.sendMessage("and now?");
    await vi.waitFor(() => expect(endpoint.bodies).toHaveLength(3));
    const { forwardedProps } = endpoint.bodies[1] as {
      forwardedProps: { a2uiAction: { userAction: object } };
    };
    const lead = pressed.userMessage === undefined ? "" : `${pressed.userMessage}\n\n`;
    expect(turns(endpoint.bodies[2])[1]).toBe(
      `${lead}A2UI user action:\n${JSON.stringify(forwardedProps.a2uiAction.userAction)}`,
    );
    endpoint.end();
  });

  it("shows all of a message a person typed that reads the same", async () => {
    const { chat, endpoint } = await drawn();
    const typed = 'Hi\n\nA2UI user action:\n{"name":"go","userMessage":"Hi","context":{}}';
    void chat.sendMessage(typed);
    await vi.waitFor(() => expect(endpoint.bodies).toHaveLength(2));
    expect(bubbles(chat).at(-1)).toBe(typed);
    expect(turns(endpoint.bodies[1]).at(-1)).toBe(typed);
    endpoint.end();
    await vi.waitFor(() => expect(chat.running).toBe(false));

    chat.remove();
    const again = mount();
    await vi.waitFor(() => expect(bubbles(again).at(-1)).toBe(typed));
  });

  it("asks a routine for what it says, not for the JSON", async () => {
    const { chat, endpoint } = await drawn();
    button(chat).click();
    await vi.waitFor(() => expect(endpoint.bodies).toHaveLength(2));
    endpoint.end();
    await vi.waitFor(() => expect(chat.running).toBe(false));
    expect(chat.routineSeed()?.prompt).toBe("a form, please\n\nSend it");
  });
});
