import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  NAMED_AGENT_ASK_EVENT,
  NAMED_AGENTS_CHANGE_EVENT,
  NAMED_AGENTS_LIST_EVENT,
} from "../src/constants.js";
import type { AgUiNamedAgents } from "../src/named_agents/ag_ui_named_agents.js";
import recorded from "./fixtures/named_agents.json";
import {
  mountNamedAgents,
  NAMED_AGENTS_URL,
  type NamedAgentsScreen,
  NamedAgentsServer,
  READ_WEEKLY,
  routineOf,
  settle,
  TRIAGE,
  WEEKLY,
  WORK_URL,
} from "./helpers/named_agents_server.js";

/** The list, one agent's page and the form of a new one, drawn by `<ag-ui-named-agents>` alone. */

const STEWARD = recorded.answers.needsSteward;
const OFF = { ...WEEKLY, state: "off" };
const ITEM = `${NAMED_AGENTS_URL}12/`;

let server: NamedAgentsServer;
let heard: { readonly type: string; readonly detail: Record<string, unknown> }[];
const listen = ({ type, detail }: CustomEvent): number => heard.push({ type, detail });
const TYPES = [NAMED_AGENTS_CHANGE_EVENT, NAMED_AGENTS_LIST_EVENT, NAMED_AGENT_ASK_EVENT];

beforeEach(() => {
  server = new NamedAgentsServer();
  server.install();
  heard = [];
  for (const type of TYPES) {
    document.addEventListener(type, listen as unknown as EventListener);
  }
});

