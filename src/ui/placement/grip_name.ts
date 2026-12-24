/**
 * Which edges a grip drags. An axis left out is an axis the grip does not
 * move: the left-edge grip is `{ x: "left" }`, the top-right corner is
 * `{ x: "right", y: "top" }`.
 */
export interface ResizeGrip {
  readonly x?: "left" | "right";
  readonly y?: "top" | "bottom";
}

/** The hyphenated name of a grip, for its class and part. */
export function gripName(grip: ResizeGrip): string {
  return [grip.y, grip.x].filter((side) => side !== undefined).join("-");
}
