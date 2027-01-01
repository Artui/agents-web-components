import { type AbstractAgent, HttpAgent } from "@ag-ui/client";
import { expect, it, vi } from "vitest";
import { holdRequests } from "../src/core/hold_requests.js";

const answer = new Response("");

function held(wait: Promise<unknown> | undefined): { agent: HttpAgent; sent: unknown[] } {
  const sent: unknown[] = [];
  const agent = new HttpAgent({
    url: "/agent/",
    fetch: (url) => {
      sent.push(url);
      return Promise.resolve(answer);
    },
  });
  holdRequests(agent, () => wait);
  return { agent, sent };
}

it("sends at once with nothing to wait for", () => {
  const { agent, sent } = held(undefined);
  void agent.fetch("/agent/", {});
  expect(sent).toEqual(["/agent/"]);
});

it("sends once the wait is over, with a signal or without one", async () => {
  const wait = Promise.resolve();
  const { agent, sent } = held(wait);
  const { signal } = new AbortController();
  const answers = [agent.fetch("/agent/", {}), agent.fetch("/agent/", { signal })];
  expect(sent).toEqual([]);
  expect(await Promise.all(answers)).toEqual([answer, answer]);
});

it("sends nothing once it is stopped, before the wait is over", async () => {
  const { agent, sent } = held(new Promise(() => {}));
  const stop = new AbortController();
  const asked = agent.fetch("/agent/", { signal: stop.signal });
  stop.abort();
  await expect(asked).rejects.toMatchObject({ name: "AbortError" });
  expect(sent).toEqual([]);
});

it("sends nothing on a signal that was stopped already", async () => {
  const { agent, sent } = held(new Promise(() => {}));
  const asked = agent.fetch("/agent/", { signal: AbortSignal.abort() });
  await expect(asked).rejects.toMatchObject({ name: "AbortError" });
  expect(sent).toEqual([]);
});

it("leaves an agent that is not an HTTP one as it is", () => {
  const agent = { runAgent: vi.fn() } as unknown as AbstractAgent;
  holdRequests(agent, () => undefined);
  expect(Object.keys(agent)).toEqual(["runAgent"]);
});
