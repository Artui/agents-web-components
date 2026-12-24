import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { pageAlertsFrom } from "../../src/tools/page_alerts_from.js";
import { pageMapFrom } from "../../src/tools/page_map_from.js";
import { type Emit, makeFakeAgent } from "../helpers/fake_agent.js";

const REFUSAL = "Granite is already booked at 10:00 by Standup; pick another hour or room.";

const BOARD = `
  <main>
    <div id="card" draggable="true">Retro</div>
    <div id="slot-free" aria-label="Tue 09:00">free</div>
    <div id="slot-taken" aria-label="Tue 10:00">taken</div>
    <div id="banner"></div>
  </main>
`;

beforeAll(() => {
  defineChat();
});

afterEach(() => {
  for (const el of document.querySelectorAll(`[data-test-stage], ${ELEMENT_TAG}`)) {
    el.remove();
  }
});

function stage(html: string): HTMLElement {
  const host = document.createElement("div");
  host.setAttribute("data-test-stage", "");
  host.innerHTML = html;
  document.body.append(host);
  return host;
}

/** The board's own drop handler, refusing the taken slot the way the gallery's frontends do. */
function refuseDropsOnTakenSlot(root: HTMLElement): void {
  for (const slot of root.querySelectorAll("[id^=slot-]")) {
    slot.addEventListener("dragover", (event) => event.preventDefault());
    slot.addEventListener("drop", () => {
      if (slot.id === "slot-taken") {
        (root.querySelector("#banner") as HTMLElement).innerHTML =
          `<p class="error" role="alert">${REFUSAL}</p>`;
      }
    });
  }
}

async function flush(): Promise<void> {
  for (let i = 0; i < 12; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

/** Drag onto the taken slot, then read the page; returns what `read_page` answered. */
async function dragThenRead(getPageMap: () => Record<string, unknown>): Promise<unknown> {
  let round = 0;
  const handle = makeFakeAgent({
    script: (emit: Emit) => {
      if (round === 0) {
        emit.toolCall("tc-drag", "drag_and_drop", { from: "#card", to: "#slot-taken" });
      } else if (round === 1) {
        emit.toolCall("tc-read", "read_page", {});
      }
      round += 1;
    },
  });
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("data-page-actions", "drag");
  el.agentFactory = () => handle.agent;
  el.getPageMap = getPageMap;
  document.body.append(el);
  const input = el.shadowRoot?.querySelector<HTMLTextAreaElement>(".input") as HTMLTextAreaElement;
  input.value = "move the retro to Tuesday 10";
  el.shadowRoot?.querySelector<HTMLButtonElement>(".send")?.click();
  await flush();
  const result = handle.messages.find((m) => m.role === "tool" && m.toolCallId === "tc-read");
  expect(result, "read_page ran").toBeDefined();
  return JSON.parse(result?.content as string);
}

describe("a refused action reaches read_page", () => {
  it("lists the alert a refused drop leaves, in the walker's map", async () => {
    const root = stage(BOARD);
    refuseDropsOnTakenSlot(root);
    const page = (await dragThenRead(() => pageMapFrom(root))) as Record<string, unknown>;
    expect(page["alerts"]).toEqual([{ handle: expect.any(String), text: REFUSAL }]);
  });

  it("lists it in a hand-built map through pageAlertsFrom", async () => {
    const root = stage(BOARD);
    refuseDropsOnTakenSlot(root);
    const page = await dragThenRead(() => ({ view: "week", alerts: pageAlertsFrom(root) }));
    expect(page).toEqual({ view: "week", alerts: [{ text: REFUSAL }] });
  });
});

describe("page alerts", () => {
  it("lists only shown, non-empty alerts, and keeps a long reason whole up to its cap", () => {
    const long = `The slot is taken. ${"x".repeat(300)}`;
    const root = stage(`
      <div role="alert"></div>
      <div role="alert" hidden>hidden-alert-leak</div>
      <div role="alert" style="display:none">css-hidden-leak</div>
      <div role="alert" data-agent-ignore>ignored-leak</div>
      <div role="alert">  Saved   with
        a <button>warning</button> </div>
      <div role="alert">${long}</div>
    `);
    const texts = pageAlertsFrom(root).map((a) => a.text);
    expect(texts[0]).toBe("Saved with a warning");
    expect(texts[1]?.length).toBe(200);
    expect(texts[1]?.startsWith("The slot is taken. xxx")).toBe(true);
    expect(texts).toHaveLength(2);
    expect(JSON.stringify(pageMapFrom(root))).not.toContain("leak");
    expect(pageMapFrom(root)["buttons"]).toEqual([{ handle: expect.any(String), name: "warning" }]);
  });

  it("stamps nothing when read for a hand-built map", () => {
    const root = stage(`<div role="alert">Refused</div>`);
    expect(pageAlertsFrom(root)).toEqual([{ text: "Refused" }]);
    expect(root.querySelector("[data-agent-handle]")).toBeNull();
  });

  it("caps alerts like every kind, and a host's limit overrides it", () => {
    const root = stage(Array.from({ length: 7 }, (_, i) => `<p role="alert">a${i}</p>`).join(""));
    expect(pageMapFrom(root)["alerts"]).toHaveLength(5);
    expect(pageMapFrom(root)["truncated"]).toEqual({ alerts: 2 });
    expect(pageMapFrom(root, { limits: { alerts: 1 } })["alerts"]).toHaveLength(1);
    expect(pageAlertsFrom(root)).toHaveLength(5);
  });
});
