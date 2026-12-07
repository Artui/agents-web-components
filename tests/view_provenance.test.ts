import { describe, expect, it } from "vitest";
import { renderViewProvenance } from "../src/mcp_apps/view_provenance.js";
import { DEFAULT_UI_STRINGS } from "../src/ui/ui_strings.js";
import recorded from "./fixtures/connector_views.json" with { type: "json" };

const CONNECTOR = recorded.stampedActivity.content.connector;
const SHARED = recorded.stampedActivityShared.content.connector;

describe("renderViewProvenance", () => {
  it("names the caller's own connector, and the refused domains under it, as text", () => {
    const box = renderViewProvenance(
      { ...CONNECTOR, editable: true },
      ["https://evil.example", "<b>x</b>"],
      DEFAULT_UI_STRINGS,
    );

    expect(box.getAttribute("part")).toBe("mcp-app-provenance");
    expect(box.firstElementChild?.textContent).toBe(
      `View from ${CONNECTOR.name} (${CONNECTOR.host}), your connector`,
    );
    const refused = box.querySelector("[part='mcp-app-refused']");
    expect(refused?.textContent).toBe(
      "This view asked to connect to https://evil.example, <b>x</b>; not allowed here.",
    );
    expect(box.querySelector("b")).toBeNull();
  });

  it("calls a connector the caller may not edit shared, and adds no line when nothing was refused", () => {
    const box = renderViewProvenance({ ...SHARED, editable: false }, [], DEFAULT_UI_STRINGS);

    expect(box.textContent).toBe(`View from ${SHARED.name} (${SHARED.host}), a shared connector`);
    expect(box.childElementCount).toBe(1);
  });
});
