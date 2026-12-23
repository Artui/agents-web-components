import type { MentionTrigger } from "./mention_trigger.js";

/** One character that is no letter, digit or whitespace, nor the `/` that belongs to skills. */
const TRIGGER = /^[^\p{L}\p{Nd}\s/]$/u;

/**
 * The triggers in an untrusted answer. An entry that breaks a rule of the
 * contract, or repeats an earlier one's character or name, is dropped, and
 * anything but a list reads as none.
 */
export function parseMentionTriggers(value: unknown): readonly MentionTrigger[] {
  const kept: MentionTrigger[] = [];
  for (const entry of Array.isArray(value) ? value : []) {
    const { name, trigger, label } = Object(entry) as Record<string, unknown>;
    if (
      typeof name === "string" &&
      name !== "" &&
      typeof trigger === "string" &&
      TRIGGER.test(trigger) &&
      typeof label === "string" &&
      !kept.some((other) => other.name === name || other.trigger === trigger)
    ) {
      kept.push({ name, trigger, label });
    }
  }
  return kept;
}
