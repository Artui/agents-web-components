import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PanelView } from "../../src/ui/shell/panel_view.js";
import { forceColours, PALETTES, system } from "../helpers/forced_colours.js";
import {
  mountNamedAgents,
  type NamedAgentsScreen,
  NamedAgentsServer,
  READ_WEEKLY,
  TRIAGE,
  WEEKLY,
} from "../helpers/named_agents_server.js";

/** What only a browser can say of `<ag-ui-named-agents>`: what is drawn, and where the focus goes. */

let server: NamedAgentsServer;

beforeEach(() => {
  server = new NamedAgentsServer();
  server.install();
});

afterEach(() => {
  document.documentElement.removeAttribute("dir");
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

async function mounted(...agents: object[]): Promise<NamedAgentsScreen> {
  server.list = { ...server.list, agents };
  return mountNamedAgents();
}

describe("the switch", () => {
  afterEach(() => forceColours());

  const knob = (screen: NamedAgentsScreen): string =>
    getComputedStyle(screen.part("named-agent-switch"), "::before").backgroundColor;

  it.each(PALETTES)("keeps its knob under forced colours, on %s", async (palette) => {
    await forceColours(palette);
    const screen = await mounted(WEEKLY);
    await screen.press("named-agent-row-button");
    await vi.waitFor(() => expect(knob(screen)).toBe(system("HighlightText")));
    await screen.press("named-agent-switch");
    await vi.waitFor(() => expect(knob(screen)).toBe(system("ButtonText")));
  });

  it("has its knob at the end when on, in either direction", async () => {
    const screen = await mounted(WEEKLY);
    await screen.press("named-agent-row-button");
    const left = (): number =>
      Number.parseFloat(getComputedStyle(screen.part("named-agent-switch"), "::before").left);
    await vi.waitFor(() => expect(left()).toBeGreaterThan(10));
    document.documentElement.dir = "rtl";
    await vi.waitFor(() => expect(left()).toBeLessThan(10));
  });
});

describe("Ask it on the page", () => {
  it("is the same button, at the end, for an editor and a reader", async () => {
    const boxes: { width: number; height: number; end: number }[] = [];
    for (const row of [WEEKLY, READ_WEEKLY]) {
      const screen = await mounted(row, TRIAGE);
      await screen.press("named-agent-row-button", "12");
      const ask = screen.part("named-agent-ask");
      const { width, height, right } = ask.getBoundingClientRect();
      const around = (ask.parentElement as HTMLElement).getBoundingClientRect();
      boxes.push({ width, height, end: around.right - right });
      expect(width).toBeLessThan(around.width / 2);
      document.body.replaceChildren();
    }
    expect(boxes[0]).toEqual(boxes[1]);
  });
});

describe("a panel view that is drawn again", () => {
  it("keeps the focus on a control that is moved within it", () => {
    const view = new PanelView(
      () => "Back",
      () => undefined,
    );
    const host = document.createElement("div");
    const root = host.attachShadow({ mode: "open" });
    root.append(view.element);
    document.body.append(host);
    const kept = document.createElement("button");
    view.show({ title: "One", body: [kept] });
    kept.focus();
    const around = document.createElement("div");
    // A browser drops the focus of a control that is moved.
    view.keepFocus(() => {
      kept.replaceWith(around);
      around.append(kept);
    });
    expect(root.activeElement).toBe(kept);
  });
});
