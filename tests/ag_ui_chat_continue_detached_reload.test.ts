/** Continue after a reload where the server may still have the thread's run (`data-detach-runs`). */

import { describe, expect, it } from "vitest";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import recorded from "./fixtures/detached_runs.json";
import {
  mount,
  quietAgentErrors,
  settle,
  shadow,
  useDetachedChat,
} from "./helpers/detached_chat.js";
import { finishedRun, json, type Server, sse } from "./helpers/detached_server.js";
import { calls, continues, records, retries, statuses } from "./helpers/reloaded_chat.js";
import { pageCall } from "./helpers/scripted_rounds.js";

useDetachedChat();

const ATTRIBUTES = { "data-detach-runs": "", "data-max-tool-rounds": "1" };
const HISTORY = [{ id: "u0", role: "user", content: "Fill the form." }, calls("c1")];

const stream = (runId: string, events: readonly unknown[]): string =>
  [{ type: "RUN_STARTED", threadId: "t1", runId }, ...events]
    .map((event) => `data: ${JSON.stringify(event)}\n\n`)
    .join("");

/** A page over what the server holds of `t1`: the turn, and no result of its last round. */
async function page(
  prepare: (server: Server) => void = () => {},
): Promise<{ el: AgUiChat; server: Server; ran: () => number }> {
  quietAgentErrors();
  const { el, server } = mount(ATTRIBUTES, undefined, (server) => {
    server.stored.set("t1", HISTORY);
    prepare(server);
  });
  let ran = 0;
  el.registerTool({
    name: "fill_field",
    description: "Fill a field",
    parameters: { type: "object" },
    handler: () => {
      ran += 1;
      return "filled";
    },
  });
  await settle();
  return { el, server, ran: () => ran };
}

async function atTheLimit(): Promise<{ el: AgUiChat; server: Server }> {
  const { el, server } = await page((server) => server.stored.clear());
  await el.switchThread("t1");
  const finish = { type: "RUN_FINISHED", threadId: "t1", runId: "r0" };
  server.starts.push(() => sse(stream("r0", [...pageCall("c1"), finish])));
  await el.sendMessage("Fill the form.");
  await settle();
  expect(continues(el)).toHaveLength(1);
  return { el, server };
}

/** The run Continue started, whose connection was lost here. */
async function lost(): Promise<AgUiChat> {
  const { el, server } = await atTheLimit();
  server.starts.push(() => sse(recorded.liveUntilDetach));
  continues(el)[0]?.click();
  await settle();
  expect(continues(el)).toHaveLength(1);
  el.remove();
  await settle();
  return el;
}

function results(server: Server): unknown[] {
  const messages = server.starts_().at(-1)?.["messages"] ?? [];
  return (messages as { role: string; content: string }[])
    .filter(({ role }) => role === "tool")
    .map(({ content }) => content);
}

describe("a page loaded again, under data-detach-runs", () => {
  it("joins a run the server still has, and offers nothing beside it", async () => {
    await lost();
    const { el, server } = await page((server) => {
      server.running.add("t1");
      server.replays.push(() => sse(finishedRun("r1", "All filled.")));
    });

    expect(server.starts_()).toEqual([]);
    expect(shadow(el).textContent).toContain("All filled.");
    expect(continues(el)).toEqual([]);
    expect(records()).toEqual([]);
  });

  it("drops the offer for a run the server has, though joining it gets no word of it", async () => {
    await lost();
    const { el } = await page((server) => {
      server.running.add("t1");
      server.replays.push(() => json(500, {}));
    });

    expect(continues(el)).toEqual([]);
    expect(records()).toEqual([]);
  });

  it("offers Continue where the server has no run any more", async () => {
    await lost();
    const { el, server, ran } = await page();

    expect(statuses(el)).toEqual(["done"]);
    expect(continues(el)).toHaveLength(1);
    server.starts.push(() => sse(finishedRun("r2", "All filled.")));
    continues(el)[0]?.click();
    await settle();

    expect(results(server)).toEqual(['"filled"']);
    expect(ran()).toBe(0);
    expect(shadow(el).textContent).toContain("All filled.");
  });

  it("offers it still when another run, joined meanwhile, fails too", async () => {
    await lost();
    const { el, server } = await page();
    server.pages.set("t1", { ...recorded.probeRunning.body, run_id: "r9" });
    server.running.add("t1");
    server.replays.push(() => {
      server.running.delete("t1");
      return sse(stream("r9", [{ type: "RUN_ERROR", message: "Broke.", code: "error" }]));
    });
    await el.checkRuns();
    await settle();

    expect(retries(el)).toBe(0);
    expect(continues(el)).toHaveLength(1);
  });

  it("keeps the offer when the same conversation is drawn again in place", async () => {
    const { el, server } = await atTheLimit();
    server.stored.set("t1", HISTORY);
    server.pages.set("t1", { ...recorded.probeRunning.body, run_id: "r7", status: "idle" });
    server.running.add("t1");
    const loads = (): number => server.calls.filter(({ url }) => url.endsWith("/t1/")).length;
    const before = loads();
    await el.checkRuns();
    await settle();

    expect(loads()).toBe(before + 1);
    expect(statuses(el)).toEqual(["done"]);
    expect(continues(el)).toHaveLength(1);
  });
});
