import { expect, it } from "vitest";
import { CONNECTORS_TAG, defineConnectors } from "../src/connectors.js";

it("refuses to register over another class that holds the tag", () => {
  customElements.define(CONNECTORS_TAG, class extends HTMLElement {});
  expect(() => defineConnectors()).toThrow(
    `<${CONNECTORS_TAG}> is already defined by another class`,
  );
});
