import { expect, vi } from "vitest";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { SubAgentPanel } from "../../src/ui/progress/subagent_panel.js";
import { subAgentUpdate } from "../../src/ui/progress/subagent_update.js";
import { ToolCallCard } from "../../src/ui/progress/tool_call_card.js";
import connectors from "../fixtures/connectors.json";
import recorded from "../fixtures/connectors_need_connect.json";
import routines from "../fixtures/routines.json";
import { chat, type Options } from "./chat_controls.js";
import { all, one } from "./control_looks.js";
import { makeFakeAgent } from "./fake_agent.js";
import { taskStep } from "./task_control_fixture.js";

/** Chats whose transcript shows a connector left out, a delegated task or two starters. */

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
}

/** A chat whose run left a connector out, over a server that lists it and a routine. */
export async function unconnected(options: Options = {}): Promise<AgUiChat> {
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
export async function delegated(options: Options = {}): Promise<AgUiChat> {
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
export async function starting(options: Options = {}): Promise<AgUiChat> {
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
