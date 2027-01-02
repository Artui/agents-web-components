import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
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

describe("Enter in an amount", () => {
  it.each(["runUsd", "dayUsd"])("saves the limits once, from %s", async (key) => {
    const screen = await mounted(WEEKLY);
    await screen.press("named-agent-row-button", "12");
    await screen.type(key, "2");
    screen.input(key).focus();
    await userEvent.keyboard("{Enter}");
    await vi.waitFor(() =>
      expect(screen.said()).toBe("Saved the limits and tools of Weekly report"),
    );
    expect(server.written()).toHaveLength(1);
  });
});

describe("a text that is being edited, as an answer arrives", () => {
  const long = { ...WEEKLY, instructions: "A line of how it should work.\n".repeat(60) };

  it.each(["named-agent-switch", "named-agent-save"])("keeps its place: %s", async (control) => {
    const screen = await mounted(long);
    await screen.press("named-agent-row-button", "12");
    const text = screen.input("instructions") as unknown as HTMLTextAreaElement;
    text.scrollTop = 200;
    expect(text.scrollTop).toBe(200);
    await screen.press(control);
    await vi.waitFor(() => expect(screen.said()).not.toBe(""));
    expect(text.isConnected).toBe(true);
    expect(text.scrollTop).toBe(200);
  });
});

describe("a text kept with the line ends a field rewrites", () => {
  it("does not count as unsaved, so Ask it is not held", async () => {
    const screen = await mounted({ ...WEEKLY, state: "off", instructions: "one\r\ntwo" });
    await screen.press("named-agent-row-button", "12");
    await screen.press("named-agent-switch");
    await vi.waitFor(() => expect(screen.said()).toBe("Weekly report is on"));
    expect(screen.part<HTMLButtonElement>("named-agent-ask").disabled).toBe(false);
    expect(screen.part("named-agent-ask-unsaved").hidden).toBe(true);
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

describe("the page's own mark of an agent", () => {
  it("takes its place in the row and on the page, and no room without one", async () => {
    const screen = await mounted(WEEKLY, TRIAGE);
    const start = (id: string): number =>
      screen.inRow(id, "named-agent-row-button").getBoundingClientRect().left;
    expect(start("12")).toBe(start("15"));
    const mark = document.createElement("i");
    mark.slot = "named-agent-mark-12";
    mark.style.cssText = "display: block; width: 24px; height: 24px";
    screen.el.append(mark);
    const row = screen.inRow("12", "named-agent-row-button").parentElement as HTMLElement;
    const box = mark.getBoundingClientRect();
    expect(box.width).toBe(24);
    expect(box.left).toBeGreaterThanOrEqual(row.getBoundingClientRect().left);
    expect(box.right).toBeLessThanOrEqual(start("12"));
    expect(start("15")).toBeLessThan(start("12"));

    await screen.press("named-agent-row-button", "12");
    const head = screen.part("named-agent-head-line").getBoundingClientRect();
    expect(mark.getBoundingClientRect().left).toBe(head.left);
    expect(mark.getBoundingClientRect().width).toBe(24);
  });
});

describe("at 240 pixels", () => {
  /** What sticks out of the view's body, by its part. */
  function outside(screen: NamedAgentsScreen): (string | null)[] {
    const body = screen.part("panel-view-body");
    const { left, right } = body.getBoundingClientRect();
    expect(body.scrollWidth).toBeLessThanOrEqual(body.clientWidth);
    return [...body.querySelectorAll("[part]")]
      .filter((el) => {
        const box = el.getBoundingClientRect();
        return box.width > 0 && (box.left < left - 0.5 || box.right > right + 0.5);
      })
      .map((el) => el.getAttribute("part"));
  }

  it.each(["ltr", "rtl"])("the list, a page and the new form fit, %s", async (dir) => {
    document.documentElement.dir = dir;
    const long = { ...TRIAGE, name: "Donaudampfschifffahrtsgesellschaftskapitaen".repeat(2) };
    const screen = await mounted(WEEKLY, long);
    screen.el.style.width = "240px";
    expect(outside(screen)).toEqual([]);
    await screen.press("named-agent-row-button", "12");
    expect(outside(screen)).toEqual([]);
    await screen.press("back-button");
    await screen.press("new-named-agent-button");
    expect(outside(screen)).toEqual([]);
  });
});
