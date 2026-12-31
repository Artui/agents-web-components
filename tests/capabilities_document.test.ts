import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readCapabilitiesDocument } from "../src/core/capabilities_document.js";

function reply(body: unknown, status = 200): (url: string) => Promise<Response> {
  return async () => new Response(JSON.stringify(body), { status });
}

const NOT_APPLIED = "so every optional surface is hidden";

describe("readCapabilitiesDocument", () => {
  it("reads a current document with no problem", async () => {
    const body = { contractVersion: 1, surfaces: ["tools", "runs"], extra: { k: 1 } };
    const read = await readCapabilitiesDocument("/doc", reply(body));

    expect(read.document).toEqual(body);
    expect([...read.surfaces]).toEqual(["tools", "runs"]);
    expect(read.problem).toBeNull();
  });

  it("requests the url it was given", async () => {
    const seen: string[] = [];
    await readCapabilitiesDocument("/the/doc", async (url) => {
      seen.push(url);
      return new Response("{}");
    });
    expect(seen).toEqual(["/the/doc"]);
  });

  it("accepts a contractVersion above the chat's without a problem", async () => {
    const read = await readCapabilitiesDocument(
      "/d",
      reply({ contractVersion: 2, surfaces: ["a"] }),
    );
    expect(read.problem).toBeNull();
    expect([...read.surfaces]).toEqual(["a"]);
  });

  it("keeps only string surface names", async () => {
    const read = await readCapabilitiesDocument(
      "/d",
      reply({ contractVersion: 1, surfaces: [1, null, "tools", { a: 1 }, ["x"]] }),
    );
    expect([...read.surfaces]).toEqual(["tools"]);
  });

  it("reads a non-2xx answer as level 0 and names the status", async () => {
    const read = await readCapabilitiesDocument("/d", reply({ surfaces: ["tools"] }, 404));
    expect(read.document).toBeNull();
    expect(read.surfaces.size).toBe(0);
    expect(read.problem).toBe(`answered 404, ${NOT_APPLIED}`);
    expect(read.status).toBe(404);
  });

  it("reads a rejected request as level 0, with no status", async () => {
    const read = await readCapabilitiesDocument("/d", () => Promise.reject(new TypeError("x")));
    expect(read.document).toBeNull();
    expect(read.status).toBe(0);
    expect(read.problem).toBe(`could not be read as JSON, ${NOT_APPLIED}`);
  });

  it("reads a body that is not JSON as level 0", async () => {
    const read = await readCapabilitiesDocument("/d", async () => new Response("<html>"));
    expect(read.problem).toBe(`could not be read as JSON, ${NOT_APPLIED}`);
  });

  it.each([
    ["null", null],
    ["an array", ["tools"]],
    ["an array of surfaces object-like", [{ surfaces: ["tools"] }]],
    ["a string", "tools"],
    ["a number", 1],
  ])("reads %s as level 0 without throwing", async (_name, body) => {
    const read = await readCapabilitiesDocument("/d", reply(body));
    expect(read.document).toBeNull();
    expect(read.surfaces.size).toBe(0);
    expect(read.problem).toBe(`is not a JSON object, ${NOT_APPLIED}`);
  });

  it("keeps the document but hides every surface when the list is missing", async () => {
    const read = await readCapabilitiesDocument("/d", reply({ contractVersion: 1 }));
    expect(read.document).toEqual({ contractVersion: 1 });
    expect(read.surfaces.size).toBe(0);
    expect(read.problem).toBe("declares no surfaces list, so every optional surface is hidden");
  });

  it.each([
    ["a string", "tools"],
    ["an object", { tools: true }],
    ["null", null],
  ])("treats surfaces as %s as no list", async (_name, surfaces) => {
    const read = await readCapabilitiesDocument("/d", reply({ contractVersion: 1, surfaces }));
    expect(read.surfaces.size).toBe(0);
    expect(read.problem).toContain("declares no surfaces list");
  });

  it.each([
    [0, "0"],
    [-1, "-1"],
    [1.5, "1.5"],
    ["1", '"1"'],
    [null, "null"],
  ])("names contractVersion %j below the chat's", async (version, shown) => {
    const read = await readCapabilitiesDocument(
      "/d",
      reply({ contractVersion: version, surfaces: ["a"] }),
    );
    expect(read.problem).toBe(`declares contractVersion ${shown}, below 1`);
    expect([...read.surfaces]).toEqual(["a"]);
  });

  it("names a missing contractVersion as none", async () => {
    const read = await readCapabilitiesDocument("/d", reply({ surfaces: [] }));
    expect(read.problem).toBe("declares contractVersion (none), below 1");
  });

  it("joins both problems with a semicolon", async () => {
    const read = await readCapabilitiesDocument("/d", reply({}));
    expect(read.problem).toBe(
      "declares no surfaces list, so every optional surface is hidden; declares contractVersion (none), below 1",
    );
  });

  describe("against the clock", () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it("fails a read whose body never ends, ten seconds from the request", async () => {
      const read = readCapabilitiesDocument("/d", async () =>
        Object.assign(new Response(), { json: () => new Promise(() => {}) }),
      );
      await vi.advanceTimersByTimeAsync(10_000);
      expect(await read).toMatchObject({
        document: null,
        status: 0,
        problem: "did not answer within 10 seconds, so every optional surface is hidden",
      });
    });

    it("leaves no clock running after an answer, nor stops its request", async () => {
      let signal: AbortSignal | null | undefined;
      await readCapabilitiesDocument("/d", async (_, init) => {
        ({ signal } = init);
        return Response.json({ contractVersion: 1, surfaces: [] });
      });
      expect(vi.getTimerCount()).toBe(0);
      expect(signal?.aborted).toBe(false);
    });
  });
});
