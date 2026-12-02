import { describe, expect, it } from "vitest";
import { renderConnectorProvenance } from "../src/ui/progress/connector_provenance.js";
import recorded from "./fixtures/connectors.json";

const TEMPLATE = "{name} at {host}";
const CONNECTOR = recorded.toolCallStart.metadata.connector;

function text(metadata: unknown): string | null {
  return renderConnectorProvenance(metadata, TEMPLATE)?.textContent ?? null;
}

describe("renderConnectorProvenance", () => {
  it("reads a tool call's start and an approval's interrupt the same way", () => {
    const [interrupt] = recorded.approvalFinished.outcome.interrupts;
    const line = renderConnectorProvenance(recorded.toolCallStart.metadata, TEMPLATE);
    expect(line?.textContent).toBe("Linear at mcp.linear.app");
    expect(line?.getAttribute("part")).toBe("connector-provenance");
    expect(line?.getAttribute("data-connector-id")).toBe(CONNECTOR.id);
    expect(text(interrupt?.metadata)).toBe("Linear at mcp.linear.app");
  });

  it("ignores keys beyond the three, such as a later server's editable", () => {
    expect(text({ connector: { ...CONNECTOR, editable: true, sharedCredential: false } })).toBe(
      "Linear at mcp.linear.app",
    );
  });

  it.each([
    ["no metadata", undefined],
    ["null metadata", null],
    ["metadata that is a string", "connector"],
    ["no connector", { kind: "approval" }],
    ["a null connector", { connector: null }],
    ["a connector that is a string", { connector: "Linear" }],
    ["no id", { connector: { ...CONNECTOR, id: 7 } }],
    ["no name", { connector: { ...CONNECTOR, name: undefined } }],
    ["no host", { connector: { ...CONNECTOR, host: null } }],
  ])("draws nothing for %s", (_, metadata) => {
    expect(renderConnectorProvenance(metadata, TEMPLATE)).toBeNull();
  });
});
