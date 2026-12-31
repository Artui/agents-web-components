import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CHART_ACTIVITY_TYPE, ELEMENT_TAG, SUBAGENT_CUSTOM_NAME } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import { type Emit, makeFakeAgent } from "./helpers/fake_agent.js";
import { settleChunks } from "./helpers/settle_chunks.js";

beforeEach(() => {
  defineChat();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("{}", { status: 503 })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.doUnmock("../src/ui/composer/upload_tray.js");
  vi.doUnmock("../src/ui/composer/voice_mic.js");
  vi.doUnmock("../src/ui/progress/subagent_feed.js");
  vi.doUnmock("../src/ui/charts/chart_drawer.js");
  vi.doUnmock("../src/ui/composer/skills_menu_view.js");
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

function shadow(el: AgUiChat): ShadowRoot {
  return el.shadowRoot as ShadowRoot;
}

function file(name = "notes.txt"): File {
  return new File(["notes"], name, { type: "text/plain" });
}

describe("the upload tray <ag-ui-chat> loads once uploads are configured", () => {
  let uploaded: string[];

  function mount(): AgUiChat {
    uploaded = [];
    const el = document.createElement(ELEMENT_TAG) as AgUiChat;
    el.setAttribute("endpoint", "/agent/");
    el.uploadHandler = async (f) => {
      uploaded.push(f.name);
      return { id: f.name, name: f.name, mime: f.type, size: f.size };
    };
    el.agentFactory = () => makeFakeAgent({ script: (emit) => emit.runEnd() }).agent;
    document.body.appendChild(el);
    return el;
  }

  it("holds the files handed over before it lands, and uploads them once it does", async () => {
    const el = mount();
    expect(el.attachFile(file("a.txt"))).toBe(true);
    expect(el.attachFile(file("b.txt"))).toBe(true);
    expect(shadow(el).querySelector(".attachment-tray")).toBeNull();
    expect(shadow(el).querySelector<HTMLButtonElement>(".attach-btn")?.hidden).toBe(true);
    await settleChunks();
    expect(uploaded).toEqual(["a.txt", "b.txt"]);
    expect(shadow(el).querySelectorAll(".attachment-tray")).toHaveLength(1);
    expect(shadow(el).querySelector<HTMLButtonElement>(".attach-btn")?.hidden).toBe(false);
  });

  it("counts a file still waiting for the tray as uploading when Send runs", async () => {
    vi.doMock("../src/ui/composer/upload_tray.js", () => new Promise(() => {}));
    const el = mount();
    await settleChunks();
    el.attachFile(file());
    const input = shadow(el).querySelector<HTMLTextAreaElement>(".input") as HTMLTextAreaElement;
    input.value = "here it is";
    shadow(el).querySelector<HTMLButtonElement>(".send")?.click();
    await settleChunks();
    expect(shadow(el).querySelector(".run-notice--attachment-pending")?.textContent).toContain("1");
  });

  it("mounts nothing in an element that left the page before it landed", async () => {
    const el = mount();
    el.attachFile(file());
    el.remove();
    await settleChunks();
    expect(shadow(el).querySelector(".attachment-tray")).toBeNull();
    expect(uploaded).toEqual([]);
  });

  it("builds one tray for two connects before it lands", async () => {
    const el = mount();
    el.remove();
    document.body.appendChild(el);
    await settleChunks();
    expect(shadow(el).querySelectorAll(".attachment-tray")).toHaveLength(1);
  });

  it("warns when it fails to load, and the next connect tries again", async () => {
    vi.doMock("../src/ui/composer/upload_tray.js", () => {
      throw new Error("chunk missing");
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const el = mount();
    await settleChunks();
    expect(warn).toHaveBeenCalledWith(
      "<ag-ui-chat>: loading the upload tray failed",
      expect.any(Error),
    );
    expect(shadow(el).querySelector(".attachment-tray")).toBeNull();
    vi.doUnmock("../src/ui/composer/upload_tray.js");
    vi.doUnmock("../src/ui/composer/voice_mic.js");
    vi.doUnmock("../src/ui/progress/subagent_feed.js");
    vi.doUnmock("../src/ui/charts/chart_drawer.js");
    expect(el.attachFile(file())).toBe(true);
    el.remove();
    document.body.appendChild(el);
    el.attachFile(file());
    await settleChunks();
    expect(uploaded).toEqual(["notes.txt", "notes.txt"]);
  });
});

describe("the mic <ag-ui-chat> loads once transcription is configured", () => {
  function mount(): AgUiChat {
    const el = document.createElement(ELEMENT_TAG) as AgUiChat;
    el.setAttribute("endpoint", "/agent/");
    el.setAttribute("data-transcribe-url", "/agent/transcribe/");
    document.body.appendChild(el);
    return el;
  }

  function mics(el: AgUiChat): number {
    return shadow(el).querySelectorAll(".voice-btn").length;
  }

  it("mounts it once its chunk lands", async () => {
    const el = mount();
    expect(mics(el)).toBe(0);
    await settleChunks();
    expect(mics(el)).toBe(1);
  });

  it("mounts nothing in an element that left the page before it landed", async () => {
    const el = mount();
    el.remove();
    await settleChunks();
    expect(mics(el)).toBe(0);
  });

  it("mounts one mic for two connects before it lands", async () => {
    const el = mount();
    el.remove();
    document.body.appendChild(el);
    await settleChunks();
    expect(mics(el)).toBe(1);
  });

  it("warns when it fails to load, and the next connect tries again", async () => {
    vi.doMock("../src/ui/composer/voice_mic.js", () => {
      throw new Error("chunk missing");
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const el = mount();
    await settleChunks();
    expect(warn).toHaveBeenCalledWith("<ag-ui-chat>: loading the mic failed", expect.any(Error));
    expect(mics(el)).toBe(0);
    vi.doUnmock("../src/ui/composer/voice_mic.js");
    vi.doUnmock("../src/ui/progress/subagent_feed.js");
    vi.doUnmock("../src/ui/charts/chart_drawer.js");
    el.remove();
    document.body.appendChild(el);
    await settleChunks();
    expect(mics(el)).toBe(1);
  });
});

/** Mount a chat whose runs play `script`, and send one message. */
async function run(script: (emit: Emit) => void, configure: (el: AgUiChat) => void = () => {}) {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.agentFactory = () => makeFakeAgent({ script }).agent;
  configure(el);
  document.body.appendChild(el);
  await settleChunks();
  await el.sendMessage("go");
  return el;
}

/** A whole delegation in one tick: opened, one child tool call and its result, closed. */
function delegation(emit: Emit): void {
  emit.toolCall("call-1", "delegate_task", { task: "look it up" });
  emit.subAgentStarted("run-1", "researcher", "call-1");
  const tool = { toolCallId: "t1", name: "search", ok: null };
  const step = { delegationId: "call-1", agent: "researcher", status: "Searching", tool };
  emit.custom(SUBAGENT_CUSTOM_NAME, { ...step, phase: "tool_call" });
  emit.custom(SUBAGENT_CUSTOM_NAME, { ...step, phase: "tool_result", tool: { ...tool, ok: true } });
  emit.subAgentFinished("run-1");
  emit.runEnd();
}

describe("the sub-agent progress <ag-ui-chat> loads on a run's first delegation", () => {
  it("draws nothing while its chunk loads", async () => {
    vi.doMock("../src/ui/progress/subagent_feed.js", () => new Promise(() => {}));
    const el = await run(delegation);
    expect(shadow(el).querySelector(".subagent")).toBeNull();
  });

  it("replays every event the run sent before the chunk landed, its end included", async () => {
    const el = await run(delegation);
    await settleChunks();
    const panel = shadow(el).querySelector<HTMLElement>(".subagent");
    expect(panel?.closest(".tool-call")?.getAttribute("data-tool-name")).toBe("delegate_task");
    expect(panel?.getAttribute("data-phase")).toBe("finished");
    expect(panel?.querySelectorAll(".subagent-step")).toHaveLength(1);
  });

  it("keeps a new chat started while it loads empty once it lands", async () => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const path = "../src/ui/progress/subagent_feed.js";
    vi.doMock(path, async () => {
      await gate;
      return await vi.importActual(path);
    });
    const el = await run(delegation);
    el.newChat();
    release();
    await settleChunks();
    expect(shadow(el).querySelector(".subagent")).toBeNull();
    await el.sendMessage("again");
    await settleChunks();
    expect(shadow(el).querySelectorAll(".subagent")).toHaveLength(1);
  });

  it("forgets a landed delegation when a new chat starts", async () => {
    const el = await run(delegation);
    await settleChunks();
    expect(shadow(el).querySelector(".subagent")).not.toBeNull();
    el.newChat();
    expect(shadow(el).querySelector(".subagent")).toBeNull();
    await el.sendMessage("again");
    await settleChunks();
    expect(shadow(el).querySelectorAll(".subagent")).toHaveLength(1);
  });

  it("warns when it fails to load, and the next delegation tries again", async () => {
    vi.doMock("../src/ui/progress/subagent_feed.js", () => {
      throw new Error("chunk missing");
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const el = await run(delegation);
    await settleChunks();
    expect(warn).toHaveBeenCalledWith(
      "<ag-ui-chat>: loading the sub-agent progress failed",
      expect.any(Error),
    );
    vi.doUnmock("../src/ui/progress/subagent_feed.js");
    await el.sendMessage("again");
    await settleChunks();
    expect(shadow(el).querySelector(".subagent")).not.toBeNull();
  });
});

const CHART = { kind: "bar", labels: ["a", "b"], series: [{ label: "n", points: [1, 2] }] };

describe("the chart renderer <ag-ui-chat> loads once charts are enabled", () => {
  function pushChart(emit: Emit): void {
    emit.activity(CHART_ACTIVITY_TYPE, CHART);
    emit.runEnd();
  }

  it("advertises the tool and draws a placeholder before the renderer lands, then the chart", async () => {
    vi.doMock("../src/ui/charts/chart_drawer.js", () => new Promise(() => {}));
    const held = await run(pushChart, (el) => el.enableCharts());
    expect(shadow(held).querySelector(".chart-pending")).not.toBeNull();
    expect(shadow(held).querySelector(".chart-block")).toBeNull();
    vi.doUnmock("../src/ui/charts/chart_drawer.js");
    document.body.replaceChildren();
    const el = document.createElement(ELEMENT_TAG) as AgUiChat;
    el.enableCharts();
    expect(el.getTools().map(({ name }) => name)).toContain("render_chart");
    el.setAttribute("endpoint", "/agent/");
    el.agentFactory = () => makeFakeAgent({ script: pushChart }).agent;
    document.body.appendChild(el);
    await el.sendMessage("go");
    expect(shadow(el).querySelector(".chart-pending")).not.toBeNull();
    await settleChunks();
    expect(shadow(el).querySelector(".chart-pending")).toBeNull();
    expect(shadow(el).querySelector(".chart-block")).not.toBeNull();
  });

  it("keeps the one node for an id, so a later snapshot updates it and a bad one removes it", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const snapshots: unknown[] = [
      CHART,
      { kind: "bar", labels: ["x", "y"], series: [{ label: "m", points: [7, 9] }] },
      { kind: "nonsense" },
    ];
    let sent = 0;
    const el = document.createElement(ELEMENT_TAG) as AgUiChat;
    el.setAttribute("endpoint", "/agent/");
    el.agentFactory = () =>
      makeFakeAgent({
        script: (emit) => {
          emit.activity(CHART_ACTIVITY_TYPE, snapshots[sent] as typeof CHART, "chart-1");
          sent += 1;
          emit.runEnd();
        },
      }).agent;
    el.enableCharts();
    document.body.appendChild(el);
    await el.sendMessage("first");
    expect(shadow(el).querySelectorAll(".chart-pending")).toHaveLength(1);
    await settleChunks();
    expect(shadow(el).querySelector(".chart-pending")).toBeNull();
    expect(shadow(el).querySelector(".chart-block")?.textContent).toContain("a");
    await el.sendMessage("second");
    expect(shadow(el).querySelectorAll(".chart-block")).toHaveLength(1);
    const text = shadow(el).querySelector(".chart-block")?.textContent ?? "";
    expect(text).toContain("x");
    expect(text).not.toContain("a");
    await el.sendMessage("third");
    expect(shadow(el).querySelector(".chart-block")).toBeNull();
  });

  it("warns when it fails to load, and the next chart tries again", async () => {
    vi.doMock("../src/ui/charts/chart_drawer.js", () => {
      throw new Error("chunk missing");
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const el = await run(pushChart, (chat) => chat.enableCharts(["activity"]));
    await settleChunks();
    expect(warn).toHaveBeenCalledWith(
      "<ag-ui-chat>: loading the chart renderer failed",
      expect.any(Error),
    );
    vi.doUnmock("../src/ui/charts/chart_drawer.js");
    await el.sendMessage("again");
    await settleChunks();
    expect(shadow(el).querySelector(".chart-block")).not.toBeNull();
  });
});

describe("the skills menu <ag-ui-chat> loads once a skill surface is enabled", () => {
  const SKILLS = JSON.stringify([{ name: "sum", title: "Sum", prompt: "Sum it.", chip: true }]);

  function mount(attrs: Record<string, string>): AgUiChat {
    const el = document.createElement(ELEMENT_TAG) as AgUiChat;
    el.setAttribute("endpoint", "/agent/");
    el.setAttribute("data-skills", SKILLS);
    for (const [name, value] of Object.entries(attrs)) {
      el.setAttribute(name, value);
    }
    document.body.appendChild(el);
    return el;
  }

  function chips(el: AgUiChat): number {
    return shadow(el).querySelectorAll(".skill-chip").length;
  }

  function palette(el: AgUiChat): HTMLElement {
    return shadow(el).querySelector(".skill-palette") as HTMLElement;
  }

  function type(el: AgUiChat, value: string): HTMLTextAreaElement {
    const input = shadow(el).querySelector(".input") as HTMLTextAreaElement;
    input.value = value;
    input.dispatchEvent(new Event("input"));
    return input;
  }

  it("draws nothing while it loads, then the chips once it lands", async () => {
    const el = mount({ "data-prompt-chips": "" });
    expect(chips(el)).toBe(0);
    await settleChunks();
    expect(chips(el)).toBe(1);
  });

  it("opens the palette on a slash typed while it loaded", async () => {
    const el = mount({ "data-slash-commands": "" });
    type(el, "/");
    expect(palette(el).hidden).toBe(true);
    await settleChunks();
    expect(palette(el).hidden).toBe(false);
  });

  it("reads the composer when it lands, so a slash cleared meanwhile opens nothing", async () => {
    const el = mount({ "data-slash-commands": "" });
    type(el, "/").value = "";
    await settleChunks();
    expect(palette(el).hidden).toBe(true);
  });

  it("opens nothing on a slash a close took down while it loaded", async () => {
    const el = mount({ "data-slash-commands": "", "user-key": "alice" });
    type(el, "/");
    el.setAttribute("user-key", "bob");
    await settleChunks();
    expect(palette(el).hidden).toBe(true);
  });

  it("draws no chips when they were turned off before it landed", async () => {
    const el = mount({ "data-prompt-chips": "" });
    el.remove();
    el.removeAttribute("data-prompt-chips");
    el.setAttribute("data-slash-commands", "");
    document.body.appendChild(el);
    await settleChunks();
    expect(chips(el)).toBe(0);
    type(el, "/");
    expect(palette(el).hidden).toBe(false);
  });

  it("builds one menu for two surfaces and two connects before it lands", async () => {
    const el = mount({ "data-prompt-chips": "", "data-slash-commands": "" });
    el.remove();
    document.body.appendChild(el);
    await settleChunks();
    expect(chips(el)).toBe(1);
  });

  it("warns once when it fails to load, and the next connect tries again", async () => {
    vi.doMock("../src/ui/composer/skills_menu_view.js", () => {
      throw new Error("chunk missing");
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const el = mount({ "data-prompt-chips": "", "data-slash-commands": "" });
    await settleChunks();
    const failed = warn.mock.calls.filter(
      ([message]) => message === "<ag-ui-chat>: loading the skills menu failed",
    );
    expect(failed).toHaveLength(1);
    expect(chips(el)).toBe(0);
    vi.doUnmock("../src/ui/composer/skills_menu_view.js");
    vi.doUnmock("../src/ui/composer/upload_tray.js");
    vi.doUnmock("../src/ui/composer/voice_mic.js");
    vi.doUnmock("../src/ui/progress/subagent_feed.js");
    vi.doUnmock("../src/ui/charts/chart_drawer.js");
    el.remove();
    document.body.appendChild(el);
    await settleChunks();
    expect(chips(el)).toBe(1);
  });
});
