import { afterEach, describe, expect, it } from "vitest";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { type ChartSpec, renderChart } from "../../src/ui/charts/chart_block.js";
import { makeFakeAgent } from "../helpers/fake_agent.js";

// renderChart is a root export a host may draw from its own activity renderer,
// without enableCharts(): the chart rules are in the eager sheet for that host.

const SPEC: ChartSpec = {
  kind: "bar",
  title: "Requested vs approved",
  labels: ["DR-1", "DR-2"],
  series: [{ label: "requested", points: [1500, 400] }],
};

afterEach(() => {
  document.body.replaceChildren();
});

describe("a chart a host draws into the chat without enabling charts", () => {
  it("is styled as the chat's own chart is", async () => {
    defineChat();
    const el = document.createElement(ELEMENT_TAG) as AgUiChat;
    el.setAttribute("data-start-open", "");
    el.setAttribute("endpoint", "/agent/");
    el.registerActivityRenderer({ type: "host-chart", render: () => renderChart(SPEC) });
    el.agentFactory = () =>
      makeFakeAgent({
        script: (emit) => {
          emit.activity("host-chart", {});
          emit.runEnd();
        },
      }).agent;
    document.body.appendChild(el);
    await el.sendMessage("draw it");
    await expect.poll(() => el.shadowRoot?.querySelector(".chart-block")).toBeTruthy();
    const block = el.shadowRoot?.querySelector(".chart-block") as HTMLElement;
    const style = getComputedStyle(block);
    // Unstyled, the block stretches across the answer with no margin or cap.
    expect(style.alignSelf).not.toBe("auto");
    expect(style.marginTop).toBe("6px");
    expect(style.maxWidth).not.toBe("none");
    expect(getComputedStyle(block.querySelector("svg") as SVGElement).display).toBe("block");
  });
});
