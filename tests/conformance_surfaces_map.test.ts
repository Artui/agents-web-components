// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest";
import {
  djangoAgUiRecordings,
  goServicesRecordings,
  type Replay,
  routeMap,
  startReplay,
} from "./conformance/replay_server.js";

const MAP = routeMap();

let replay: Replay | undefined;

afterEach(async () => {
  await replay?.close();
  replay = undefined;
});

function fill(path: string): string {
  return path.replace(/\{([a-z]+)\}/g, (_, name: string) => `${name}-1`);
}

describe("the replay server", () => {
  it("answers each django-ag-ui recording at its route in the map", async () => {
    const recordings = djangoAgUiRecordings();
    replay = await startReplay(recordings);
    for (const [key, recorded] of recordings) {
      const [name = "", method = "", ...rest] = key.split(" ");
      const surface = MAP.surfaces[name];
      expect(surface, key).toBeDefined();
      const gate = replay.urls[surface?.gate ?? ""];
      const url = new URL(fill(rest.join(" ")), gate);
      const response = await fetch(url, { method });
      expect(response.status, key).toBe(recorded.status);
    }
    expect(replay.requests.length).toBe(recordings.size);
  });

  it("answers 404 where nothing is recorded, and serves a body set while it runs", async () => {
    replay = await startReplay(goServicesRecordings());
    expect(Object.keys(replay.urls).sort()).toEqual(["data-agents-url", "data-inbox-url"]);
    const agents = replay.urls["data-agents-url"] ?? "";
    expect((await fetch(`${replay.url}/agent/threads/`)).status).toBe(404);
    replay.set("agents GET ", { status: 200, body: { agents: [] } });
    expect(await (await fetch(agents)).json()).toEqual({ agents: [] });
    replay.set("agents GET ", undefined);
    expect(await (await fetch(agents)).json()).toEqual({ error: "not recorded" });
  });
});
