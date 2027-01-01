import { describe, expect, it } from "vitest";
import { DEFAULT_CONNECTORS_STRINGS } from "../src/connectors/connectors_strings.js";

describe("DEFAULT_CONNECTORS_STRINGS", () => {
  it("says on an empty list what a connector is for, without the protocol's name", () => {
    expect(DEFAULT_CONNECTORS_STRINGS.connectorNoneBody).toBe(
      "Let the agent use another tool your team has, such as your issue tracker or wiki. You choose what it may do there.",
    );
    expect(DEFAULT_CONNECTORS_STRINGS.connectorNoneBody).not.toContain("MCP");
  });

  it("still names the protocol to the person who fills in the address", () => {
    expect(DEFAULT_CONNECTORS_STRINGS.connectorUrlHint).toContain("MCP server");
  });
});
