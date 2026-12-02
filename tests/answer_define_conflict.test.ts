import { expect, it } from "vitest";
import { defineAnswer } from "../src/answer/define_answer.js";
import { ANSWER_TAG } from "../src/constants.js";

it("refuses a tag another class already holds", () => {
  customElements.define(ANSWER_TAG, class extends HTMLElement {});
  expect(() => defineAnswer()).toThrow(`<${ANSWER_TAG}> is already defined by another class`);
});
