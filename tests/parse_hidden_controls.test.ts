import { describe, expect, it } from "vitest";
import { HEADER_CONTROLS } from "../src/constants.js";
import { parseHiddenControls } from "../src/ui/shell/parse_hidden_controls.js";

describe("parseHiddenControls", () => {
  it.each([null, "", "  "])("names nothing for %j", (value) => {
    expect(parseHiddenControls(value)).toEqual({ controls: [], unknown: [] });
  });

  it("reads names apart by spaces, commas or both, each once", () => {
    expect(parseHiddenControls("new history, collapse,new\n theme").controls).toEqual([
      "history",
      "new",
      "theme",
      "collapse",
    ]);
  });

  it("reads every name there is", () => {
    expect(parseHiddenControls(HEADER_CONTROLS.join(" "))).toEqual({
      controls: HEADER_CONTROLS,
      unknown: [],
    });
  });

  it("keeps apart the words that name no control, the More button among them", () => {
    expect(parseHiddenControls("more history History")).toEqual({
      controls: ["history"],
      unknown: ["more", "History"],
    });
  });
});
