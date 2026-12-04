import { describe, expect, it } from "vitest";
import { viewCsp } from "../src/mcp_apps/view_csp.js";

function directives(policy: string): Record<string, string> {
  return Object.fromEntries(
    policy.split("; ").map((part) => {
      const [name = "", ...sources] = part.split(" ");
      return [name, sources.join(" ")];
    }),
  );
}

describe("viewCsp", () => {
  it.each([[undefined], [null], ["default-src *"], [{}]])(
    "is the specification's restrictive default when the view declares %j",
    (declared) => {
      expect(directives(viewCsp(declared).policy)).toEqual({
        "default-src": "'none'",
        "script-src": "'self' 'unsafe-inline'",
        "style-src": "'self' 'unsafe-inline'",
        "img-src": "'self' data:",
        "font-src": "'self' data:",
        "media-src": "'self' data:",
        "connect-src": "'none'",
        "frame-src": "'none'",
        "base-uri": "'self'",
        "object-src": "'none'",
      });
    },
  );

  it("adds each declared list to the directives it governs", () => {
    const csp = viewCsp({
      connectDomains: ["https://api.example"],
      resourceDomains: ["https://cdn.example"],
      frameDomains: ["https://maps.example"],
      baseUriDomains: ["https://base.example"],
    });

    expect(directives(csp.policy)).toMatchObject({
      "script-src": "'self' 'unsafe-inline' https://cdn.example",
      "style-src": "'self' 'unsafe-inline' https://cdn.example",
      "img-src": "'self' data: https://cdn.example",
      "font-src": "'self' data: https://cdn.example",
      "media-src": "'self' data: https://cdn.example",
      "connect-src": "https://api.example",
      "frame-src": "https://maps.example",
      "base-uri": "https://base.example",
      "object-src": "'none'",
    });
  });

  it.each([
    ["whitespace", "https://a.example https://evil.example"],
    ["a tab", "https://a.example\thttps://evil.example"],
    ["a semicolon", "https://a.example; script-src *"],
    ["a quote", "'unsafe-eval'"],
    ["a double quote", 'https://a.example"'],
    ["a comma", "https://a.example,https://evil.example"],
    ["nothing", ""],
  ])("drops a domain holding %s and keeps the rest", (_name, unsafe) => {
    const csp = viewCsp({ connectDomains: ["https://ok.example", unsafe, 7] });

    expect(csp.domains.connectDomains).toEqual(["https://ok.example"]);
    expect(directives(csp.policy)["connect-src"]).toBe("https://ok.example");
  });

  it("ignores a list that is not an array", () => {
    expect(viewCsp({ resourceDomains: "https://cdn.example" }).domains.resourceDomains).toEqual([]);
  });
});

describe("viewCsp for a connector's view", () => {
  const HOST = "https://app.example.com";

  it("keeps only the declared connectDomains the host allows, and names the rest", () => {
    const csp = viewCsp(
      {
        connectDomains: [
          "https://api.linear.app",
          "https://evil.example",
          "https://cdn.linear.app",
        ],
      },
      { connectDomains: ["https://api.linear.app", "https://other.example"], hostOrigin: HOST },
    );
    expect(csp.domains.connectDomains).toEqual(["https://api.linear.app"]);
    expect(csp.refusedConnectDomains).toEqual(["https://evil.example", "https://cdn.linear.app"]);
    expect(directives(csp.policy)["connect-src"]).toBe("https://api.linear.app");
  });

  it("connects nowhere when the host allows nothing", () => {
    const csp = viewCsp(
      { connectDomains: ["https://api.linear.app"] },
      { connectDomains: [], hostOrigin: HOST },
    );
    expect(csp.domains.connectDomains).toEqual([]);
    expect(directives(csp.policy)["connect-src"]).toBe("'none'");
    expect(csp.refusedConnectDomains).toEqual(["https://api.linear.app"]);
  });

  it("strips the host's own origin from every list, in every spelling that reaches it", () => {
    const own = [
      "https://app.example.com",
      "app.example.com",
      "HTTPS://APP.EXAMPLE.COM",
      "APP.EXAMPLE.COM",
      "https://",
      "http://app.example.com:8443",
      "app.example.com:443",
      "*.example.com",
      "https://*.example.com",
      "*",
      "https:",
    ];
    const kept = [
      "weird:host:x",
      "https://cdn.example.org",
      "https://example.com.evil.org",
      "https://xapp.example.com",
    ];
    const declared = {
      connectDomains: [...own, ...kept],
      resourceDomains: [...own, ...kept],
      frameDomains: [...own, ...kept],
      baseUriDomains: [...own, ...kept],
    };
    const csp = viewCsp(declared, { connectDomains: [...own, ...kept], hostOrigin: HOST });
    expect(csp.domains).toEqual({
      connectDomains: kept,
      resourceDomains: kept,
      frameDomains: kept,
      baseUriDomains: kept,
    });
    expect(csp.refusedConnectDomains).toEqual(own);
  });

  it("names no refused domain when only another list reached the host", () => {
    const csp = viewCsp(
      { connectDomains: ["https://api.linear.app"], resourceDomains: ["https://app.example.com"] },
      { connectDomains: ["https://api.linear.app"], hostOrigin: HOST },
    );
    expect(csp.domains.resourceDomains).toEqual([]);
    expect(csp.refusedConnectDomains).toEqual([]);
  });

  it("ignores the view's domain field", () => {
    const csp = viewCsp(
      { domain: "https://linear.example", connectDomains: [] },
      { connectDomains: [], hostOrigin: HOST },
    );
    expect(csp.policy).not.toContain("linear.example");
  });

  it("leaves a first-party view's lists as declared, the host's origin included", () => {
    const csp = viewCsp({ connectDomains: [HOST, "https://api.example.org"] });
    expect(csp.domains.connectDomains).toEqual([HOST, "https://api.example.org"]);
    expect(csp.refusedConnectDomains).toEqual([]);
  });
});
