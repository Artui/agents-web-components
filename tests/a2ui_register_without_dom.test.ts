// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { A2uiHost } from "../src/a2ui/a2ui_host.js";
import { registerA2ui } from "../src/a2ui.js";

/** A chat with what registering takes, and with `more` what saving takes too. */
function host(more: Partial<A2uiHost> = {}): A2uiHost {
  return {
    registerActivityRenderer: () => {},
    registerContext: () => () => {},
    run: () => Promise.resolve(true),
    ...more,
  };
}

const SAVING: Partial<A2uiHost> = {
  addEventListener: () => {},
  dispatchEvent: () => true,
  getAttribute: () => null,
  getCapabilities: () => Promise.resolve(undefined),
  request: () => Promise.reject(new Error("not asked")),
  running: false,
  threadId: null,
};

describe("registerA2ui without a DOM", () => {
  it.each([
    ["a chat that only draws", host()],
    ["a chat that can save", host(SAVING)],
  ])("registers %s and returns what stops the catalog", (_, chat) => {
    expect(typeof MutationObserver).toBe("undefined");
    expect(typeof Element).toBe("undefined");

    expect(registerA2ui(chat)).toBeTypeOf("function");
  });
});
