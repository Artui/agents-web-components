import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import type { ClientConversationStore } from "../../src/core/conversation_store.js";
import { defineChat } from "../../src/core/define_chat.js";
import { viewConsent } from "../../src/mcp_apps/view_consent.js";
import { requestApproval } from "../../src/ui/interrupts/approval_card.js";
import { requestConfirmation } from "../../src/ui/interrupts/confirmation_card.js";
import { requestQuestion } from "../../src/ui/interrupts/question_card.js";
import { SubAgentPanel } from "../../src/ui/progress/subagent_panel.js";
import { subAgentUpdate } from "../../src/ui/progress/subagent_update.js";
import { ToolCallCard } from "../../src/ui/progress/tool_call_card.js";
import { DEFAULT_UI_STRINGS } from "../../src/ui/ui_strings.js";
import connectors from "../fixtures/connectors.json";
import recorded from "../fixtures/connectors_need_connect.json";
import routines from "../fixtures/routines.json";
import { makeFakeAgent } from "../helpers/fake_agent.js";
import { taskStep } from "../helpers/task_control_fixture.js";

/**
 * The buttons a chat draws in its transcript, its history drawer and above its
 * composer, measured in every built-in theme: one height and one centre line in
 * a row, and one look for what does one thing.
 */

const DEFAULT_THEMES = ["", "dark", "acme"];
const OTHER_THEMES = ["classic", "classic dark", "code", "soft", "soft dark", "ledger"];
const THEMES = [...DEFAULT_THEMES, ...OTHER_THEMES];

type Tokens = Readonly<Record<string, string>>;
interface Options {
  readonly theme?: string;
  readonly tokens?: Tokens;
  readonly width?: number;
}

function all(el: HTMLElement, selector: string): HTMLElement[] {
  return [...(el.shadowRoot as ShadowRoot).querySelectorAll<HTMLElement>(selector)].filter((each) =>
    each.checkVisibility(),
  );
}

function one(el: HTMLElement, selector: string): HTMLElement {
  const [found] = all(el, selector);
  if (found === undefined) {
    throw new Error(`no ${selector} in the shadow root`);
  }
  return found;
}

const store: ClientConversationStore = {
  threadId: () => "t0",
  setActiveThread: () => {},
  loadMessages: () => Promise.resolve(null),
  saveMessages: () => {},
  loadCheckpoint: () => null,
  saveCheckpoint: () => {},
  clear: () => {},
  listThreads: () =>
    Promise.resolve([
      { threadId: "t0", title: "Standup", updatedAt: 1, preview: "Notes" },
      { threadId: "t1", title: "Budget", updatedAt: 1, preview: "Figures" },
    ]),
  renameThread: () => {},
};

function chat(
  { theme = "", tokens = {}, width = 375 }: Options,
  set: Tokens = {},
  own: Partial<Pick<AgUiChat, "uploadHandler">> = {},
): AgUiChat {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  for (const [name, value] of Object.entries({ placement: "embedded", theme, ...set })) {
    el.setAttribute(name, value);
  }
  el.style.cssText = `width: ${width}px; height: 700px`;
  for (const [name, value] of Object.entries(tokens)) {
    el.style.setProperty(name, value);
  }
  Object.assign(el, { conversationStore: store, ...own });
  document.body.append(el);
  return el;
}

/** A card that asks for a decision, drawn in a chat's transcript. */
function asking(
  kind: "approval" | "confirm" | "consent" | "question",
  options: Options = {},
): AgUiChat {
  const el = chat(options);
  const list = one(el, ".messages");
  if (kind === "approval") {
    const args = { room: "oak", day: "2026-08-14" };
    const shown = { arguments: new Map([["room", { title: "Room" }]]) };
    const request = { message: "Book it?", toolName: "book_room", args };
    void requestApproval(list, request, { onEdit: () => {}, display: shown });
  } else if (kind === "confirm") {
    const request = { toolName: "delete_rows", args: { count: 12 } };
    void requestConfirmation(list, request, { onAlwaysAllow: () => {} });
  } else if (kind === "consent") {
    const consent = viewConsent(
      list,
      () => DEFAULT_UI_STRINGS,
      () => "en",
    );
    void consent.ask({ method: "tools/call", name: "delete_rows", arguments: { count: 12 } });
  } else {
    void requestQuestion(list, { question: "Which?", options: ["One", "Two"] });
  }
  return el;
}

