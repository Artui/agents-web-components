// @vitest-environment node

import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { transcribeProbe } from "../src/conformance/probes/transcribe.js";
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
  return new Map([...djangoAgUiRecordings()].filter(([key]) => key.startsWith("transcribe ")));
}

async function run(served: Map<string, Recorded>, writes = false) {
  replay = await startReplay(served);
  const report = await probe(
    { urls: replay.urls, params: replay.params, writes },
    { transcribe: transcribeProbe },
  );
  const surface = report.surfaces.find((each) => each.name === "transcribe");
  return surface as NonNullable<typeof surface>;
}

describe("transcribeProbe", () => {
  const answers = (
    JSON.parse(readFileSync(new URL("fixtures/transcribe.json", import.meta.url), "utf8")) as {
      answers: Record<string, Recorded>;
    }
  ).answers;
  const answering = (key: string) => new Map([["transcribe POST ", answers[key] as Recorded]]);

  it("passes the recorded transcript, having sent a WAV that is not empty", async () => {
    const surface = await run(recordings(), true);

    expect(surface.routes.map((route) => route.state)).toEqual(["pass"]);
    const sent = replay?.requests[0]?.body ?? "";
    expect(sent).toContain('name="audio"; filename="agui-conformance.wav"');
    const clip = sent.slice(sent.indexOf("RIFF"), sent.lastIndexOf("\r\n--"));
    expect(Buffer.byteLength(clip)).toBe(44 + 4096);
  });

  it("sends nothing without writes", async () => {
    const surface = await run(recordings());

    expect(surface.routes.map((route) => route.state)).toEqual(["skipped"]);
    expect(replay?.requests).toEqual([]);
  });

  it.each(["missingAudio", "tooLarge", "typeRefused", "throttled"])(
    "skips the recorded %s refusal, saying what the server said",
    async (key) => {
      const surface = await run(answering(key), true);

      expect(surface.state).toBe("skipped");
      const { body } = answers[key] as Recorded;
      expect(surface.routes[0]?.reason).toContain((body as { error: string }).error);
    },
  );

  it.each(["unauthenticated", "forbidden", "disabled"])("fails the recorded %s", async (key) => {
    const surface = await run(answering(key), true);

    expect(surface.state).toBe("fail");
  });

  it("fails a refusal that carries no error", async () => {
    const refusal = mutated(answers["typeRefused"], (body: { error?: string }) => {
      delete body.error;
    });

    const surface = await run(new Map([["transcribe POST ", refusal]]), true);

    expect(surface.routes[0]).toMatchObject({
      state: "fail",
      pointer: "transcribe.schema.json#/$defs/error",
    });
  });

  it("fails when the server cannot be reached", async () => {
    const report = await probe(
      { urls: { "data-transcribe-url": "http://127.0.0.1:1/" }, writes: true },
      { transcribe: transcribeProbe },
    );

    const surface = report.surfaces.find((each) => each.name === "transcribe");
    expect(surface?.routes[0]).toMatchObject({ state: "fail" });
    expect(surface?.routes[0]?.reason).toContain("fetch failed");
  });

  it("fails a recorded body without text", async () => {
    const served = recordings();
    served.set(
      "transcribe POST ",
      mutated(served.get("transcribe POST "), (body: { text?: string }) => {
        delete body.text;
      }),
    );

    const surface = await run(served, true);

    expect(surface.state).toBe("fail");
    expect(surface.routes[0]).toMatchObject({
      state: "fail",
      pointer: "transcribe.schema.json#/$defs/transcript",
    });
    expect(surface.routes[0]?.errors.join(" ")).toContain("text");
  });
});