afterEach(() => {
  for (const type of TYPES) {
    document.removeEventListener(type, listen as unknown as EventListener);
  }
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

/** The element, with `rows` listed. */
function mounted(
  rows: readonly object[] = [WEEKLY, TRIAGE],
  attributes: Record<string, string> = {},
): Promise<NamedAgentsScreen> {
  server.list = { ...server.list, agents: rows };
  return mountNamedAgents(attributes);
}

async function openedOn(row: object, attributes = {}): Promise<NamedAgentsScreen> {
  const screen = await mounted([row, TRIAGE], attributes);
  await screen.press("named-agent-row-button", String((row as { id: string }).id));
  return screen;
}

const changes = (): unknown[] =>
  heard.filter(({ type }) => type === NAMED_AGENTS_CHANGE_EVENT).map(({ detail }) => detail);

describe("the list", () => {
  it("shows each agent by its name or its handle, with its state and why it is paused", async () => {
    const screen = await mounted();
    expect(screen.title()).toBe("Agents");
    expect(screen.part("panel-view-sub").textContent).toBe("2");
    expect(screen.names()).toEqual(["Weekly report", "triage"]);
    expect(screen.parts("named-agent-state").map((mark) => mark.textContent)).toEqual([
      "On",
      "Paused",
    ]);
    expect(screen.parts("named-agent-description")).toHaveLength(1);
    expect(screen.part("named-agent-reason").textContent).toBe(TRIAGE["pausedReason"]);
  });

  it("calls an agent what the server words, over its name", async () => {
    const screen = await mounted([{ ...WEEKLY, shownName: "Weekly report (Acme)" }, TRIAGE]);
    expect(screen.names()).toEqual(["Weekly report (Acme)", "triage"]);
    expect(screen.inRow("12", "named-agent-ask").getAttribute("aria-label")).toBe(
      "Ask it: Weekly report (Acme)",
    );
  });

  it("tells the page of every row as it was sent, each time it reads", async () => {
    const row = { ...WEEKLY, acme_team: { name: "Finance" } };
    const screen = await mounted([row]);
    expect(heard).toEqual([{ type: NAMED_AGENTS_LIST_EVENT, detail: { agents: [row] } }]);
    await (screen.el as unknown as { refresh(): Promise<void> }).refresh();
    expect(heard).toHaveLength(2);
  });

  it.each([
    [{ state: "on", canMention: true }, true],
    [{ state: "off", canMention: true }, false],
    [{ state: "paused", pausedReason: "Why", canMention: true }, false],
    [{ state: "on", canMention: false }, false],
    [{ state: "on", canMention: undefined }, false],
  ])("offers Ask it only for one that is on and may be asked: %o", async (keys, offered) => {
    const screen = await mounted([{ ...WEEKLY, ...keys }]);
    expect(screen.parts("named-agent-ask")).toHaveLength(offered ? 1 : 0);
    await screen.press("named-agent-row-button");
    expect(screen.parts("named-agent-ask")).toHaveLength(offered ? 1 : 0);
  });

  it.each([
    [true, 1],
    [false, 0],
    [undefined, 0],
  ])("offers New only where the list says so: %o", async (canCreate, count) => {
    server.list = { ...server.list, canCreate };
    const screen = await mounted();
    expect(screen.parts("new-named-agent-button")).toHaveLength(count);
  });

  it("says what an agent is where there is none", async () => {
    const screen = await mounted([]);
    expect(screen.part("named-agent-empty").textContent).toContain("No agents yet");
    expect(screen.part("panel-view-sub").hidden).toBe(true);
  });

  it("leaves the slot of the page's own mark in each row and on the page", async () => {
    const screen = await mounted();
    const slots = (): string[] =>
      [...screen.root.querySelectorAll<HTMLSlotElement>("slot[name^=named-agent-mark]")].map(
        ({ name }) => name,
      );
    expect(slots()).toEqual(["named-agent-mark-12", "named-agent-mark-15"]);
    await screen.press("named-agent-row-button", "12");
    expect(slots()).toEqual(["named-agent-mark-12"]);
  });

  it("says that it could not be read, and reads it again on a press", async () => {
    server.next.set("GET", [[503, { error: "stack trace" }]]);
    const screen = await mounted();
    expect(screen.part("named-agent-unavailable").textContent).toBe("Agents could not be loaded.");
    expect(heard).toEqual([]);
    await screen.press("editor-retry");
    expect(screen.names()).toEqual(["Weekly report", "triage"]);
  });

  it("keeps the list on screen when a later read fails", async () => {
    const screen = await mounted();
    server.next.set("GET", [null]);
    await (screen.el as unknown as { refresh(): Promise<void> }).refresh();
    expect(screen.names()).toEqual(["Weekly report", "triage"]);
  });

  it.each([
    [{ state: "off", pausedReason: "An old reason" }],
    [{ state: "paused", pausedReason: "" }],
  ])(
    "gives a reason only for one that is paused, and only where there is one: %o",
    async (keys) => {
      const screen = await mounted([{ ...WEEKLY, ...keys }]);
      expect(screen.parts("named-agent-reason")).toHaveLength(0);
      await screen.press("named-agent-row-button");
      expect(screen.part("named-agent-reason").hidden).toBe(true);
    },
  );
});

describe("the search box", () => {
  const many = (count: number): object[] =>
    Array.from({ length: count }, (_, i) => ({
      ...WEEKLY,
      id: String(i),
      name: `Agent ${i}`,
      description: i === 3 ? "Chases invoices" : "",
    }));
  const search = (screen: NamedAgentsScreen, text: string): void => {
    const box = screen.part<HTMLInputElement>("named-agent-search");
    box.value = text;
    box.dispatchEvent(new Event("input"));
  };
  const pressEscape = (screen: NamedAgentsScreen): void => {
    screen
      .part("named-agent-search")
      .dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  };

  it("comes with the tenth agent", async () => {
    expect((await mounted(many(9))).parts("named-agent-search")).toHaveLength(0);
    document.body.replaceChildren();
    expect((await mounted(many(10))).parts("named-agent-search")).toHaveLength(1);
  });

  it("finds by name and by what an agent is for, and says when nothing matches", async () => {
    const screen = await mounted(many(12));
    search(screen, " AGENT 11 ");
    expect(screen.names()).toEqual(["Agent 11"]);
    search(screen, "invoice");
    expect(screen.names()).toEqual(["Agent 3"]);
    search(screen, "nothing like it");
    expect(screen.names()).toEqual([]);
    expect(screen.part("named-agent-no-matches").textContent).toBe("No agents match that.");
  });

  it("is cleared by Escape, and keeps its words over a page and a read", async () => {
    const screen = await mounted(many(12));
    search(screen, "agent 1");
    await screen.press("named-agent-row-button", "1");
    await screen.press("back-button");
    await (screen.el as unknown as { refresh(): Promise<void> }).refresh();
    expect(screen.names()).toEqual(["Agent 1", "Agent 10", "Agent 11"]);
    pressEscape(screen);
    expect(screen.names()).toHaveLength(12);
    pressEscape(screen);
    screen.part("named-agent-search").dispatchEvent(new KeyboardEvent("keydown", { key: "a" }));
    expect(screen.names()).toHaveLength(12);
  });

  it("forgets its words when the list grows too short for it", async () => {
    const screen = await mounted(many(12));
    search(screen, "agent 11");
    server.list = { ...server.list, agents: many(2) };
    await (screen.el as unknown as { refresh(): Promise<void> }).refresh();
    expect(screen.names()).toEqual(["Agent 0", "Agent 1"]);
  });
});

describe("an agent's page", () => {
  const sections = (screen: NamedAgentsScreen): string[] =>
    screen.parts("named-agent-section").flatMap((one) => (one.hidden ? [] : [one.textContent]));

  it("is text, without a switch or a form, for one who may only read it", async () => {
    const screen = await openedOn({ ...READ_WEEKLY, canWrite: undefined });
    expect(screen.title()).toBe("Weekly report");
    expect(screen.root.querySelectorAll("input, textarea, [role=switch]")).toHaveLength(0);
    expect(sections(screen)).toEqual([
      "What it is forSums up the week for the team.",
      "How it should workBe brief. Name the three largest changes first.",
      "May use on its ownIn work that nobody asked for, such as its scheduled work.List invoices",
      "Answers for itAna Silva",
    ]);
    expect(screen.part("named-agent-handle-name").textContent).toBe(WEEKLY["handle"]);
  });

  it("says what is missing of an agent that has nothing but a handle", async () => {
    const screen = await openedOn({
      ...TRIAGE,
      id: "15",
      steward: undefined,
      pausedReason: undefined,
    });
    expect(screen.title()).toBe("triage");
    expect(screen.part("named-agent-reason").hidden).toBe(true);
    expect(sections(screen)).toEqual([
      "How it should workNothing written yet.",
      "May use on its ownIn work that nobody asked for, such as its scheduled work.No tools",
      "Answers for itNobody",
    ]);
  });

  it("leaves out the tools the server says nothing of", async () => {
    const screen = await openedOn({ ...READ_WEEKLY, ownTools: undefined });
    expect(sections(screen).join()).not.toContain("May use on its own");
  });

  it("gives the limits as text to one who may write and not set them", async () => {
    const screen = await openedOn({ ...WEEKLY, canSetLimits: false });
    expect(screen.input("name").value).toBe("Weekly report");
    expect(screen.parts("named-agent-limits-save")).toHaveLength(0);
    expect(screen.part("named-agent-amount-list").textContent).toBe(
      "Most in one run0.50 US dollarsMost in one dayNo limit",
    );
  });

  it("gives no form for limits whose tools it was not told", async () => {
    const screen = await openedOn({ ...WEEKLY, ownTools: undefined });
    expect(screen.parts("named-agent-limits-save")).toHaveLength(0);
    expect(screen.part("named-agent-amount-list").textContent).toContain("0.50 US dollars");
  });

  it("writes every text of the server's as text", async () => {
    const markup = '<img src="x" onerror="alert(1)"><b>bold</b>';
    const screen = await openedOn({
      ...READ_WEEKLY,
      name: markup,
      description: markup,
      instructions: markup,
      steward: markup,
      handle: markup,
      ownTools: [markup],
      state: "paused",
      pausedReason: markup,
    });
    expect(screen.title()).toBe(markup);
    expect(screen.root.querySelectorAll("img, b")).toHaveLength(0);
    await screen.press("back-button");
    expect(screen.names()[0]).toBe(markup);
    expect(screen.root.querySelectorAll("img, b")).toHaveLength(0);
  });
});

describe("the scheduled work", () => {
  const work = (screen: NamedAgentsScreen): string | null =>
    screen.part("named-agent-work").textContent;

  it("is not there without routines to read", async () => {
    const screen = await openedOn(WEEKLY);
    expect(screen.part("named-agent-work-section").hidden).toBe(true);
  });

  it("lists the routines that run as the agent, and no other", async () => {
    const handle = String(WEEKLY["handle"]);
    server.work = {
      routines: [
        routineOf(handle),
        routineOf(handle, { id: "off", enabled: false }),
        routineOf("someone-else"),
        routineOf(""),
      ],
      grantable: [],
    };
    const screen = await openedOn(WEEKLY, { "data-routines-url": WORK_URL });
    const names = screen.parts("named-agent-routine-name").map((name) => name.textContent);
    expect(names).toEqual([`Work of ${handle}`, `Work of ${handle}`]);
    expect(screen.parts("named-agent-routine-paused")).toHaveLength(1);
    expect(screen.parts("named-agent-routine-schedule")[0]?.textContent).not.toBe("");
  });

  it("says that there is none, and that it could not be read", async () => {
    const screen = await openedOn(WEEKLY, { "data-routines-url": WORK_URL });
    expect(work(screen)).toBe("None that you can see.");
    server.work = null;
    await screen.press("back-button");
    await screen.press("named-agent-row-button", "12");
    expect(work(screen)).toBe("Its scheduled work could not be loaded.");
  });
});

describe("the switch", () => {
  it("turns the agent off, draws the answer and tells the page", async () => {
    const screen = await openedOn(WEEKLY);
    await screen.press("named-agent-switch");
    expect(server.written()).toEqual([{ method: "PATCH", url: ITEM, body: { enabled: false } }]);
    expect(screen.part("named-agent-state").textContent).toBe("Off");
    expect(screen.part("named-agent-switch").getAttribute("aria-checked")).toBe("false");
    expect(screen.parts("named-agent-ask")).toHaveLength(0);
    expect(screen.said()).toBe("Weekly report is off");
    expect(changes()).toEqual([{ id: "12", change: "disabled", agent: OFF }]);
    await screen.press("named-agent-switch");
    expect(screen.said()).toBe("Weekly report is on");
    expect(changes()[1]).toMatchObject({ change: "enabled" });
  });

  it("is busy and sends nothing twice during its write, and the saves wait", async () => {
    server.held.set("PATCH", []);
    const screen = await openedOn(WEEKLY);
    await screen.press("named-agent-switch");
    await screen.press("named-agent-switch");
    await screen.press("named-agent-save");
    await screen.press("named-agent-limits-save");
    expect(server.written()).toHaveLength(1);
    expect(screen.part("named-agent-switch").getAttribute("aria-busy")).toBe("true");
    expect(screen.part("named-agent-save").getAttribute("aria-disabled")).toBe("true");
    await server.release("PATCH");
    expect(screen.part("named-agent-switch").getAttribute("aria-busy")).toBe("false");
    expect(screen.part("named-agent-save").getAttribute("aria-disabled")).toBe("false");
  });

  it("keeps what is typed and not saved", async () => {
    const screen = await openedOn(WEEKLY);
    await screen.type("name", "Typed");
    await screen.type("runUsd", "3");
    await screen.press("named-agent-switch");
    expect(screen.input("name").value).toBe("Typed");
    expect(screen.input("runUsd").value).toBe("3");
  });

  it.each([
    [[403, recorded.answers.writeRefused.body], "You may not change this agent."],
    [[403, "<html>"], "The server refused this. Reload the page, sign in and try again."],
    [[401, { error: "raw" }], "The server refused this. Reload the page, sign in and try again."],
    [[500, { error: "stack trace" }], "That was not saved. Try again."],
    [null, "That was not saved. Try again."],
  ] as readonly (readonly [[number, unknown] | null, string])[])(
    "says why it was refused under it, %o",
    async (answer, words) => {
      const screen = await openedOn(WEEKLY);
      server.next.set("PATCH", [answer]);
      await screen.press("named-agent-switch");
      expect(screen.errors()).toEqual([words]);
      expect(screen.part("named-agent-state").textContent).toBe("On");
      expect(screen.focused()).toBe("named-agent-switch");
      expect(changes()).toEqual([]);
    },
  );

  it("reads the list again on the way back from a refusal that says something changed", async () => {
    const screen = await openedOn(WEEKLY);
    server.next.set("PATCH", [
      [500, {}],
      [404, recorded.answers.notFound.body],
    ]);
    await screen.press("named-agent-switch");
    await screen.press("back-button");
    expect(server.reads()).toBe(1);
    await screen.press("named-agent-row-button", "12");
    await screen.press("named-agent-switch");
    await screen.press("back-button");
    expect(server.reads()).toBe(2);
  });
});

describe("an agent nobody answers for", () => {
  const asked = async (...then: [number, unknown][]): Promise<NamedAgentsScreen> => {
    server.next.set("PATCH", [[STEWARD.status, STEWARD.body], ...then]);
    const screen = await openedOn(OFF);
    await screen.press("named-agent-switch");
    return screen;
  };

  it("asks whether the person will, under the server's words, and sends that they do", async () => {
    const screen = await asked();
    expect(server.written()).toEqual([{ method: "PATCH", url: ITEM, body: { enabled: true } }]);
    expect(screen.part("named-agent-question-why").textContent).toBe(STEWARD.body.error);
    expect(screen.part("named-agent-question-prompt").textContent).toBe(
      "Weekly report works only while somebody answers for it. Will you?",
    );
    expect(screen.focused()).toBe("named-agent-question");

    await screen.press("named-agent-answer-agree");
    expect(server.written()[1]?.body).toEqual({ enabled: true, answerForIt: true });
    expect(screen.parts("named-agent-question")).toHaveLength(0);
    expect(screen.part("named-agent-state").textContent).toBe("On");
  });

  it("asks once: the same answer again is only shown", async () => {
    const screen = await asked([STEWARD.status, STEWARD.body]);
    await screen.press("named-agent-answer-agree");
    expect(screen.parts("named-agent-question")).toHaveLength(0);
    expect(screen.errors()).toEqual([STEWARD.body.error]);
    expect(server.written()).toHaveLength(2);
  });

  it("asks of no other conflict", async () => {
    server.next.set("PATCH", [[409, { error: "Busy.", code: "other" }]]);
    const screen = await openedOn(OFF);
    await screen.press("named-agent-switch");
    expect(screen.parts("named-agent-question")).toHaveLength(0);
    expect(screen.errors()).toEqual(["Busy."]);
  });

  it("is left by Cancel and by Escape, which stays on the page", async () => {
    const screen = await asked([STEWARD.status, STEWARD.body]);
    await screen.press("named-agent-answer-cancel");
    expect(screen.parts("named-agent-question")).toHaveLength(0);
    expect(screen.focused()).toBe("named-agent-switch");
    await screen.press("named-agent-switch");
    const key = (name: string): void => {
      screen
        .part("named-agent-question")
        .dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true }));
    };
    key("a");
    expect(screen.parts("named-agent-question")).toHaveLength(1);
    key("Escape");
    expect(screen.parts("named-agent-question")).toHaveLength(0);
    expect(screen.title()).toBe("Weekly report");
    expect(server.written()).toHaveLength(2);
  });

  it("is not left while the answer is being sent", async () => {
    const screen = await asked();
    server.held.set("PATCH", []);
    await screen.press("named-agent-answer-agree");
    screen
      .part("named-agent-question")
      .dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(screen.parts("named-agent-question")).toHaveLength(1);
    expect(screen.part("named-agent-answer-agree").getAttribute("aria-busy")).toBe("true");
    await server.release("PATCH");
  });

  it("reads the list again on the way back, for what its new steward may do", async () => {
    const screen = await asked();
    await screen.press("named-agent-answer-agree");
    await screen.press("back-button");
    expect(server.reads()).toBe(2);
  });
});

