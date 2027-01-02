import { describe, expect, it } from "vitest";
import { agentLabel, type DrawnAgent } from "../src/ui/progress/agent_label.js";

const REPORTS: DrawnAgent = { handle: "weekly-report-7f3a", name: "Weekly report" };
const configuration = (): string => "assistant";

describe("agentLabel", () => {
  it.each([
    ["its name", REPORTS, "Weekly report"],
    ["its handle, with no name", { handle: "writer", name: null }, "writer"],
    ["its configuration, with neither", { handle: null, name: null }, "assistant"],
  ])("is %s", (_which, agent, label) => {
    expect(agentLabel(agent, [agent], configuration)).toBe(label);
  });

  it.each([
    ["shares its name", { handle: "weekly-report-b21c", name: "Weekly report" }],
    ["has its name for a bare handle", { handle: "Weekly report", name: null }],
  ])("puts the handle beside a name where another agent %s", (_which, other) => {
    expect(agentLabel(REPORTS, [REPORTS, other], configuration)).toBe(
      "Weekly report (weekly-report-7f3a)",
    );
  });

  it("leaves a bare handle as it is beside an agent of that name", () => {
    const bare = { handle: "Weekly report", name: null };
    expect(agentLabel(bare, [bare, REPORTS], configuration)).toBe("Weekly report");
  });

  it.each([
    ["the other is called something else", { handle: "writer", name: null }],
    ["the other has no handle to tell it apart", { handle: null, name: "Weekly report" }],
    ["the other is the same agent", { ...REPORTS }],
  ])("keeps the name alone where %s", (_which, other) => {
    expect(agentLabel(REPORTS, [REPORTS, other], configuration)).toBe("Weekly report");
  });

  it("keeps the name alone where it has no handle of its own to show", () => {
    const nameless = { handle: null, name: "Weekly report" };
    expect(agentLabel(nameless, [REPORTS], configuration)).toBe("Weekly report");
  });
});
