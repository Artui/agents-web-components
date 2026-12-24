import { describe, expect, it } from "vitest";
import { fillAskedArguments } from "../src/ui/interrupts/fill_asked_arguments.js";
import { DEFAULT_UI_STRINGS } from "../src/ui/ui_strings.js";

/** Draw a call of a tool in `body`, as a card that asks does. */
function fill(body: HTMLElement, args: Record<string, unknown>): HTMLButtonElement | null {
  return fillAskedArguments(body, DEFAULT_UI_STRINGS, { toolName: "x", args, rawPart: "raw" });
}

/** The one value of a call of `{ value: text }`, as the list shows it. */
function listed(text: string): string | null | undefined {
  const body = document.createElement("div");
  fill(body, { value: text });
  return body.querySelector("dd")?.textContent;
}

describe("fillAskedArguments and control characters", () => {
  it("leaves a tab, a line feed and a Windows line break as they are", () => {
    expect(listed("a\tb\nc\r\nd")).toBe("a\tb\nc\r\nd");
  });

  it("spells out a return that no line feed follows", () => {
    expect(listed("a\rb")).toBe(String.raw`a\u000db`);
    expect(listed("a\r\r\nb\r")).toBe("a\\u000d\r\nb\\u000d");
  });

  it.each([
    ["a NUL", "\u0000", String.raw`\u0000`],
    ["a backspace", "\u0008", String.raw`\u0008`],
    ["an escape", "\u001b", String.raw`\u001b`],
    ["DEL", "\u007f", String.raw`\u007f`],
    ["a C1 control", "\u009b", String.raw`\u009b`],
  ])("spells out %s", (_, control, written) => {
    expect(listed(`ab${control}cd`)).toBe(`ab${written}cd`);
  });

  it("spells them out in the exact text too, which still parses to the call", () => {
    const body = document.createElement("div");
    const args = { "to\u007f": "a\u009bb" };
    fill(body, args)?.click();
    expect(body.textContent).toContain(String.raw`"to\u007f": "a\u009bb"`);
    expect(JSON.parse(body.textContent ?? "")).toEqual(args);
  });

  it("lists what the JSON of the call holds, where a value is not plain data", () => {
    const body = document.createElement("div");
    const args = {
      amount: new Number(100000),
      flag: new Boolean(false),
      when: new Date(0),
      limit: Number.POSITIVE_INFINITY,
    };
    fill(body, args);
    expect([...body.querySelectorAll("dd")].map((cell) => cell.textContent)).toEqual([
      "100000",
      "No",
      "1970-01-01T00:00:00.000Z",
      "None",
    ]);
  });
});