describe("the texts", () => {
  it("are saved by the button and by Enter, and shown as the server keeps them", async () => {
    const screen = await openedOn(WEEKLY);
    await screen.type("name", " Monthly ");
    server.next.set("PUT", [[200, { ...WEEKLY, name: "Monthly" }]]);
    await screen.press("named-agent-save");
    expect(server.written()[0]).toEqual({
      method: "PUT",
      url: ITEM,
      body: {
        name: " Monthly ",
        description: WEEKLY["description"],
        instructions: WEEKLY["instructions"],
      },
    });
    expect(screen.input("name").value).toBe("Monthly");
    expect(screen.title()).toBe("Monthly");
    expect(screen.said()).toBe("Saved Monthly");
    expect(changes()).toMatchObject([{ id: "12", change: "edited", agent: { name: "Monthly" } }]);

    const enter = new Event("submit", { cancelable: true });
    screen.part("named-agent-form").dispatchEvent(enter);
    await settle();
    expect(enter.defaultPrevented).toBe(true);
    expect(server.written()).toHaveLength(2);
    await screen.press("back-button");
    expect(server.reads()).toBe(1);
    expect(screen.names()[0]).toBe("Monthly");
  });

  it.each([
    ["name", 120],
    ["description", 300],
    ["instructions", 20_000],
  ])("holds back a %s over %i characters, counted as the server counts", async (key, most) => {
    const screen = await openedOn(WEEKLY);
    // Two code units each, and one character.
    await screen.type(key, "\u{1F600}".repeat(most));
    await screen.press("named-agent-save");
    expect(server.written()).toHaveLength(1);
    await screen.type(key, "\u{1F600}".repeat(most + 1));
    await screen.press("named-agent-save");
    expect(server.written()).toHaveLength(1);
    expect(screen.errors()).toEqual([`At most ${most} characters. This has ${most + 1}.`]);
    expect(screen.input(key).getAttribute("aria-invalid")).toBe("true");
  });

  it("say a refusal under the field it names, and clear it at the next save", async () => {
    const refused = recorded.answers.nameTooLong;
    const screen = await openedOn(WEEKLY);
    server.next.set("PUT", [[refused.status, refused.body]]);
    await screen.press("named-agent-save");
    expect(screen.errors()).toEqual([refused.body.error]);
    expect(screen.input("name").getAttribute("aria-invalid")).toBe("true");
    expect(screen.focused()).toContain("named-agent-name-input");
    await screen.press("named-agent-save");
    expect(screen.errors()).toEqual([]);
    expect(screen.input("name").hasAttribute("aria-invalid")).toBe(false);
  });

  it("say a refusal that names no field here above the fields, in the page's own words for its code", async () => {
    const screen = await openedOn(WEEKLY);
    (screen.el as unknown as { strings: object }).strings = {
      "namedAgentRefused:too_busy": "Wait {minutes} minutes.",
    };
    await settle();
    await screen.press("named-agent-row-button", "12");
    server.next.set("PUT", [
      [400, { error: "Busy.", field: "elsewhere", code: "too_busy", params: { minutes: 5 } }],
    ]);
    await screen.press("named-agent-save");
    expect(screen.errors()).toEqual(["Wait 5 minutes."]);
  });
});

