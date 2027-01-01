import { describe, expect, it } from "vitest";
import { SaveControl } from "../src/a2ui/save_control.js";
import { DEFAULT_WIDGET_STRINGS } from "../src/widget/widget_strings.js";

/** The label the save control really has, as a chat that renames nothing draws it. */
function saveLabel(): string {
  const control = new SaveControl({
    url: "/widgets/",
    threadId: "thread",
    messageId: "message",
    request: async () => new Response("{}"),
    strings: {},
    nextId: (prefix) => prefix,
    onSaved: () => {},
  });
  return control.element.querySelector("button")?.textContent ?? "";
}

describe("DEFAULT_WIDGET_STRINGS", () => {
  it("says on an empty list how a widget gets there, naming the save control by its label", () => {
    expect(saveLabel()).toBe("Save as a widget");
    expect(DEFAULT_WIDGET_STRINGS.noWidgets).toContain(`"${saveLabel()}"`);
  });

  it("says on an empty list of pinned widgets how one gets there, naming the button by its label", () => {
    expect(DEFAULT_WIDGET_STRINGS.noPinnedWidgets).toBe(
      `No pinned widgets yet. Use ${DEFAULT_WIDGET_STRINGS.pin} on a widget to keep it here.`,
    );
  });

  it("promises no save control, which a chat on the page may not offer", () => {
    expect(DEFAULT_WIDGET_STRINGS.noWidgets).toMatch(/^No widgets yet\. Where /);
  });
});
