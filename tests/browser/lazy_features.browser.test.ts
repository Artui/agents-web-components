import { afterEach, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type * as Bundle from "../../src/bundle.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { makeFakeAgent } from "../helpers/fake_agent.js";

// Its own file, apart from the panels': the page keeps every module it loaded
// for the rest of a file, so each case checks only its own feature's chunk.

let bundle: typeof Bundle;

beforeAll(async () => {
  const dir = inject("vendoredDir");
  // Dynamic, because the files do not exist until the global setup built them.
  bundle = (await import(
    /* @vite-ignore */ `/${dir}/agents-web-components.bundle.js`
  )) as typeof Bundle;
  bundle.defineChat();
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

/** Whether the page has fetched the chunk that starts from `module`. */
function fetched(module: string): boolean {
  return performance
    .getEntriesByType("resource")
    .some(({ name }) => name.includes(`/agents-web-components.chunks/${module}-`));
}

function mount(configure: (el: AgUiChat) => void = () => {}): AgUiChat {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({})),
  );
  const el = document.createElement("ag-ui-chat") as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  configure(el);
  document.body.appendChild(el);
  return el;
}

const SKILLS = JSON.stringify([{ name: "sum", title: "Sum", prompt: "Sum it.", chip: true }]);

async function idle(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 50));
}

describe("the vendored chat's off-by-default features", () => {
  it("fetch the upload tray only once uploads are configured", async () => {
    mount();
    await idle();
    expect(fetched("upload_tray")).toBe(false);
    const el = mount((chat) => chat.setAttribute("data-attachments-url", "/agent/attachments/"));
    await expect.poll(() => fetched("upload_tray")).toBe(true);
    await expect
      .poll(() => el.shadowRoot?.querySelector<HTMLButtonElement>(".attach-btn")?.hidden)
      .toBe(false);
  });

  it("fetch the mic only once transcription is configured", async () => {
    mount();
    await idle();
    expect(fetched("voice_mic")).toBe(false);
    const el = mount((chat) => chat.setAttribute("data-transcribe-url", "/agent/transcribe/"));
    await expect.poll(() => fetched("voice_mic")).toBe(true);
    await expect.poll(() => el.shadowRoot?.querySelector(".voice-btn")).toBeTruthy();
  });

  it("fetch the chart renderer only once charts are enabled", async () => {
    const el = mount();
    await idle();
    expect(fetched("chart_drawer")).toBe(false);
    el.enableCharts();
    await expect.poll(() => fetched("chart_drawer")).toBe(true);
  });

  it("fetch the skills menu only once a skill surface is enabled", async () => {
    mount((chat) => chat.setAttribute("data-skills", SKILLS));
    await idle();
    expect(fetched("skills_menu_view")).toBe(false);
    const el = mount((chat) => {
      chat.setAttribute("data-skills", SKILLS);
      chat.setAttribute("data-prompt-chips", "");
    });
    await expect.poll(() => fetched("skills_menu_view")).toBe(true);
    await expect.poll(() => el.shadowRoot?.querySelector(".skill-chip")).toBeTruthy();
    const chips = el.shadowRoot?.querySelector(".skill-chips") as HTMLElement;
    expect(getComputedStyle(chips).display).toBe("flex");
  });

  it("fetch the sub-agent progress only once a run delegates", async () => {
    let delegate = false;
    const el = mount((chat) => {
      chat.agentFactory = () =>
        makeFakeAgent({
          script: (emit) => {
            if (delegate) {
              emit.toolCall("call-1", "delegate_task", {});
              emit.subAgentStarted("run-1", "researcher", "call-1");
            }
            emit.runEnd();
          },
        }).agent;
    });
    await el.sendMessage("hello");
    await idle();
    expect(fetched("subagent_feed")).toBe(false);
    delegate = true;
    await el.sendMessage("delegate");
    await expect.poll(() => fetched("subagent_feed")).toBe(true);
    await expect.poll(() => el.shadowRoot?.querySelector(".subagent")).toBeTruthy();
  });
});
