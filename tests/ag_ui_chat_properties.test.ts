/**
 * React 19 assigns the property of a custom element where it has one, and `undefined` when the
 * prop goes away: each attribute-backed setter of `<ag-ui-chat>` takes its attribute off then.
 */
import { describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG, TOGGLE_EVENT } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";

defineChat();

const chat = (): AgUiChat => document.createElement(ELEMENT_TAG) as AgUiChat;

describe("<ag-ui-chat> properties taken away", () => {
  it.each([
    ["endpoint", "endpoint", "/agent/", ""],
    ["userKey", "user-key", "ada", ""],
    ["userName", "user-name", "Ada", ""],
    ["credentials", "credentials", "include", null],
    ["toolDisplay", "data-tool-display", "full", "grouped"],
    ["toolGroupDisplay", "data-tool-group-display", "full", "compact"],
    ["starters", "data-starters", ["Help"], []],
    ["detachRuns", "data-detach-runs", true, false],
    ["retryUnauthorized", "data-retry-unauthorized", true, false],
    ["retryUnauthorizedRun", "data-retry-unauthorized-run", true, false],
  ] as const)("%s removes %s", (property, attribute, value, unset) => {
    const el = chat();

    for (const taken of [undefined, null]) {
      Object.assign(el, { [property]: value });
      expect(el.hasAttribute(attribute)).toBe(true);

      Object.assign(el, { [property]: taken });
      expect(el.hasAttribute(attribute)).toBe(false);
      expect(el[property]).toEqual(unset);

      // Taken away twice, it stays away.
      Object.assign(el, { [property]: taken });
      expect(el.hasAttribute(attribute)).toBe(false);
    }
  });

  it("collapsed expands, and says so as a boolean", () => {
    const el = chat();
    document.body.append(el);
    const toggled = vi.fn();
    el.addEventListener(TOGGLE_EVENT, (event) => toggled((event as CustomEvent).detail));
    el.collapsed = true;

    Object.assign(el, { collapsed: undefined });

    expect(el.hasAttribute("collapsed")).toBe(false);
    expect(el.collapsed).toBe(false);
    expect(toggled.mock.lastCall).toEqual([{ collapsed: false }]);
    el.remove();
  });
});
