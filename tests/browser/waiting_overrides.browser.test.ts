import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { A2UI_CATALOG } from "../../src/a2ui/a2ui_catalog.js";
import { registerA2ui } from "../../src/a2ui.js";
import { ELEMENT_TAG, TOOL_DISPLAY } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { type Emit, makeFakeAgent } from "../helpers/fake_agent.js";

/**
 * What says that the chat, a file or a press waits is the host's to change: each `::part()` rule
 * here sets what the component's own stylesheet sets on the same element, and each text is given
 * through `strings`. In the browser because only a cascade tells whose rule won.
 */

const MODES = Object.values(TOOL_DISPLAY);
const PINK = "rgb(255, 0, 128)";
const BLUE = "rgb(0, 0, 200)";

beforeAll(() => {
  defineChat();
});

beforeEach(async () => {
  await page.viewport(1280, 800);
});

afterEach(() => {
  document.body.replaceChildren();
  for (const sheet of document.querySelectorAll("style[data-host]")) {
    sheet.remove();
  }
  vi.restoreAllMocks();
});

/** The page's own stylesheet, one rule for each part. */
function hostRules(rules: Readonly<Record<string, string>>): void {
  const sheet = document.createElement("style");
  sheet.setAttribute("data-host", "");
  sheet.textContent = Object.entries(rules)
    .map(([part, css]) => `${ELEMENT_TAG}::part(${part}) { ${css} }`)
    .join("\n");
  document.head.append(sheet);
}

async function mount(
  script: (emit: Emit) => void | Promise<void>,
  attributes: Readonly<Record<string, string>> = {},
  prepare: (el: AgUiChat) => void = () => {},
) {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  for (const [name, value] of Object.entries(attributes)) {
    el.setAttribute(name, value);
  }
  el.style.setProperty("--ag-ui-motion", "0s");
  el.askUser = true;
  el.agentFactory = () => makeFakeAgent({ script }).agent;
  prepare(el);
  document.body.append(el);
  const root = el.shadowRoot as ShadowRoot;
  const part = (name: string, index = 0): HTMLElement =>
    root.querySelectorAll<HTMLElement>(`[part~="${name}"]`)[index] as HTMLElement;
  const look = (name: string, pseudo?: string) => getComputedStyle(part(name), pseudo);
  return { el, root, part, look };
}

const EMBEDDED = { placement: "embedded", style: "width: 375px; height: 640px" };

const question = (emit: Emit): void => {
  emit.runStart();
  emit.toolCall("q1", "ask_user", { question: "Which day?", options: ["Mon", "Tue"] });
  emit.runEnd();
};
const approvals = (emit: Emit): void => {
  emit.runStart();
  emit.toolCall("e1", "create_event", { title: "Design sync" });
  emit.toolCall("e2", "create_event", { title: "Retro" });
  emit.interrupt([
    { id: "int-1", reason: "tool_call", toolCallId: "e1", message: "Create the first?" },
    { id: "int-2", reason: "tool_call", toolCallId: "e2", message: "Create the second?" },
  ]);
};

describe("the mark of a collapsed chat that waits", () => {
  const collapsed = async (attributes: Record<string, string>) => {
    const chat = await mount(question, attributes, (el) => {
      el.strings = { chatWaiting: "Wartet auf Sie" };
    });
    chat.el.setCollapsed(true);
    void chat.el.sendMessage("go");
    await vi.waitFor(() => expect(chat.el.asking).toBe(true));
    return chat;
  };

  it.each([
    ["launcher", {}],
    ["rail", { placement: "sidebar" }],
  ])("is the host's on the %s: its colour, size, ring and place", async (_, attributes) => {
    hostRules({
      "launcher-waiting": `width: 20px; height: 10px; background: ${PINK}; box-shadow: none; border-radius: 0`,
      "launcher-waiting-mark": "position: absolute; right: auto; bottom: auto; top: 3px; left: 5px",
    });
    const { look, part } = await collapsed(attributes);
    expect(look("launcher-waiting")).toMatchObject({
      width: "20px",
      height: "10px",
      backgroundColor: PINK,
      boxShadow: "none",
      borderRadius: "0px",
    });
    expect(look("launcher-waiting-mark")).toMatchObject({ top: "3px", left: "5px" });
    expect(part("launcher-waiting").textContent).toBe("Wartet auf Sie");
    expect(part("launcher-waiting").title).toBe("Wartet auf Sie");
  });

  it.each([
    ["bar", "launcher-waiting", 1280, { "collapse-to": "bar" }],
    [
      "strip",
      "sheet-strip-waiting",
      375,
      { "collapse-to": "peek", "data-small-viewport": "sheet" },
    ],
  ])("is the host's on the %s: its words and its dot", async (_, name, width, attributes) => {
    await page.viewport(width, 800);
    hostRules({
      [name]: `font-size: 20px; font-weight: 700; color: ${BLUE}`,
      [`${name}-mark`]: "order: -1; min-width: 40px",
    });
    const dot = document.createElement("style");
    dot.setAttribute("data-host", "");
    dot.textContent = `${ELEMENT_TAG}::part(${name})::before { width: 12px; height: 12px; background: ${PINK}; }`;
    document.head.append(dot);
    const { look, part } = await collapsed(attributes);
    expect(part(name).textContent).toBe("Wartet auf Sie");
    expect(look(name)).toMatchObject({ fontSize: "20px", fontWeight: "700", color: BLUE });
    expect(look(name, "::before")).toMatchObject({ width: "12px", backgroundColor: PINK });
    expect(look(`${name}-mark`)).toMatchObject({ order: "-1", minWidth: "40px" });
  });

  it("follows the accent token", async () => {
    const { el, look } = await collapsed({});
    el.style.setProperty("--ag-ui-accent", PINK);
    expect(look("launcher-waiting").backgroundColor).toBe(PINK);
  });
});

