import type { Context } from "@ag-ui/core";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { A2UI_CATALOG } from "../../src/a2ui/a2ui_catalog.js";
import { registerA2ui } from "../../src/a2ui.js";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import fixture from "../fixtures/a2ui_server.json" with { type: "json" };
import { GAUGE_CATALOG } from "../helpers/a2ui_gauge.js";
import { type Emit, makeFakeAgent } from "../helpers/fake_agent.js";

/**
 * A host component in a real chat, drawn from what the server sent for it. In
 * the browser because happy-dom keeps no meter value and lays nothing out.
 */
beforeAll(() => {
  defineChat();
});

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function mount(content: Record<string, unknown>, attributes: Record<string, string> = {}) {
  const handle = makeFakeAgent({
    script: (emit: Emit) => {
      emit.runStart();
      emit.activity("a2ui-surface", content, "a2ui-surface-1");
      emit.runEnd();
    },
  });
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  for (const [name, value] of Object.entries({
    endpoint: "/agent/",
    placement: "embedded",
    ...attributes,
  })) {
    el.setAttribute(name, value);
  }
  el.style.cssText = "width: 375px; height: 640px";
  el.agentFactory = () => handle.agent;
  registerA2ui(el, { catalog: GAUGE_CATALOG });
  document.body.append(el);
  const find = async (part: string) => {
    const selector = `[part~="${part}"]`;
    await vi.waitUntil(() => el.shadowRoot?.querySelector(selector));
    return el.shadowRoot?.querySelector(selector) as HTMLElement;
  };
  return { el, handle, find };
}

describe("a host component in the chat", () => {
  it("is drawn by the host's renderer from the server's surface, and sends its action", async () => {
    const { el, handle, find } = mount(fixture.host.surface.content);
    void el.sendMessage("how full is the disk");
    const gauge = await find("a2ui-gauge");
    const meter = gauge.querySelector("meter") as HTMLMeterElement;
    expect([meter.value, meter.max]).toEqual([320, 500]);
    expect(gauge.textContent).toBe("Disk");
    expect(gauge.getBoundingClientRect().width).toBeGreaterThan(0);
    expect((await find("a2ui-text")).textContent).toContain("Storage");

    const posted = (handle.runParams[0]?.context as Context[] | undefined)?.find(
      (entry) => entry.description === fixture.contextDescription,
    );
    expect(JSON.parse(posted?.value ?? "")).toEqual(JSON.parse(fixture.host.catalog));

    await vi.waitUntil(() => !el.running);
    await userEvent.click(gauge);
    await vi.waitUntil(() => handle.runParams.length === 2);
    expect(handle.runParams[1]).toMatchObject({
      forwardedProps: {
        a2uiAction: { userAction: { name: "inspect", context: { used: 320 } } },
      },
    });
  });

  it("leaves a surface under the basic id to the basic renderers", async () => {
    const { el, find } = mount(fixture.surface.content);
    void el.sendMessage("the form");
    expect((await find("a2ui-text-field")).querySelector("input")?.value).toBe("Ada");
    expect(el.shadowRoot?.querySelector('[part~="a2ui-notice"]')).toBeNull();
    expect(JSON.stringify(fixture.surface.content)).toContain(A2UI_CATALOG.catalogId);
  });

  it("is reported when the chat's capabilities document caps context below the catalog", async () => {
    const size = [...fixture.host.catalog].length;
    const document = { contractVersion: 1, surfaces: [], maxContextChars: size - 1 };
    vi.stubGlobal("fetch", () => Promise.resolve(new Response(JSON.stringify(document))));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { el, find } = mount(fixture.host.surface.content, {
      "data-capabilities-url": "/capabilities/",
    });
    void el.sendMessage("how full is the disk");
    await find("a2ui-gauge");
    const reports = () =>
      warn.mock.calls.map(([first]) => String(first)).filter((text) => text.includes("catalog is"));
    await vi.waitUntil(() => reports().length > 0);
    expect(reports()).toHaveLength(1);
    expect(reports()[0]).toContain(`${size} characters`);
    expect(reports()[0]).toContain(`at most ${size - 1} of`);
  });
});
