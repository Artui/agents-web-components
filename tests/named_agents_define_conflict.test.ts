import { expect, it } from "vitest";
import { defineNamedAgents, NAMED_AGENTS_TAG } from "../src/named_agents.js";

it("refuses to register over another class that holds the tag", () => {
  customElements.define(NAMED_AGENTS_TAG, class extends HTMLElement {});
  expect(() => defineNamedAgents()).toThrow(
    `<${NAMED_AGENTS_TAG}> is already defined by another class`,
  );
});