describe.each(MODES)("a waiting call in the %s display", (mode) => {
  const words = {
    toolHeld: "wartet auf die anderen",
    toolDeferred: "wartet auf Sie",
    decisionApproved: "von Ihnen genehmigt",
  };
  const shown = async (script: (emit: Emit) => void) => {
    const chat = await mount(script, { ...EMBEDDED, "data-tool-display": mode }, (el) => {
      el.strings = words;
    });
    void chat.el.sendMessage("go");
    await vi.waitFor(() => expect(chat.el.asking).toBe(true));
    return chat;
  };

  it("has a held mark, an open one and a decision of the host's", async () => {
    hostRules({
      "tool-card-icon-held": `border-color: ${PINK}; border-radius: 0`,
      "tool-card-icon-deferred": `background: ${BLUE}; border-radius: 0`,
      "tool-card-status-held": `color: ${PINK}`,
      "approval-decision": `color: ${PINK}; font-style: normal; text-align: start`,
    });
    const { look, part, root } = await shown(approvals);
    (root.querySelector(".approval-btn--approve") as HTMLElement).click();
    await vi.waitFor(() => expect(part("tool-card-held")).toBeTruthy());

    expect(look("tool-card-icon-held")).toMatchObject({
      borderTopColor: PINK,
      borderBottomColor: PINK,
      borderRadius: "0px",
    });
    expect(look("tool-card-icon-deferred")).toMatchObject({
      backgroundColor: BLUE,
      borderRadius: "0px",
    });
    expect(root.querySelectorAll('[part~="tool-card-icon-pending"]')).toHaveLength(0);
    expect(look("tool-card-status-held").color).toBe(PINK);
    expect(part("tool-card-status-held").textContent).toBe(words.toolHeld);
    expect(part("tool-card-status-deferred").textContent).toBe(words.toolDeferred);
    expect(look("approval-decision")).toMatchObject({
      color: PINK,
      fontStyle: "normal",
      textAlign: "start",
    });
    expect(part("approval-decision").textContent).toBe(words.decisionApproved);
  });

  it("has a mark of the host's while a question is open", async () => {
    hostRules({ "tool-card-icon-deferred": `background: ${PINK}` });
    const { look } = await shown(question);
    expect(look("tool-card-icon-deferred").backgroundColor).toBe(PINK);
  });
});

it("a step group that is only held is told from one that waits for the person", async () => {
  hostRules({
    "tool-group-icon-waiting": `background: ${BLUE}`,
    "tool-group-icon-held": `background: ${PINK}; transform: none`,
    "tool-group-held": "opacity: 0.5",
  });
  const { el, root, look } = await mount((emit) => {
    emit.runStart();
    emit.toolCall("e1", "create_event", { title: "Design sync" });
    emit.text("And one more:");
    emit.textEnd("And one more:");
    emit.toolCall("e2", "create_event", { title: "Retro" });
    emit.interrupt([
      { id: "int-1", reason: "tool_call", toolCallId: "e1", message: "Create the first?" },
      { id: "int-2", reason: "tool_call", toolCallId: "e2", message: "Create the second?" },
    ]);
  }, EMBEDDED);
  void el.sendMessage("go");
  await vi.waitFor(() => expect(el.asking).toBe(true));
  expect(root.querySelectorAll(".tool-group")).toHaveLength(2);
  (root.querySelector(".approval-btn--approve") as HTMLElement).click();
  await vi.waitFor(() =>
    expect(root.querySelectorAll('[part~="tool-group-held"]')).toHaveLength(1),
  );
  expect(look("tool-group-icon-held")).toMatchObject({ backgroundColor: PINK, transform: "none" });
  expect(look("tool-group-held").opacity).toBe("0.5");
  expect(look("tool-group-icon-waiting").backgroundColor).toBe(BLUE);
});