describe("the limits", () => {
  it("have parts in lower case, as every part of the page is, whatever the server's keys are", async () => {
    const screen = await openedOn(WEEKLY);
    const parts = [...screen.root.querySelectorAll("[part]")].map((el) => el.getAttribute("part"));
    expect(parts).toContain("named-agent-input named-agent-run-usd-input");
    expect(parts.filter((part) => !/^[a-z0-9 -]+$/.test(part as string))).toEqual([]);
  });

  it("are sent whole, a tool that is no longer on offer included", async () => {
    const screen = await openedOn({ ...WEEKLY, ownTools: ["list_invoices", "gone_tool"] });
    expect(screen.input("runUsd").value).toBe("0.50");
    expect(screen.input("dayUsd").value).toBe("");
    expect(screen.parts("named-agent-tool").map((tool) => tool.textContent)).toEqual([
      "List invoices",
      "Send reminderAsks a person each time",
      "Gone toolNo longer offered",
    ]);
    (screen.root.querySelector('[name="send_reminder"]') as HTMLInputElement).click();
    await screen.type("runUsd", " 0.75 ");
    // One button saves the amounts and the tools, and says so.
    expect(screen.part("named-agent-limits-save").textContent).toBe("Save limits and tools");
    const sent: Event[] = [];
    screen.part("named-agent-limits-form").addEventListener("submit", (event) => sent.push(event));
    await screen.press("named-agent-limits-save");
    // The button submits the form, as Enter in an amount does, and the page does not load anew.
    expect(sent.map((event) => event.defaultPrevented)).toEqual([true]);
    expect(server.written()).toEqual([
      {
        method: "PATCH",
        url: ITEM,
        body: {
          limits: {
            runUsd: "0.75",
            dayUsd: null,
            ownTools: ["list_invoices", "send_reminder", "gone_tool"],
          },
        },
      },
    ]);
    expect(screen.said()).toBe("Saved the limits and tools of Weekly report");
    expect(changes()).toMatchObject([{ change: "limited" }]);
  });

  it("are lifted by emptying them", async () => {
    const screen = await openedOn({ ...WEEKLY, limits: { runUsd: "1.00", dayUsd: "5.00" } });
    await screen.type("runUsd", "");
    await screen.type("dayUsd", " ");
    await screen.press("named-agent-limits-save");
    expect(server.written()[0]?.body).toMatchObject({ limits: { runUsd: null, dayUsd: null } });
  });

  it("say a refusal under the amount, or the tools, at fault", async () => {
    const screen = await openedOn(WEEKLY);
    server.next.set("PATCH", [
      [400, { error: "Not an amount.", field: "dayUsd" }],
      [400, { error: "No such tool.", field: "ownTools" }],
    ]);
    await screen.press("named-agent-limits-save");
    expect(screen.errors()).toEqual(["Not an amount."]);
    expect(screen.focused()).toContain("named-agent-day-usd-input");
    await screen.press("named-agent-limits-save");
    expect(screen.errors()).toEqual(["No such tool."]);
    expect(screen.focused()).toBe("named-agent-tool-input");
  });

  it("say that there is no tool to give", async () => {
    server.list = { ...server.list, grantable: [] };
    const screen = await openedOn({ ...WEEKLY, ownTools: [] });
    expect(screen.part("named-agent-limits-form").textContent).toContain("No tools");
  });

  it("show an amount as people write it, without losing a digit", async () => {
    const limits = { runUsd: "12345678.1234", dayUsd: "5.0000" };
    const screen = await openedOn({ ...WEEKLY, limits });
    expect(screen.input("runUsd").value).toBe("12345678.1234");
    expect(screen.input("dayUsd").value).toBe("5");
  });
});