/** The history drawer, open on two conversations. */
async function drawer(options: Options = {}, set: Tokens = {}): Promise<AgUiChat> {
  const el = chat(options, set);
  el.openThreads();
  await expect.poll(() => all(el, ".drawer-row").length).toBe(2);
  return el;
}

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
}

/** A chat whose run left a connector out, over a server that lists it and a routine. */
async function unconnected(options: Options = {}): Promise<AgUiChat> {
  const frames = [
    { type: "RUN_STARTED", threadId: "t0", runId: "r1" },
    recorded.needConnect,
    { type: "RUN_FINISHED", threadId: "t0", runId: "r1" },
  ];
  const body = frames.map((frame) => `data: ${JSON.stringify(frame)}\n\n`).join("");
  const [linear] = connectors.answers.list.body.connectors;
  const answer = async (input: RequestInfo | URL): Promise<Response> => {
    const url = String(input);
    if (url.startsWith("/connectors/")) {
      return json({ connectors: [{ ...linear, authorized: false }] });
    }
    if (url.startsWith("/routines/")) {
      return json({ ...routines.answers.list.body, canDelete: true });
    }
    return new Response(body, { headers: { "content-type": "text/event-stream" } });
  };
  vi.stubGlobal("fetch", vi.fn(answer));
  const el = chat(options, {
    endpoint: "/agent/",
    "data-connectors-url": "/connectors/",
    "data-routines-url": "/routines/",
  });
  await el.sendMessage("What is on my calendar?");
  await expect.poll(() => all(el, ".connect-row-button").length).toBeGreaterThan(0);
  return el;
}

/** A task that asks a question, with its controls: Steer, Answer, Cancel and Stop. */
async function delegated(options: Options = {}): Promise<AgUiChat> {
  const el = chat(options, { endpoint: "/agent/", "data-tool-display": "full" });
  // The controls' rules arrive with a run's first delegation, which names no card here.
  el.agentFactory = () =>
    makeFakeAgent({
      script: (emit) => {
        emit.subAgentStarted("run-0", "loader", "no-card");
        emit.runEnd();
      },
    }).agent;
  await el.sendMessage("load");
  const sheet = () => [...((el.shadowRoot as ShadowRoot).adoptedStyleSheets[0]?.cssRules ?? [])];
  await expect
    .poll(() => sheet().some((rule) => rule.cssText.includes(".subagent-controls")))
    .toBe(true);
  const panel = new SubAgentPanel(undefined, {
    available: () => true,
    send: async () => ({ ok: true }),
    stop: async () => ({ ok: true }),
  });
  const card = new ToolCallCard("delegate_task", { agent_name: "researcher" });
  card.subagentSlot.append(panel.element);
  one(el, ".messages").append(card.element);
  for (const phase of ["backgrounded", "question"]) {
    panel.report(subAgentUpdate(taskStep("question", phase)) as never);
  }
  return el;
}

/** An empty chat that offers two starters. */
async function starting(options: Options = {}): Promise<AgUiChat> {
  const skills = ["Summarize", "Draft"].map((title) => ({
    name: title.toLowerCase(),
    title,
    prompt: title,
    chip: true,
  }));
  const el = chat(options, {
    endpoint: "/agent/",
    "data-skills": JSON.stringify(skills),
    "data-prompt-chips": "true",
  });
  await expect.poll(() => all(el, ".skill-chip").length).toBe(2);
  return el;
}