it("the tray, its line and its failed chip are the host's, and so is the queue's label", async () => {
  hostRules({
    "attachment-tray": "max-height: 77px; overflow-y: visible",
    "attachment-note": `color: ${PINK}; font-size: 20px; padding: 1px`,
    "attachment-chip-error": `border-color: ${BLUE}`,
    "attachment-chip-size-error": `color: ${BLUE}; white-space: nowrap; min-width: 9px`,
    "attachment-chip-bar": "flex-basis: 99px",
    "attachment-chip-bar-fill": "transition-duration: 3s",
    "queued-label": `color: ${PINK}; font-size: 20px`,
  });
  const { el, root, look, part } = await mount(
    async (emit) => {
      emit.runStart();
      await new Promise(() => {});
    },
    EMBEDDED,
    (chat) => {
      chat.strings = { queued: "Wartet", filesWaitForRun: "Dateien bleiben hier." };
      chat.uploadHandler = ({ name }) =>
        name === "bad.pdf" ? Promise.reject(new Error("Nein.")) : new Promise(() => {});
    },
  );
  await expect.poll(() => root.querySelector(".attachment-tray")).not.toBeNull();
  const input = root.querySelector(".input") as HTMLTextAreaElement;
  for (const text of ["first", "second"]) {
    input.value = text;
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  }
  el.attachFile(new File(["x"], "bad.pdf"));
  el.attachFile(new File(["x"], "slow.pdf"));
  await vi.waitFor(() => expect(part("attachment-chip-error")).toBeTruthy());

  expect(look("attachment-tray").maxHeight).toBe("77px");
  expect(look("attachment-note")).toMatchObject({ color: PINK, fontSize: "20px" });
  expect(part("attachment-note").textContent).toBe("Dateien bleiben hier.");
  expect(look("attachment-chip-error").borderTopColor).toBe(BLUE);
  expect(root.querySelectorAll('[part~="attachment-chip-error"]')).toHaveLength(1);
  expect(look("attachment-chip-size-error")).toMatchObject({
    color: BLUE,
    whiteSpace: "nowrap",
    minWidth: "9px",
  });
  expect(root.querySelectorAll('[part~="attachment-chip-size-error"]')).toHaveLength(1);
  expect(look("attachment-chip-bar").flexBasis).toBe("99px");
  expect(look("attachment-chip-bar-fill").transitionDuration).toBe("3s");
  expect(look("queued-label")).toMatchObject({ color: PINK, fontSize: "20px" });
  expect(part("queued-label").textContent).toBe("Wartet");
});

it("a surface's disabled button and the line of a press not sent are the host's", async () => {
  hostRules({ "a2ui-notice-unsent": `margin-top: 31px; color: ${PINK}; border-style: solid` });
  const disabled = document.createElement("style");
  disabled.setAttribute("data-host", "");
  disabled.textContent = `${ELEMENT_TAG}::part(a2ui-button-control):disabled { opacity: 0.9; background: ${BLUE}; }`;
  document.head.append(disabled);
  let release: () => void = () => {};
  const components = [
    { id: "root", component: "Button", child: "label", action: { event: { name: "submit" } } },
    { id: "label", component: "Text", text: "Submit" },
  ];
  const { el, root, look, part } = await mount(
    async (emit) => {
      emit.runStart();
      emit.activity(
        "a2ui-surface",
        {
          a2ui_operations: [
            {
              version: "1.0",
              createSurface: { surfaceId: "s", catalogId: A2UI_CATALOG.catalogId, components },
            },
          ],
        },
        "surface-1",
      );
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      emit.runEnd();
    },
    EMBEDDED,
    (chat) => registerA2ui(chat, { strings: { noticeUnsent: "Nicht gesendet." } }),
  );
  void el.sendMessage("a form");
  const button = await vi.waitFor(() => {
    const found = root.querySelector('[part~="a2ui-button-control"]') as HTMLButtonElement;
    expect(found.disabled).toBe(true);
    return found;
  });
  expect(getComputedStyle(button)).toMatchObject({ opacity: "0.9", backgroundColor: BLUE });

  release();
  await vi.waitFor(() => expect(button.disabled).toBe(false));
  vi.spyOn(el, "run").mockResolvedValue(false);
  await userEvent.click(button);
  await vi.waitFor(() => expect(part("a2ui-notice-unsent")).toBeTruthy());
  expect(part("a2ui-notice-unsent").textContent).toBe("Nicht gesendet.");
  expect(look("a2ui-notice-unsent")).toMatchObject({
    marginTop: "31px",
    color: PINK,
    borderTopStyle: "solid",
  });
});
