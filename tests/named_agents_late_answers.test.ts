import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NAMED_AGENTS_CHANGE_EVENT } from "../src/constants.js";
import type { AgUiNamedAgents } from "../src/named_agents/ag_ui_named_agents.js";
import {
  mountNamedAgents,
  NAMED_AGENTS_URL,
  type NamedAgentsScreen,
  NamedAgentsServer,
  settle,
  TRIAGE,
  WEEKLY,
} from "./helpers/named_agents_server.js";

/** An answer that comes after the view has moved on: to another agent, another URL, or nothing. */

const OTHER_URL = "/other/named-agents/";
const OTHER = { ...WEEKLY, id: "15", name: "Other", ownTools: [] };

let server: NamedAgentsServer;
let changes: string[];
const listen = (event: Event): number => changes.push((event as CustomEvent).detail.change);

beforeEach(() => {
  server = new NamedAgentsServer();
  server.install();
  changes = [];
  document.addEventListener(NAMED_AGENTS_CHANGE_EVENT, listen);
});

afterEach(() => {
  document.removeEventListener(NAMED_AGENTS_CHANGE_EVENT, listen);
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

async function openedOn(row: object = WEEKLY): Promise<NamedAgentsScreen> {
  server.list = { ...server.list, agents: [row, OTHER] };
  const screen = await mountNamedAgents();
  await screen.press("named-agent-row-button", "12");
  return screen;
}

async function toOther(screen: NamedAgentsScreen): Promise<void> {
  await screen.press("back-button");
  await screen.press("named-agent-row-button", "15");
}

describe("a late answer to a write", () => {
  const writes = [
    ["PATCH", "named-agent-switch"],
    ["PUT", "named-agent-save"],
    ["PATCH", "named-agent-limits-save"],
  ] as const;

  it.each(writes)("of %s by %s is not drawn over another agent's page", async (method, control) => {
    const screen = await openedOn();
    server.held.set(method, []);
    await screen.press(control);
    await toOther(screen);
    await screen.type("name", "Typed");
    await server.release(method);
    expect(screen.title()).toBe("Other");
    expect(screen.input("name").value).toBe("Typed");
    expect(screen.part("named-agent-state").textContent).toBe("On");
    expect(screen.errors()).toEqual([]);
    expect(changes).toHaveLength(1);
  });

  it.each(writes)("of %s by %s that is refused marks nothing there", async (method, control) => {
    const screen = await openedOn();
    server.held.set(method, []);
    server.next.set(method, [[400, { error: "No.", field: "name" }]]);
    await screen.press(control);
    await toOther(screen);
    await server.release(method);
    expect(screen.title()).toBe("Other");
    expect(screen.errors()).toEqual([]);
    expect(screen.said()).toContain("No.");
    expect(screen.said()).toContain("Weekly report");
  });

  it("does not ask there who will answer for the agent", async () => {
    const screen = await openedOn({ ...WEEKLY, state: "off" });
    server.held.set("PATCH", []);
    server.next.set("PATCH", [[409, { error: "Nobody.", code: "needs_steward" }]]);
    await screen.press("named-agent-switch");
    await toOther(screen);
    await server.release("PATCH");
    expect(screen.parts("named-agent-question")).toHaveLength(0);
  });

  it("is drawn on the same agent's page opened again, where nothing can be sent twice", async () => {
    const screen = await openedOn();
    server.held.set("PATCH", []);
    await screen.press("named-agent-switch");
    await screen.press("back-button");
    await screen.press("named-agent-row-button", "12");
    await screen.press("named-agent-switch");
    expect(server.written()).toHaveLength(1);
    await server.release("PATCH");
    expect(screen.part("named-agent-state").textContent).toBe("Off");
  });

  it("is drawn in the list, where the person went back to it", async () => {
    const screen = await openedOn();
    server.held.set("PATCH", []);
    await screen.press("named-agent-switch");
    await screen.press("back-button");
    expect(screen.inRow("12", "named-agent-state").textContent).toBe("On");
    await server.release("PATCH");
    expect(screen.inRow("12", "named-agent-state").textContent).toBe("Off");
    expect(screen.names()).toEqual(["Weekly report", "Other"]);
  });

  it("is not undone by a list that was out when it was sent", async () => {
    server.list = { ...server.list, agents: [WEEKLY, OTHER] };
    const screen = await mountNamedAgents();
    server.held.set("GET", []);
    void (screen.el as AgUiNamedAgents).refresh();
    await settle();
    await screen.press("named-agent-row-button", "12");
    await screen.press("named-agent-switch");
    await screen.press("back-button");
    await server.release("GET");
    await server.release("GET");
    expect(screen.inRow("12", "named-agent-state").textContent).toBe("Off");
  });

  it("does not come back into the list of another URL read since", async () => {
    const screen = await openedOn();
    server.held.set("PATCH", []);
    await screen.press("named-agent-switch");
    server.list = { ...server.list, agents: [{ ...WEEKLY, name: "Elsewhere" }, OTHER] };
    screen.el.setAttribute("data-named-agents-url", OTHER_URL);
    await settle();
    await server.release("PATCH");
    await screen.press("named-agent-row-button", "15");
    await screen.press("back-button");
    expect(screen.inRow("12", "named-agent-state").textContent).toBe("On");
    expect(screen.names()).toEqual(["Elsewhere", "Other"]);
  });

  it("has the list of a view attached again read once more", async () => {
    const screen = await openedOn();
    server.held.set("PATCH", []);
    await screen.press("named-agent-switch");
    const kept = server.list;
    // The list is read before the server has kept the write.
    server.list = { ...server.list, agents: [WEEKLY, OTHER] };
    screen.el.remove();
    document.body.append(screen.el);
    await settle();
    expect(screen.inRow("12", "named-agent-state").textContent).toBe("On");
    server.list = kept;
    await server.release("PATCH");
    expect(screen.said()).toBe("Weekly report is off");
    expect(screen.inRow("12", "named-agent-state").textContent).toBe("Off");
  });

  it("draws no empty list while the one of another URL is still out", async () => {
    const screen = await openedOn();
    server.held.set("PATCH", []);
    await screen.press("named-agent-switch");
    server.held.set("GET", []);
    screen.el.setAttribute("data-named-agents-url", OTHER_URL);
    await settle();
    await server.release("PATCH");
    expect(screen.parts("named-agent-empty")).toHaveLength(0);
  });

  it("is dropped where the element reads another URL by then", async () => {
    const screen = await openedOn();
    server.held.set("PATCH", []);
    await screen.press("named-agent-switch");
    server.list = { ...server.list, agents: [{ ...WEEKLY, name: "Elsewhere" }] };
    screen.el.setAttribute("data-named-agents-url", OTHER_URL);
    await settle();
    await screen.press("named-agent-row-button", "12");
    await server.release("PATCH");
    expect(screen.title()).toBe("Elsewhere");
    expect(screen.part("named-agent-state").textContent).toBe("On");
    expect(screen.part("named-agent-switch").getAttribute("aria-busy")).not.toBe("true");
  });
});

describe("a late answer to a new agent", () => {
  it("does not take the person from the page they are on", async () => {
    server.list = { ...server.list, agents: [WEEKLY, TRIAGE] };
    const screen = await mountNamedAgents();
    await screen.press("new-named-agent-button");
    server.held.set("POST", []);
    await screen.press("named-agent-create");
    await screen.press("back-button");
    await screen.press("named-agent-row-button", "12");
    await server.release("POST");
    expect(screen.title()).toBe("Weekly report");
    expect(screen.said()).toContain("Created");
    await screen.press("back-button");
    expect(screen.names()).toHaveLength(3);
  });

  it("lists the agent once where a read that was out held it already", async () => {
    server.list = { ...server.list, agents: [WEEKLY] };
    const screen = await mountNamedAgents();
    const made = { ...WEEKLY, id: "16", name: "New" };
    // Asked for before the agent was created, answered after.
    server.next.set("GET", [[200, { ...server.list, agents: [WEEKLY, made] }]]);
    server.held.set("GET", []);
    void (screen.el as AgUiNamedAgents).refresh();
    await settle();
    await screen.press("new-named-agent-button");
    server.held.set("POST", []);
    server.next.set("POST", [[201, made]]);
    await screen.press("named-agent-create");
    await server.release("GET");
    await server.release("POST");
    expect(screen.names()).toEqual(["Weekly report", "New"]);
  });

  it("lists the agent once, and keeps the search, where the list is open by then", async () => {
    const many = Array.from({ length: 10 }, (_, i) => ({ ...WEEKLY, id: `a${i}`, name: `A ${i}` }));
    server.list = { ...server.list, agents: many };
    const screen = await mountNamedAgents();
    await screen.press("new-named-agent-button");
    await screen.type("name", "A new one");
    server.held.set("POST", []);
    await screen.press("named-agent-create");
    await screen.press("back-button");
    const box = screen.part<HTMLInputElement>("named-agent-search");
    box.value = "new one";
    box.dispatchEvent(new Event("input"));
    await server.release("POST");
    expect(screen.part<HTMLInputElement>("named-agent-search").value).toBe("new one");
    expect(screen.names()).toEqual(["A new one"]);
  });

  it("says a refusal where the person is", async () => {
    server.list = { ...server.list, agents: [WEEKLY] };
    const screen = await mountNamedAgents();
    await screen.press("new-named-agent-button");
    server.held.set("POST", []);
    server.next.set("POST", [[403, { error: "Not you." }]]);
    await screen.press("named-agent-create");
    await screen.press("back-button");
    await server.release("POST");
    expect(screen.title()).toBe("Agents");
    expect(screen.errors()).toEqual([]);
  });
});

describe("a late list", () => {
  it("is not drawn over the list of another URL", async () => {
    server.held.set("GET", []);
    const screen = await mountNamedAgents();
    server.list = { ...server.list, agents: [OTHER] };
    screen.el.setAttribute("data-named-agents-url", OTHER_URL);
    await settle();
    const [first, second] = server.held.get("GET") ?? [];
    second?.();
    await settle();
    first?.();
    await settle();
    expect(server.reads(NAMED_AGENTS_URL)).toBe(1);
    expect(server.reads(OTHER_URL)).toBe(1);
    expect(screen.names()).toEqual(["Other"]);
  });

  it("is not drawn over the page opened from the list before it", async () => {
    server.list = { ...server.list, agents: [WEEKLY, OTHER] };
    const screen = await mountNamedAgents();
    server.held.set("GET", []);
    void (screen.el as AgUiNamedAgents).refresh();
    // The element reads a microtask later: the read has to be out before the page opens.
    await settle();
    expect(server.reads()).toBe(2);
    await screen.press("named-agent-row-button", "12");
    await screen.type("name", "Typed");
    await server.release("GET");
    expect(screen.title()).toBe("Weekly report");
    expect(screen.input("name").value).toBe("Typed");
  });

  it("that failed is read again on the way back to the list", async () => {
    server.list = { ...server.list, agents: [WEEKLY, OTHER] };
    const screen = await mountNamedAgents();
    server.held.set("GET", []);
    server.next.set("GET", [[500, {}]]);
    void (screen.el as AgUiNamedAgents).refresh();
    await settle();
    await screen.press("named-agent-row-button", "12");
    await server.release("GET");
    await screen.press("back-button");
    expect(server.reads()).toBe(3);
  });
});
