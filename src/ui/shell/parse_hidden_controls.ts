import { HEADER_CONTROLS, type HeaderControl } from "../../constants.js";

/** What a `data-hidden-controls` value names. */
export interface HiddenControls {
  readonly controls: readonly HeaderControl[];
  /** The words that name no control, for the warning. */
  readonly unknown: readonly string[];
}

/** Read `data-hidden-controls`: names apart by spaces, commas or both. */
export function parseHiddenControls(value: string | null): HiddenControls {
  const words = new Set((value ?? "").split(/[\s,]+/).filter((word) => word !== ""));
  return {
    controls: HEADER_CONTROLS.filter((name) => words.has(name)),
    unknown: [...words].filter((word) => !HEADER_CONTROLS.some((name) => name === word)),
  };
}