/** A chat mid-run, with two messages queued and two files attached, one of them refused. */
async function composing(options: Options = {}): Promise<AgUiChat> {
  const uploadHandler = ({ name, type, size }: File) =>
    name === "bad.csv"
      ? Promise.reject(new Error("refused"))
      : Promise.resolve({ id: name, name, mime: type, size });
  const el = chat(options, { endpoint: "/agent/" }, { uploadHandler });
  el.agentFactory = () =>
    makeFakeAgent({
      script: async (emit) => {
        emit.runStart();
        await new Promise(() => {});
      },
    }).agent;
  const input = one(el, ".input") as HTMLTextAreaElement;
  for (const text of ["first", "and the totals", "and the dates"]) {
    input.value = text;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  }
  await expect.poll(() => all(el, ".queued-chip").length).toBe(2);
  const root = el.shadowRoot as ShadowRoot;
  await expect.poll(() => root.querySelector(".attachment-tray")).not.toBeNull();
  const picker = root.querySelector(".attach-input") as HTMLInputElement;
  const files = new DataTransfer();
  files.items.add(new File(["a,b"], "good.csv", { type: "text/csv" }));
  files.items.add(new File(["a,b"], "bad.csv", { type: "text/csv" }));
  picker.files = files.files;
  picker.dispatchEvent(new Event("change", { bubbles: true }));
  await expect.poll(() => all(el, ".attachment-chip--error").length).toBe(1);
  await expect.poll(() => all(el, ".attachment-chip--ready").length).toBe(1);
  return el;
}

const height = (el: HTMLElement): number => Math.round(el.getBoundingClientRect().height * 10) / 10;
const centre = (el: HTMLElement): number => {
  const { top, height: tall } = el.getBoundingClientRect();
  return top + tall / 2;
};

/** Every control is `size` tall and on one line with the others. */
function expectOneRow(controls: readonly HTMLElement[], size: number, count: number): void {
  expect(controls.map(height)).toEqual(Array.from({ length: count }, () => size));
  for (const each of controls) {
    expect(Math.abs(centre(each) - centre(controls[0] as HTMLElement))).toBeLessThan(0.6);
  }
}

const looks = (el: HTMLElement) => {
  const style = getComputedStyle(el);
  return {
    fill: style.backgroundColor,
    line: `${style.borderTopWidth} ${style.borderTopStyle} ${style.borderTopColor}`,
    ink: style.color,
    radius: style.borderTopLeftRadius,
    text: `${style.fontWeight} ${style.fontSize}`,
    height: height(el),
  };
};
const CLEAR = "rgba(0, 0, 0, 0)";

/** The sRGB a screen shows where `colours` are painted one over the other on white. */
function painted(...colours: readonly string[]): number[] {
  const canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  const context = canvas.getContext("2d") as CanvasRenderingContext2D;
  for (const each of ["#ffffff", ...colours]) {
    context.fillStyle = each;
    context.fillRect(0, 0, 1, 1);
  }
  return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
}