describe("Ask it on a page with changes that are not saved", () => {
  const LINE = "Save your changes before you ask it.";

  /** Whether Ask it is held, and what its line says while it is. */
  function held(screen: NamedAgentsScreen): string | null {
    const ask = screen.part<HTMLButtonElement>("named-agent-ask");
    const line = screen.part("named-agent-ask-unsaved");
    expect(ask.disabled).toBe(!line.hidden);
    expect(ask.getAttribute("aria-describedby")).toBe(line.hidden ? null : line.id);
    return line.hidden ? null : line.textContent;
  }

  it.each(["name", "description", "instructions"])("is held while %s differs", async (key) => {
    const screen = await openedOn(WEEKLY);
    const kept = screen.input(key).value;
    expect(held(screen)).toBeNull();
    await screen.type(key, `${kept}!`);
    expect(held(screen)).toBe(LINE);
    await screen.press("named-agent-ask");
    expect(heard.filter(({ type }) => type === NAMED_AGENT_ASK_EVENT)).toEqual([]);
    await screen.type(key, kept);
    expect(held(screen)).toBeNull();
  });

  it("is held while an amount or a tool differs", async () => {
    const screen = await openedOn(WEEKLY);
    await screen.type("runUsd", "0.75");
    expect(held(screen)).toBe(LINE);
    await screen.type("runUsd", " 0.50 ");
    expect(held(screen)).toBeNull();
    await screen.type("dayUsd", "3");
    expect(held(screen)).toBe(LINE);
    await screen.type("dayUsd", "");
    const box = screen.root.querySelector('[name="send_reminder"]') as HTMLInputElement;
    box.click();
    expect(held(screen)).toBe(LINE);
    box.click();
    expect(held(screen)).toBeNull();
  });

  it("comes back once each form is saved, and not before", async () => {
    const screen = await openedOn(WEEKLY);
    await screen.type("name", "Renamed");
    await screen.type("runUsd", "0.75");
    await screen.press("named-agent-save");
    expect(held(screen)).toBe(LINE);
    await screen.press("named-agent-limits-save");
    expect(held(screen)).toBeNull();
  });

  it("is held when a switch brings it back over a changed text", async () => {
    const screen = await openedOn(OFF);
    await screen.type("name", "Renamed");
    await screen.press("named-agent-switch");
    expect(held(screen)).toBe(LINE);
  });

  it("is held for a person who may set the limits and not write the texts", async () => {
    const screen = await openedOn({ ...WEEKLY, canWrite: false });
    await screen.type("runUsd", "0.75");
    expect(held(screen)).toBe(LINE);
    await screen.press("named-agent-limits-save");
    expect(held(screen)).toBeNull();
  });

  it("says nothing of it to a reader", async () => {
    const screen = await openedOn(READ_WEEKLY);
    expect(held(screen)).toBeNull();
  });

  it("says why in the page's own words", async () => {
    const screen = await openedOn(WEEKLY);
    (screen.el as AgUiNamedAgents).strings = { namedAgentAskUnsaved: "Erst speichern." };
    await settle();
    await screen.press("named-agent-row-button", "12");
    await screen.type("name", "Renamed");
    expect(held(screen)).toBe("Erst speichern.");
  });
});

