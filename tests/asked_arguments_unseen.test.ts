/**
 * Blank and unseen text on each card that asks about a call, each drawn by its own element;
 * what is sent stays as it came.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG, WIDGET_TAG } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import { type McpAppConsentRequest, viewConsent } from "../src/mcp_apps/view_consent.js";
import type { ToolPayloadFormatter } from "../src/ui/progress/tool_call_card.js";
import { DEFAULT_UI_STRINGS } from "../src/ui/ui_strings.js";
import type { AgUiWidget } from "../src/widget/ag_ui_widget.js";
import { defineWidget } from "../src/widget/define_widget.js";
import recorded from "./fixtures/widgets.json";
import { type Emit, makeFakeAgent } from "./helpers/fake_agent.js";
import { UNSEEN_VALUES } from "./helpers/unseen_values.js";

defineChat();
defineWidget();

const { args: ARGS } = UNSEEN_VALUES;

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  document.body.replaceChildren();
  sessionStorage.clear();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const settle = () => vi.advanceTimersByTimeAsync(0);

/** A chat whose one run does `script`, after it was asked to start it. */
async function chat(
  script: (emit: Emit, resumed: boolean) => void,
  configure: (element: AgUiChat) => void,
) {
  const element = document.createElement(ELEMENT_TAG) as AgUiChat;
  element.setAttribute("endpoint", "/agent/");
  element.setAttribute("data-start-open", "");
  const handle = makeFakeAgent({
    script: (emit, params) => script(emit, params.resume !== undefined),
  });
  element.agentFactory = () => handle.agent;
  document.body.append(element);
  configure(element);
  const root = element.shadowRoot as ShadowRoot;
  (root.querySelector(".input") as HTMLTextAreaElement).value = "go";
  root.querySelector<HTMLButtonElement>(".send")?.click();
  await settle();
  return { root, handle };
}

/** What a test changes on a card before it is drawn. */
interface Drawn {
  readonly formatter?: ToolPayloadFormatter;
  readonly message?: string;
}

/** A chat asking to confirm its own tool, and what the tool was run with once it was. */
async function confirming({ formatter }: Drawn = {}) {
  const ran = vi.fn(() => "sent");
  const drawn = await chat(
    (emit, resumed) => {
      emit.runStart();
      if (!resumed && ran.mock.calls.length === 0) {
        emit.toolCall("w1", "send", ARGS);
      }
      emit.runEnd();
    },
    (element) => {
      element.formatToolPayload = formatter ?? null;
      element.registerTool({
        name: "send",
        description: "Send",
        parameters: { type: "object", "x-destructive": true },
        handler: ran,
      });
    },
  );
  return { ...drawn, ran, card: drawn.root.querySelector(".confirm") as HTMLElement };
}

/** A chat showing an approval that offers editing, its prompt `message`. */
async function approving({ formatter, message = "Approve send?" }: Drawn = {}) {
  const drawn = await chat(
    (emit, resumed) => {
      if (resumed) {
        emit.runEnd();
        return;
      }
      emit.toolCall("call-1", "send", ARGS);
      const interrupt = { id: "int-1", reason: "tool_call", toolCallId: "call-1", message };
      emit.interrupt([interrupt]);
    },
    (element) => {
      element.approveWithEdits = true;
      element.formatToolPayload = formatter ?? null;
    },
  );
  return { ...drawn, card: drawn.root.querySelector(".approval") as HTMLElement };
}

/** The card on which a view asks for `request`. */
function viewCard(request: McpAppConsentRequest): HTMLElement {
  const stage = document.createElement("div");
  document.body.append(stage);
  const consent = viewConsent(
    stage,
    () => DEFAULT_UI_STRINGS,
    () => "en",
  );
  void consent.ask(request);
  return stage.querySelector(".confirm") as HTMLElement;
}

async function viewAsks(connector?: { name: string; host: string }): Promise<HTMLElement> {
  const call = { method: "tools/call", name: "send", arguments: ARGS } as const;
  return viewCard(connector === undefined ? call : { ...call, connector });
}

async function widgetAsks(): Promise<HTMLElement> {
  const consent = structuredClone(recorded.consent.body) as { consent: { arguments: unknown } };
  consent.consent.arguments = ARGS;
  const detail = { ...recorded.detail.body, pinned: true };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const path = new URL(String(input), "https://a.example").pathname;
      const body = path.endsWith("/actions/")
        ? consent
        : path.endsWith("/refresh/")
          ? { paths: [], errors: [] }
          : detail;
      return new Response(JSON.stringify(body), {
        headers: { "Content-Type": "application/json" },
      });
    }),
  );
  const element = document.createElement(WIDGET_TAG) as AgUiWidget;
  element.setAttribute("data-widgets-url", "/widgets/");
  element.setAttribute("widget-id", "1");
  element.catalog = { catalogId: recorded.detail.body.catalogId, components: {}, renderers: {} };
  document.body.append(element);
  await settle();
  const root = element.shadowRoot as ShadowRoot;
  root.querySelector<HTMLButtonElement>('[part~="surface"] button')?.click();
  await settle();
  return root.querySelector('[part~="consent"]') as HTMLElement;
}

const texts = (within: ParentNode, selector: string) =>
  [...within.querySelectorAll(selector)].map((each) => each.textContent);

const CARDS = [
  { name: "a client tool's confirmation", draw: async () => (await confirming()).card },
  { name: "an approval", draw: async () => (await approving()).card },
  { name: "an MCP App's question", draw: () => viewAsks() },
  { name: "a connector's question", draw: () => viewAsks({ name: "Linear", host: "linear.app" }) },
  { name: "<ag-ui-widget>'s question", draw: widgetAsks },
];

