import { describe, expect, it } from "vitest";
import { readActivity } from "../src/mcp_apps/read_activity.js";

const BASE = { resourceUri: "ui://w/v.html", toolInput: { city: "Oslo" }, result: { content: [] } };

describe("readActivity", () => {
  it("reads pydantic-ai's content, server ids included", () => {
    expect(readActivity({ ...BASE, serverId: "w", serverHash: "w" })).toEqual({
      ...BASE,
      serverId: "w",
      serverHash: "w",
    });
  });

  it("leaves out a server id that is absent, empty or not a string", () => {
    expect(readActivity(BASE)).toEqual(BASE);
    expect(readActivity({ ...BASE, serverId: "" })).toEqual(BASE);
    expect(readActivity({ ...BASE, serverId: 7, serverHash: 7 })).toEqual(BASE);
  });

  it.each([
    ["null", null],
    ["an array", []],
    ["no resource URI", { ...BASE, resourceUri: undefined }],
    ["no tool input", { ...BASE, toolInput: null }],
    ["an array tool input", { ...BASE, toolInput: [] }],
    ["an array result", { ...BASE, result: [] }],
    ["a result that is not an object", { ...BASE, result: "done" }],
  ])("refuses %s", (_name, content) => {
    expect(readActivity(content)).toBeNull();
  });
});

describe("readActivity on a stamped connector view", () => {
  const connector = { id: "7", name: "Linear", host: "mcp.linear.app", editable: false };

  it("keeps the connector and the string connectDomains", () => {
    const stamped = {
      ...BASE,
      serverId: "connector-7",
      connector: { ...connector, sharedCredential: true },
      connectDomains: ["https://api.linear.app", 7, null],
    };
    expect(readActivity(stamped)).toEqual({
      ...BASE,
      serverId: "connector-7",
      connector,
      connectDomains: ["https://api.linear.app"],
    });
  });

  it("reads editable only as true", () => {
    const own = readActivity({
      ...BASE,
      connector: { ...connector, editable: true },
      connectDomains: [],
    });
    const odd = readActivity({
      ...BASE,
      connector: { ...connector, editable: "yes" },
      connectDomains: [],
    });
    expect(own?.connector?.editable).toBe(true);
    expect(odd?.connector?.editable).toBe(false);
  });

  it.each([
    ["no connectDomains", { connector }],
    ["connectDomains not a list", { connector, connectDomains: "x" }],
    ["a connector that is not an object", { connector: "Linear", connectDomains: [] }],
    ["a connector without an id", { connector: { ...connector, id: 7 }, connectDomains: [] }],
    ["a connector without a name", { connector: { ...connector, name: null }, connectDomains: [] }],
    ["a connector without a host", { connector: { ...connector, host: 1 }, connectDomains: [] }],
  ])("drops a stamp with %s", (_name, extra) => {
    expect(readActivity({ ...BASE, ...extra })).toEqual(BASE);
  });
});