describe("the question of who answers, while a form is saved", () => {
  it.each([
    ["the texts", "name", "Renamed", "named-agent-save", "Renamed"],
    ["the limits", "runUsd", "0.75", "named-agent-limits-save", "Weekly report"],
  ])("stays open over %s", async (_, key, typed, control, name) => {
    const screen = await openedOn(OFF);
    server.next.set("PATCH", [[STEWARD.status, STEWARD.body]]);
    await screen.press("named-agent-switch");
    await screen.type(key, typed);
    await screen.press(control);
    expect(screen.part("named-agent-question-why").textContent).toBe(STEWARD.body.error);
    expect(screen.part("named-agent-question-prompt").textContent).toContain(`${name} works only`);
    await screen.press("named-agent-answer-agree");
    expect(screen.parts("named-agent-question")).toHaveLength(0);
    expect(screen.part("named-agent-state").textContent).toBe("On");
  });

  it("is not brought back by a save once Cancel left it", async () => {
    const screen = await openedOn(OFF);
    server.next.set("PATCH", [[STEWARD.status, STEWARD.body]]);
    await screen.press("named-agent-switch");
    await screen.press("named-agent-answer-cancel");
    await screen.type("name", "Renamed");
    await screen.press("named-agent-save");
    expect(server.written()).toHaveLength(2);
    expect(screen.parts("named-agent-question")).toHaveLength(0);
  });
});