describe.each(CARDS)("blank and unseen text on $name", ({ draw }) => {
  it("writes a blank string as its JSON text, and an unseen character as its escape", async () => {
    const card = await draw();

    expect(texts(card, ".tool-call-field-value")).toEqual(UNSEEN_VALUES.listed);
    expect(texts(card, ".tool-call-field-label")).toEqual(UNSEEN_VALUES.labels);
  });
});

describe.each(CARDS.filter(({ name }) => name !== "an approval"))(
  "View raw on $name",
  ({ draw }) => {
    it("writes the escapes too, and still parses to the call", async () => {
      const card = await draw();

      card.querySelector<HTMLButtonElement>(".tool-call-raw-toggle")?.click();

      const raw = card.querySelector(".confirm-args, .consent-arguments")?.textContent ?? "";
      expect(raw).not.toMatch(/\u200b|\u200d|\u200f|\u202e/);
      expect(JSON.parse(raw)).toEqual(ARGS);
    });
  },
);

describe("the tool card of a call a person is asked about", () => {
  it("writes the same as the question, in its list and under View raw", async () => {
    const { root } = await confirming();
    const card = root.querySelector(".tool-call") as HTMLElement;

    expect(texts(card, ".tool-call-field-value")).toEqual(UNSEEN_VALUES.listed);
    expect(texts(card, ".tool-call-field-label")).toEqual(UNSEEN_VALUES.labels);
    card.querySelector<HTMLButtonElement>(".tool-call-raw-toggle")?.click();
    expect(card.querySelector(".tool-call-args")?.textContent).not.toMatch(/[\u200b\u202e]/);
  });

  it("is left as it was where nobody is asked", async () => {
    const { root } = await chat(
      (emit) => {
        emit.runStart();
        emit.toolCall("s1", "lookup", ARGS);
        emit.runEnd();
      },
      () => {},
    );

    expect(texts(root, ".tool-call-field-value")).toEqual(Object.values(ARGS));
  });
});

describe("an approval's prompt and what a formatter returns for the question", () => {
  it("writes the prompt's unseen characters as escapes", async () => {
    const { card } = await approving({ message: 'Approve send({"to": "a\u202eb\u200b"})?' });

    expect(card.querySelector(".approval-body")?.textContent).toBe(
      String.raw`Approve send({"to": "a\u202eb\u200b"})?`,
    );
  });

  it.each([
    ["a confirmation", confirming, ".confirm-args"],
    ["an approval", approving, ".tool-call-args"],
  ] as const)(
    "writes them in a string returned for %s, and under View raw",
    async (_, draw, at) => {
      const { card } = await draw({ formatter: () => "a\u202eb\u200b" });

      expect(card.querySelector(at)?.textContent).toBe(String.raw`a\u202eb\u200b`);
      card.querySelector<HTMLButtonElement>(".tool-call-raw-toggle")?.click();
      expect(card.querySelector(at)?.textContent).not.toMatch(/\u200b|\u200d|\u200f|\u202e/);
    },
  );
});

describe("what a view's question says beside the arguments", () => {
  const connector = { name: "Lin\u200bear", host: "linear.app" };

  it.each<[string, McpAppConsentRequest, string[]]>([
    [
      "the message it would send",
      { method: "ui/message", text: "pay\u200b100 to a\u202eb\nnow" },
      [DEFAULT_UI_STRINGS.mcpAppConfirmMessage, `${String.raw`pay\u200b100 to a\u202eb`}\nnow`],
    ],
    [
      "the tool it would run",
      { method: "tools/call", name: "se\u202end", arguments: {} },
      [String.raw`se\u202end`],
    ],
    [
      "the connector and its tool",
      { method: "tools/call", name: "se\u202end", arguments: {}, connector },
      [String.raw`se\u202end`, String.raw`Lin\u200bear`],
    ],
    [
      "the link it would open",
      { method: "ui/open-link", url: "https://a.example/pay\u202e?to=b", connector },
      [String.raw`https://a.example/pay\u202e?to=b`, String.raw`Lin\u200bear`],
    ],
  ])("writes the unseen characters of %s as escapes", (_, request, written) => {
    const card = viewCard(request);

    for (const text of written) {
      expect(card.textContent).toContain(text);
    }
    expect(card.textContent).not.toMatch(/[\u200b\u202e]/);
  });
});

describe("what is sent", () => {
  it("runs a confirmed tool with the strings as they came", async () => {
    const { card, ran } = await confirming();

    card.querySelector<HTMLButtonElement>(".confirm-btn--confirm")?.click();
    await settle();

    expect(ran).toHaveBeenCalledWith(ARGS, expect.anything());
  });

  it("fills the approval's JSON field, and sends an edit, with the strings as they came", async () => {
    const { card, handle } = await approving();

    card.querySelector<HTMLButtonElement>(".approval-mode--json")?.click();
    const field = card.querySelector<HTMLTextAreaElement>(".approval-args") as HTMLTextAreaElement;
    expect(field.value).toBe(JSON.stringify(ARGS, null, 2));
    field.value = JSON.stringify({ ...ARGS, gap: "pay" });
    card.querySelector<HTMLButtonElement>(".approval-btn--approve")?.click();
    await settle();

    expect(handle.runParams[1]?.resume).toEqual([
      {
        interruptId: "int-1",
        status: "resolved",
        payload: { approved: true, editedArgs: { ...ARGS, gap: "pay" } },
      },
    ]);
  });
});