function luminance(rgb: readonly number[]): number {
  const [r = 0, g = 0, b = 0] = rgb.map((channel) => {
    const part = channel / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The contrast of an element's line against what is painted behind the element. */
function lineContrast(el: HTMLElement): number {
  const behind: string[] = [];
  for (let node: Node | null = el.parentNode; node !== null; ) {
    if (node instanceof Element) {
      behind.unshift(getComputedStyle(node).backgroundColor);
    }
    node = node instanceof ShadowRoot ? node.host : node.parentNode;
  }
  const [light, dark] = [
    luminance(painted(...behind, getComputedStyle(el).borderTopColor)),
    luminance(painted(...behind)),
  ].sort((a, b) => b - a) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

/** What `name` draws in the element, as a computed colour. */
function colour(el: HTMLElement, name: string): string {
  const probe = document.createElement("span");
  probe.style.color = `var(${name})`;
  (el.shadowRoot as ShadowRoot).append(probe);
  const { color } = getComputedStyle(probe);
  probe.remove();
  return color;
}

beforeAll(() => {
  defineChat();
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

/** Wide enough for each row to be one line. */
const WIDE = 520;

describe.each(THEMES)("the rows of a chat under theme '%s'", (theme) => {
  const options = { theme, width: WIDE };

  it("give every button of a card that asks for a decision 36px", () => {
    const approval = asking("approval", options);
    expectOneRow(all(approval, ".approval-modes button"), 36, 2);
    expectOneRow(all(approval, ".approval-actions button"), 36, 2);
    expectOneRow(all(asking("confirm", options), ".confirm-actions button"), 36, 3);
    expectOneRow(all(asking("consent", options), ".confirm-actions button"), 36, 2);
    expectOneRow(all(asking("question", options), ".question-actions button"), 36, 1);
  });

  it("line up the history drawer's header, its rows and the question Delete asks", async () => {
    const el = await drawer(options);
    expectOneRow(all(el, ".drawer-header button"), 30, 2);
    expectOneRow(all(el, ".drawer-row:first-child .drawer-row-actions button"), 30, 2);
    one(el, ".drawer-row-delete").click();
    expectOneRow(all(el, ".drawer-confirm button"), 30, 2);
  });

  it("give Connect the height it has in the connectors list", async () => {
    const el = await unconnected(options);
    expect(all(el, ".connect-row-button").map(height)).toEqual([30, 30]);
  });

  it("line up a task's controls, and the reply field with its Send", async () => {
    const el = await delegated(options);
    expectOneRow(all(el, ".subagent-actions button"), 24, 3);
    one(el, ".subagent-steer").click();
    expectOneRow(all(el, ".subagent-reply > *"), 24, 2);
  });

  it("give what stands above the composer one height", async () => {
    expectOneRow(all(await starting(options), ".skill-chip"), 30, 2);
    const el = await composing(options);
    expectOneRow(all(el, ".attachment-chip"), 30, 2);
    expectOneRow(all(el, ".queued-chip"), 30, 2);
  });
});

describe.each(DEFAULT_THEMES)("one look for one action, under theme '%s'", (theme) => {
  it("draws the button that agrees alike on every card, and the others alike", () => {
    const approval = asking("approval", { theme });
    const confirm = asking("confirm", { theme });
    const approve = looks(one(approval, ".approval-btn--approve"));
    expect(approve.fill).toBe(colour(approval, "--_accent"));
    expect(looks(one(confirm, ".confirm-btn--confirm"))).toEqual(approve);
    expect(looks(one(asking("question", { theme }), ".question-btn"))).toEqual(approve);
    const deny = looks(one(approval, ".approval-btn--deny"));
    expect(deny.fill).toBe(colour(approval, "--_bg"));
    expect(looks(one(confirm, ".confirm-btn--cancel"))).toEqual(deny);
    const consent = asking("consent", { theme });
    expect(looks(one(consent, ".confirm-btn--confirm"))).toEqual(approve);
    expect(looks(one(consent, ".confirm-btn--cancel"))).toEqual(deny);
    for (const mode of all(approval, ".approval-mode")) {
      expect(looks(mode)).toEqual(deny);
    }
  });

  it("draws Connect in the transcript as the connectors list does, at rest and hovered", async () => {
    const el = await unconnected({ theme, tokens: { "--ag-ui-accent": "#1d4ed8" } });
    const row = one(el, ".connect-row-button");
    const drawn = looks(row);
    await userEvent.hover(row);
    const hovered = [looks(row), getComputedStyle(row).backgroundImage];
    expect(hovered[1]).toContain("linear-gradient");
    await userEvent.unhover(row);
    el.openConnectors();
    await expect.poll(() => all(el, ".skill-row > .skill-editor-btn").length).toBe(1);
    const listed = one(el, ".skill-row > .skill-editor-btn");
    expect(listed.textContent).toBe("Connect");
    expect(looks(listed)).toEqual(drawn);
    await userEvent.hover(listed);
    expect([looks(listed), getComputedStyle(listed).backgroundImage]).toEqual(hovered);
    await userEvent.unhover(listed);
  });

  it("draws the Delete that confirms in the drawer as the routines do", async () => {
    const el = await unconnected({ theme });
    el.openThreads();
    await expect.poll(() => all(el, ".drawer-row").length).toBe(2);
    one(el, ".drawer-row-delete").click();
    // The words on each are black or white by its own rule, which control_styles tests.
    const shape = ({ fill, radius, text, height: tall }: ReturnType<typeof looks>) => {
      return { fill, radius, text, tall };
    };
    const drawn = shape(looks(one(el, ".drawer-confirm-yes")));
    expect(drawn.fill).toBe(colour(el, "--_danger"));
    el.closeThreads();
    el.openRoutines();
    await expect.poll(() => all(el, "[part~='routine-delete']").length).toBeGreaterThan(0);
    one(el, "[part~='routine-delete']").click();
    expect(shape(looks(one(el, "[part~='routine-delete-agree']")))).toEqual(drawn);
  });

  it("fills one of a task's buttons, the next one to press", async () => {
    const el = await delegated({ theme });
    const accent = colour(el, "--_accent");
    const filled = () =>
      all(el, ".subagent-controls button")
        .filter((each) => looks(each).fill === accent)
        .map((each) => each.textContent);
    const plain = looks(one(el, ".subagent-steer"));
    expect(filled()).toEqual(["Answer"]);
    one(el, ".subagent-answer").click();
    expect(filled()).toEqual(["Send"]);
    expect(looks(one(el, ".subagent-answer"))).toEqual(plain);
    one(el, ".subagent-steer").click();
    const steer = one(el, ".subagent-steer");
    expect(steer.getAttribute("aria-expanded")).toBe("true");
    expect(filled()).toEqual(["Send"]);
    expect([looks(steer).fill, looks(steer).line]).toEqual([plain.fill, plain.line]);
    const cancel = looks(one(el, ".subagent-cancel"));
    expect([cancel.ink, cancel.line]).toEqual([
      colour(el, "--_danger"),
      `1px solid ${colour(el, "--_danger")}`,
    ]);
  });

  it("tells a starter, a file and a queued message apart", async () => {
    const starter = looks(one(await starting({ theme }), ".skill-chip"));
    const el = await composing({ theme });
    const file = looks(one(el, ".attachment-chip--ready"));
    const queued = looks(one(el, ".queued-chip"));
    expect([starter.fill, starter.line]).toEqual([CLEAR, `1px solid ${colour(el, "--_line")}`]);
    expect([file.fill, file.line]).toEqual([colour(el, "--_hover"), `1px solid ${CLEAR}`]);
    expect([queued.fill, queued.ink]).toEqual([colour(el, "--_bg"), colour(el, "--_muted")]);
    expect(queued.line).toContain("dashed");
    const refused = looks(one(el, ".attachment-chip--error"));
    expect(refused.line).toBe(`1px solid ${colour(el, "--_danger")}`);
  });
});

describe.each(OTHER_THEMES)("theme '%s'", (theme) => {
  it("keeps the looks it had", async () => {
    const approval = asking("approval", { theme });
    const deny = looks(one(approval, ".approval-btn--deny"));
    expect([deny.radius, deny.text.split(" ")[0]]).toEqual(["8px", "600"]);
    expect(looks(one(approval, ".approval-mode")).text.split(" ")[0]).toBe("400");
    const connecting = await unconnected({ theme });
    expect(looks(one(connecting, ".connect-row-button")).ink).toBe(colour(connecting, "--_accent"));
    const el = await delegated({ theme });
    one(el, ".subagent-answer").click();
    const accent = colour(el, "--_accent");
    expect(looks(one(el, ".subagent-answer")).fill).toBe(accent);
    const send = looks(one(el, ".subagent-reply-send"));
    expect([send.fill, send.ink]).toEqual([colour(el, "--_bg"), accent]);
    expect(looks(one(el, ".subagent-cancel")).line).toBe(`1px solid ${colour(el, "--_border")}`);
    const above = await composing({ theme });
    const queued = looks(one(above, ".queued-chip"));
    expect([queued.fill, queued.ink, queued.line]).toEqual([
      colour(above, "--_bg"),
      colour(above, "--_muted"),
      `1px dashed ${colour(above, "--_border")}`,
    ]);
    expect(looks(one(above, ".attachment-chip--ready")).line).toBe(
      `1px solid ${colour(above, "--_border")}`,
    );
  });
});

describe.each(DEFAULT_THEMES)("a message waiting its turn, under theme '%s'", (theme) => {
  it("is dashed in the colour of its muted text, on the panel's own fill", async () => {
    const el = await composing({ theme });
    const chip = one(el, ".queued-chip");
    const muted = colour(el, "--_muted");
    expect([looks(chip).fill, looks(chip).ink]).toEqual([colour(el, "--_bg"), muted]);
    expect(looks(chip).fill).not.toBe(colour(el, "--_user-bg"));
    expect(looks(chip).line).toBe(`1px dashed ${muted}`);
    expect(lineContrast(chip)).toBeGreaterThanOrEqual(3);
  });

  it("turns its line solid and its text full under the pointer", async () => {
    const el = await composing({ theme });
    const chip = one(el, ".queued-chip");
    await userEvent.hover(chip);
    const full = colour(el, "--_fg");
    expect([looks(chip).ink, looks(chip).line]).toEqual([full, `1px solid ${full}`]);
    await userEvent.unhover(chip);
  });
});

describe("a label longer than its place", () => {
  it("wraps an answer inside a card 280px wide", () => {
    const el = chat({ width: 280 });
    const approve = "Genehmigen und die Buchung sofort und verbindlich ausführen";
    void requestApproval(
      one(el, ".messages"),
      { message: "Book it?" },
      { strings: { ...DEFAULT_UI_STRINGS, approve } },
    );
    const card = one(el, ".approval").getBoundingClientRect();
    const button = one(el, ".approval-btn--approve");
    expect(height(button)).toBeGreaterThan(36);
    expect(button.getBoundingClientRect().right).toBeLessThanOrEqual(card.right);
    expect(button.getBoundingClientRect().left).toBeGreaterThanOrEqual(card.left);
  });

  const LABELS = [
    { delete: "Endgültig löschen", cancel: "Vorgang abbrechen" },
    {
      delete: "Diese Unterhaltung mit allen Nachrichten endgültig und unwiderruflich löschen",
      cancel: "Unterhaltungslöschungsvorgangsabbruchbestätigungsschaltfläche",
    },
  ];
  const PANELS = [
    { placement: "floating", width: 375 },
    { placement: "embedded", width: 280 },
  ];
  const CASES = PANELS.flatMap((panel) =>
    LABELS.map((labels, index) => ({ ...panel, labels, short: index === 0 })),
  );

  it.each(CASES)(
    "keeps the question Delete asks inside the drawer, $placement at $width, $labels.delete",
    async ({ placement, width, labels, short }) => {
      const set = { placement, "data-start-open": "", "data-strings": JSON.stringify(labels) };
      const el = await drawer({ width }, set);
      one(el, ".drawer-row-delete").click();
      const panel = one(el, ".drawer-panel").getBoundingClientRect();
      const buttons = all(el, ".drawer-confirm button");
      expect(buttons).toHaveLength(2);
      for (const each of buttons) {
        const { left, right } = each.getBoundingClientRect();
        expect(left, each.textContent ?? "").toBeGreaterThanOrEqual(panel.left);
        expect(right, each.textContent ?? "").toBeLessThanOrEqual(panel.right);
        expect(each.scrollWidth, each.textContent ?? "").toBeLessThanOrEqual(each.clientWidth);
      }
      // A label that fits a line of the panel moves to one, rather than breaking where it stands.
      if (short) {
        expect(buttons.map(height)).toEqual([30, 30]);
      }
    },
  );
});

describe("the history drawer's marks", () => {
  it("are the package's own icons, and nothing in it is an emoji", async () => {
    const el = await drawer();
    for (const name of ["drawer-close", "drawer-row-rename", "drawer-row-delete"]) {
      const button = one(el, `.${name}`);
      expect(button.textContent).toBe("");
      const mark = button.querySelector("svg.glyph") as SVGElement;
      const { width, height: tall } = mark.getBoundingClientRect();
      expect([width, tall]).toEqual(name === "drawer-close" ? [18, 18] : [16, 16]);
      expect(getComputedStyle(mark).stroke).toBe(getComputedStyle(button).color);
      expect(button.getAttribute("aria-label")).not.toBe("");
    }
    expect(one(el, ".drawer").textContent).not.toMatch(/\p{Extended_Pictographic}/u);
  });
});

describe("a host's own tokens and parts", () => {
  const addRule = (css: string): void => {
    const style = document.createElement("style");
    style.textContent = css;
    document.body.append(style);
  };

  it("size the buttons of every card by --ag-ui-control-size-lg", () => {
    const tokens = { "--ag-ui-control-size-lg": "44px" };
    for (const kind of ["approval", "confirm", "question"] as const) {
      const buttons = all(asking(kind, { tokens }), `.${kind}-actions button`);
      expect(new Set(buttons.map(height))).toEqual(new Set([44]));
    }
  });

  it("give the line of a queued message the colour of the text, not of the borders", async () => {
    const tokens = { "--ag-ui-border": "rgb(1, 1, 1)", "--ag-ui-muted": "rgb(90, 20, 20)" };
    const el = await composing({ tokens });
    expect(looks(one(el, ".queued-chip")).line).toBe("1px dashed rgb(90, 20, 20)");
  });

  it("keep a part's rule over the shared one", async () => {
    addRule(
      "ag-ui-chat::part(question-button) { min-height: 0; padding: 1px; border-radius: 3px; }",
    );
    addRule("ag-ui-chat::part(confirm-confirm) { background: rgb(1, 2, 3); font-weight: 700; }");
    addRule("ag-ui-chat::part(drawer-new) { border-color: rgb(4, 5, 6); }");
    addRule("ag-ui-chat::part(drawer-close) { font-size: 24px; }");
    addRule("ag-ui-chat::part(subagent-answer) { color: rgb(7, 8, 9); }");
    addRule("ag-ui-chat::part(queued-chip) { border-color: rgb(10, 11, 12); }");
    const submit = one(asking("question"), ".question-btn");
    expect(looks(submit).radius).toBe("3px");
    expect(height(submit)).toBeLessThan(24);
    const confirm = looks(one(asking("confirm"), ".confirm-btn--confirm"));
    expect([confirm.fill, confirm.text]).toEqual(["rgb(1, 2, 3)", "700 14px"]);
    const el = await drawer();
    expect(looks(one(el, ".drawer-new")).line).toBe("1px solid rgb(4, 5, 6)");
    expect(one(el, ".drawer-close .glyph").getBoundingClientRect().width).toBe(24);
    expect(looks(one(await delegated(), ".subagent-answer")).ink).toBe("rgb(7, 8, 9)");
    expect(looks(one(await composing(), ".queued-chip")).line).toBe("1px dashed rgb(10, 11, 12)");
  });

  it("keep the effect of the colours and corners set before", async () => {
    const tokens = {
      "--ag-ui-accent": "rgb(10, 20, 200)",
      "--ag-ui-border": "rgb(1, 1, 1)",
      "--ag-ui-assistant-bg": "rgb(200, 250, 200)",
      "--ag-ui-msg-radius": "3px",
      "--ag-ui-radius": "0px",
    };
    const drawn = looks(one(await drawer({ tokens }), ".drawer-new"));
    expect([drawn.ink, drawn.line, drawn.radius]).toEqual([
      "rgb(10, 20, 200)",
      "1px solid rgb(1, 1, 1)",
      "0px",
    ]);
    const approve = looks(one(asking("approval", { tokens }), ".approval-btn--approve"));
    expect([approve.fill, approve.radius]).toEqual(["rgb(10, 20, 200)", "0px"]);
    const el = await composing({ tokens });
    expect(looks(one(el, ".queued-chip")).radius).toBe("3px");
    const file = one(el, ".attachment-chip--ready");
    expect(getComputedStyle(file).backgroundImage).toContain("rgb(200, 250, 200)");
  });
});

describe("an editor that loads its rules later", () => {
  it("leaves the buttons of the chat as they were, at rest, hovered and disabled", async () => {
    for (const theme of ["", "classic"]) {
      const el = await unconnected({ theme });
      void requestConfirmation(one(el, ".messages"), { toolName: "delete_rows", args: {} });
      const cancel = one(el, ".confirm-btn--cancel") as HTMLButtonElement;
      cancel.disabled = true;
      const [connect, spent] = all(el, ".connect-row-button") as [HTMLElement, HTMLButtonElement];
      spent.disabled = true;
      const hovered = async () => {
        await userEvent.hover(connect);
        const drawn = looks(connect);
        await userEvent.unhover(connect);
        return drawn;
      };
      const drawn = async () => [
        await hovered(),
        ...[".confirm-btn--cancel", ".confirm-btn--confirm", ".connect-row-button"].map((each) =>
          looks(one(el, each)),
        ),
        getComputedStyle(spent).opacity,
        getComputedStyle(cancel).opacity,
      ];
      const before = await drawn();
      expect(before.at(-1)).toBe("0.6");
      el.openRoutines();
      await expect.poll(() => all(el, ".routine-buttons").length).toBeGreaterThan(0);
      el.closeRoutines();
      await expect.poll(() => all(el, ".confirm-btn--cancel").length).toBe(1);
      expect(await drawn()).toEqual(before);
    }
  });
});
