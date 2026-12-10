// @vitest-environment node

import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { answersProbe } from "../src/conformance/probes/answers.js";
import { probe } from "../src/conformance/run_probe.js";
import {
  djangoAgUiRecordings,
  mutated,
  type Recorded,
  type Replay,
  startReplay,
} from "./conformance/replay_server.js";

let replay: Replay | undefined;

afterEach(async () => {
  await replay?.close();
  replay = undefined;
});

function recordings(): Map<string, Recorded> {
  return new Map([...djangoAgUiRecordings()].filter(([key]) => key.startsWith("answers ")));
}

async function run(served: Map<string, Recorded>, writes = false) {
  replay = await startReplay(served);
  const report = await probe(
    { urls: replay.urls, params: replay.params, writes },
    { answers: answersProbe },
  );
  const surface = report.surfaces.find((each) => each.name === "answers");
  return surface as NonNullable<typeof surface>;
}

describe("answersProbe", () => {
  const recorded = JSON.parse(
    readFileSync(new URL("fixtures/answers.json", import.meta.url), "utf8"),
  ) as Record<string, { status: number; body: unknown; content_type: string }>;
  // The recorder keeps each body as the text it received.
  const parsed = ({ body, ...rest }: Recorded): Recorded => ({
    ...rest,
    body: typeof body === "string" ? JSON.parse(body) : body,
  });
  const answer = (key: string): Recorded => {
    const { status, body, content_type } = recorded[key] as (typeof recorded)[string];
    return { status, body, contentType: content_type };
  };
  const READ = "answers GET answers/{answer}/?subject={subject}";
  const EVENTS = "answers GET answers/{answer}/events/?subject={subject}&after=0";
  const states = (surface: { routes: readonly { state: string }[] }) =>
    surface.routes.map((route) => route.state);

  it("passes the recorded done answer and its replayed stream", async () => {
    expect(states(await run(recordings()))).toEqual(["pass", "pass"]);
  });

  it("lets a server keep no replay of a done answer", async () => {
    const served = recordings();
    served.delete(EVENTS);

    expect(states(await run(served))).toEqual(["pass", "absent"]);
  });

  it("requires the stream of a running answer", async () => {
    expect(states(await run(new Map([[READ, answer("getRunning")]])))).toEqual(["pass", "fail"]);
  });

  it("skips both routes when no answer is stored", async () => {
    const surface = await run(new Map([[READ, answer("get404")]]));

    expect(states(surface)).toEqual(["skipped", "skipped"]);
    expect(surface.routes[0]?.reason).toContain("no such answer");
    expect(replay?.requests).toHaveLength(1);
  });

  it("fails a 404 that carries no error", async () => {
    const bare = mutated(parsed(answer("get404")), (body: { error?: string }) => {
      delete body.error;
    });

    const surface = await run(new Map([[READ, bare]]));

    expect(states(surface)).toEqual(["fail", "skipped"]);
    expect(surface.routes[0]?.pointer).toBe("answers.schema.json#/$defs/error");
  });

  it("skips both routes, sending nothing, when no answer and subject are named", async () => {
    replay = await startReplay(recordings());

    const report = await probe({ urls: replay.urls }, { answers: answersProbe });

    const surface = report.surfaces.find((each) => each.name === "answers");
    expect(surface?.routes.map((route) => route.state)).toEqual(["skipped", "skipped"]);
    expect(replay.requests).toEqual([]);
  });

  it("fails both routes when the server cannot be reached", async () => {
    const report = await probe(
      { urls: { src: "http://127.0.0.1:1/" }, params: { answer: "summary", subject: "1" } },
      { answers: answersProbe },
    );

    const surface = report.surfaces.find((each) => each.name === "answers");
    expect(surface?.routes.map((route) => route.state)).toEqual(["fail", "fail"]);
  });

  it("requires the stream of a done answer whose read fails", async () => {
    const served = new Map([
      [
        READ,
        mutated(parsed(recordings().get(READ) as Recorded), (body: { thread_id?: string }) => {
          delete body.thread_id;
        }),
      ],
    ]);

    expect(states(await run(served))).toEqual(["fail", "fail"]);
  });

  it("fails a recorded body without thread_id", async () => {
    const served = recordings();
    served.set(
      READ,
      mutated(parsed(served.get(READ) as Recorded), (body: { thread_id?: string }) => {
        delete body.thread_id;
      }),
    );

    const surface = await run(served);

    expect(surface.routes[0]).toMatchObject({
      state: "fail",
      pointer: "answers.schema.json#/$defs/answer",
    });
    expect(surface.routes[0]?.errors.join(" ")).toContain("thread_id");
  });
});
