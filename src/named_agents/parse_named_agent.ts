import type { NamedAgent } from "./types.js";

const TEXTS = ["id", "handle", "name", "description", "instructions"] as const;
const STATES: readonly unknown[] = ["on", "paused", "off"];

/** Whether the value of each optional key is one this can read. */
const OPTIONAL: ReadonlyMap<string, (value: unknown) => boolean> = new Map([
  ["shownName", isText],
  ["pausedReason", isText],
  ["steward", isText],
  ["ownTools", (value) => Array.isArray(value) && value.every(isText)],
  ["canMention", isFlag],
  ["canWrite", isFlag],
  ["canSetLimits", isFlag],
  ["limits", isLimits],
]);

/**
 * A row of an untrusted answer, or `null` for one without what every row has. An optional key that
 * cannot be read counts as absent. Every other key is kept as it was sent, for the page.
 */
export function parseNamedAgent(raw: unknown): NamedAgent | null {
  const row = Object(raw) as Record<string, unknown>;
  if (!TEXTS.every((key) => isText(row[key])) || !STATES.includes(row["state"])) {
    return null;
  }
  const entries = Object.entries(row).filter(([key, value]) => OPTIONAL.get(key)?.(value) ?? true);
  return Object.fromEntries(entries) as unknown as NamedAgent;
}

function isText(value: unknown): boolean {
  return typeof value === "string";
}

function isFlag(value: unknown): boolean {
  return typeof value === "boolean";
}

function isLimits(value: unknown): boolean {
  const limits = Object(value) as Record<string, unknown>;
  return ["runUsd", "dayUsd"].every((key) => limits[key] === null || isText(limits[key]));
}
