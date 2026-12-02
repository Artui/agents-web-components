import { describe, expect, it } from "vitest";
import { renderConnectorProvenance } from "../src/ui/progress/connector_provenance.js";
import recorded from "./fixtures/connectors.json";

const TEMPLATES = {
  connectorProvenance: "{name} at {host}, yours",
  connectorProvenanceShared: "{name} at {host}, shared",
};
const CONNECTOR = recorded.toolCallStart.metadata.connector;
const READ_ONLY = recorded.readOnly.toolCallStart.metadata.connector;

function text(metadata: unknown): string | null {
  return renderConnectorProvenance(metadata, TEMPLATES)?.textContent ?? null;
}

describe("renderConnectorProvenance", () => {
  it("reads a tool call's start and an approval's interrupt the same way", () => {
    const [interrupt] = recorded.approvalFinished.outcome.interrupts;
    const line = renderConnectorProvenance(recorded.toolCallStart.metadata, TEMPLATES);
    expect(line?.textContent).toBe("Linear at mcp.linear.app, yours");
    expect(line?.getAttribute("part")).toBe("connector-provenance");
    expect(line?.getAttribute("data-connector-id")).toBe(CONNECTOR.id);
    expect(text(interrupt?.metadata)).toBe("Linear at mcp.linear.app, yours");
  });

  it("calls a connector the caller may not edit shared, from the run alone", () => {
    const [interrupt] = recorded.readOnly.approvalFinished.outcome.interrupts;
    expect(READ_ONLY.editable).toBe(false);
    expect(text(recorded.readOnly.toolCallStart.metadata)).toBe(
      "Shared wiki at mcp.wiki.example, shared",
    );
    expect(text(interrupt?.metadata)).toBe("Shared wiki at mcp.wiki.example, shared");
  });

  it.each([
    ["no editable, as before 0.94.0", undefined],
    ["an editable that is not true", "true"],
  ])("says your connector only on editable true, not on %s", (_, editable) => {
    expect(text({ connector: { ...CONNECTOR, editable } })).toBe(
      "Linear at mcp.linear.app, shared",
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
    expect(renderConnectorProvenance(metadata, TEMPLATES)).toBeNull();
  });
});