describe("the question of who answers, once the switch is taken", () => {
  it("is gone", async () => {
    const screen = await openedOn(OFF);
    server.next.set("PATCH", [[STEWARD.status, STEWARD.body]]);
    await screen.press("named-agent-switch");
    await screen.press("named-agent-switch");
    expect(screen.parts("named-agent-question")).toHaveLength(0);
  });
});

describe("what the server takes away", () => {
  it("has the list read again after a 403, on the way back to it", async () => {
    const screen = await openedOn(WEEKLY);
    server.next.set("PATCH", [[403, { error: "Not you." }]]);
    await screen.press("named-agent-switch");
    await screen.press("back-button");
    expect(server.reads()).toBe(2);
  });

  it("lists the tools once for a person who may set the limits", async () => {
    const screen = await openedOn(WEEKLY);
    expect(screen.part("named-agent-tools-section").hidden).toBe(true);
  });
});

describe("a new agent", () => {
  it("is listed whatever was searched for before it", async () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ ...WEEKLY, id: `a${i}`, name: `T${i}` }));
    const screen = await mounted(many);
    const box = screen.part<HTMLInputElement>("named-agent-search");
    box.value = "T3";
    box.dispatchEvent(new Event("input"));
    await screen.press("new-named-agent-button");
    await screen.type("name", "Zed");
    await screen.press("named-agent-create");
    expect(screen.names()).toContain("Zed");
  });

  const writing = async (): Promise<NamedAgentsScreen> => {
    const screen = await mounted();
    await screen.press("new-named-agent-button");
    return screen;
  };

  it("is created from the form, listed once, and the list is read again once", async () => {
    const screen = await writing();
    expect(screen.title()).toBe("New agent");
    expect(screen.part("named-agent-notice").textContent).toContain("It works when somebody asks");
    await screen.type("name", "Mine");
    screen.part("named-agent-form").dispatchEvent(new Event("submit", { cancelable: true }));
    await settle();
    expect(server.written()).toEqual([
      {
        method: "POST",
        url: NAMED_AGENTS_URL,
        body: { name: "Mine", description: "", instructions: "" },
      },
    ]);
    expect(screen.title()).toBe("Agents");
    expect(screen.names()).toEqual(["Weekly report", "triage", "Mine"]);
    expect(screen.said()).toBe("Created Mine");
    expect(server.reads()).toBe(2);
    expect(changes()).toMatchObject([{ id: "16", change: "created", agent: { name: "Mine" } }]);
  });

  it("is listed once when a read before the answer held it already", async () => {
    const screen = await writing();
    server.held.set("POST", []);
    await screen.press("named-agent-create");
    server.held.set("GET", []);
    await server.release("POST");
    expect(screen.names()).toHaveLength(3);
    await server.release("GET");
    expect(screen.names()).toHaveLength(3);
  });

  it("is not sent with a text too long, and is left by Cancel", async () => {
    const screen = await writing();
    await screen.type("name", "x".repeat(121));
    await screen.press("named-agent-create");
    expect(server.written()).toEqual([]);
    await screen.press("named-agent-cancel");
    expect(screen.title()).toBe("Agents");
  });

  it("stays in its form when it is refused", async () => {
    const screen = await writing();
    server.next.set("POST", [[STEWARD.status, STEWARD.body]]);
    await screen.type("name", "Mine");
    await screen.press("named-agent-create");
    expect(screen.errors()).toEqual([STEWARD.body.error]);
    expect(screen.input("name").value).toBe("Mine");
    expect(screen.part("named-agent-create").getAttribute("aria-busy")).toBe("false");
  });

  it("takes no edit while it is sent", async () => {
    const screen = await writing();
    server.held.set("POST", []);
    await screen.press("named-agent-create");
    await screen.press("named-agent-create");
    expect(server.written()).toHaveLength(1);
    expect(screen.part("named-agent-fields").inert).toBe(true);
    await server.release("POST");
  });
});

describe("Ask it, without a chat", () => {
  it("is the event alone, from a row and from the page", async () => {
    const screen = await mounted();
    heard.length = 0;
    await screen.press("named-agent-ask", "12");
    await screen.press("named-agent-row-button", "12");
    await screen.press("named-agent-ask");
    const event = { type: NAMED_AGENT_ASK_EVENT, detail: { agent: WEEKLY } };
    expect(heard).toEqual([event, event]);
    expect(screen.title()).toBe("Weekly report");
  });
});
