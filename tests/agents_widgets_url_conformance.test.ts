// @vitest-environment node
/** The conformance kit on a directory whose entries do and do not name their saved widgets. */
import { afterEach, describe, expect, it } from "vitest";
import { agentsProbe } from "../src/conformance/probes/agents.js";
import { probe } from "../src/conformance/run_probe.js";
import {
  djangoAgUiRecordings,
  goServicesRecordings,
  mutated,
  type Recorded,
  type Replay,
  startReplay,
} from "./conformance/replay_server.js";

const DIRECTORY = "agents GET ";

type Directory = { agents: Record<string, unknown>[] };

let replay: Replay | undefined;

afterEach(async () => {
  await replay?.close();
  replay = undefined;
});

async function check(directory: Recorded) {
  replay = await startReplay(new Map([[DIRECTORY, directory]]));
  const report = await probe(
    { urls: replay.urls, params: replay.params, writes: false },
    { agents: agentsProbe },
  );
  const surface = report.surfaces.find((each) => each.name === "agents");
  return { state: surface?.state, errors: surface?.routes.flatMap((route) => route.errors) ?? [] };
}

/** `recorded` with `widgets_url` as `value` in its first entry, and out of the others. */
function withWidgets(recorded: Recorded | undefined, value: unknown): Recorded {
  return mutated(recorded, (body: Directory) => {
    for (const [index, entry] of body.agents.entries()) {
      delete entry["widgets_url"];
      if (index === 0) {
        entry["widgets_url"] = value;
      }
    }
  });
}

function without(recorded: Recorded | undefined): Recorded {
  return mutated(recorded, (body: Directory) => {
    for (const entry of body.agents) {
      delete entry["widgets_url"];
    }
  });
}

describe.each([
  ["django-ag-ui", djangoAgUiRecordings().get(DIRECTORY)],
  ["go-services", goServicesRecordings().get(DIRECTORY)],
])("the agents surface of %s, with and without widgets_url", (_, recorded) => {
  it("passes a directory without the key", async () => {
    expect(await check(without(recorded))).toEqual({ state: "pass", errors: [] });
  });

  it.each(["/agent/widgets/", null])(
    "passes a directory where one entry says %s",
    async (value) => {
      expect(await check(withWidgets(recorded, value))).toEqual({ state: "pass", errors: [] });
    },
  );

  it("fails a directory where it is neither a URL nor null", async () => {
    const { state, errors } = await check(withWidgets(recorded, 5));

    expect(state).toBe("fail");
    expect(errors.join(" ")).toContain("/agents/0/widgets_url");
  });
});
