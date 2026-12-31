/** Seconds the check takes in the scenarios that wait on a server's own run, as it prints them. */
export const SLOW = {
  "detached-runs": 65,
  "detached-queued-start": 25,
  "server-started-runs": 45,
  "server-started-runs-poll": 45,
};

/** About how many seconds the check takes in a scenario: its opening and Reset, then each Try twice. */
export const seconds = ({ slug, prompts }) => SLOW[slug] ?? 5 + 4 * prompts.length;

/**
 * The scenarios one part of a split check walks, in the page's order: `shard` is `2/3` for the
 * second of three, and undefined for all of them. Every scenario is in exactly one part.
 *
 * The parts take about as long as each other, because each scenario goes to the shortest part so
 * far, the longest first.
 */
export function scenarioShard(scenarios, shard) {
  if (shard === undefined) return scenarios;
  const [, part, parts] = (/^([1-9]\d*)\/([1-9]\d*)$/.exec(shard) ?? []).map(Number);
  if (part === undefined || part > parts) throw new Error(`SHARD=${shard} is not a part such as 1/3`);
  if (parts > scenarios.length) {
    throw new Error(`SHARD=${shard} splits ${scenarios.length} scenarios into more parts than there are`);
  }
  const loads = Array.from({ length: parts }, () => ({ seconds: 0, scenarios: new Set() }));
  for (const scenario of scenarios.toSorted((a, b) => seconds(b) - seconds(a))) {
    const shortest = loads.reduce((least, load) => (load.seconds < least.seconds ? load : least));
    shortest.seconds += seconds(scenario);
    shortest.scenarios.add(scenario);
  }
  return scenarios.filter((scenario) => loads[part - 1].scenarios.has(scenario));
}
