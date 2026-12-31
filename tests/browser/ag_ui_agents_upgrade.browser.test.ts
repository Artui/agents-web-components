import { afterEach, describe, expect, it, vi } from "vitest";
import { AgUiAgents } from "../../src/agents/ag_ui_agents.js";

/**
 * A browser upgrading an element already on the page reports its attributes as changed, connected
 * already, and only then connects it. happy-dom says nothing of that order, so it is counted here.
 */

const DIRECTORY = "/agents/";
const INBOX = "/inbox/";

let tags = 0;

/** A tag no class holds yet, so that each test upgrades its own element. */
function freshTag(): string {
  tags += 1;
  return `upgraded-agents-${tags}`;
}

function define(tag: string): void {
  customElements.define(tag, class extends AgUiAgents {});
}

/** The URLs fetched, in order, each answered with an empty list. */
function fetched(): string[] {
  const urls: string[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    urls.push(String(url));
    return Response.json({ agents: [], threads: [] });
  });
  return urls;
}

function reads(urls: readonly string[], url: string): number {
  return urls.filter((asked) => asked === url).length;
}

/** Long enough for the inbox watch, which first looks on a timer, to have looked. */
async function settled(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 30));
}

function markup(tag: string, attributes = ""): string {
  return `<${tag} data-agents-url="${DIRECTORY}" ${attributes}></${tag}>`;
}

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe("<ag-ui-agents> reading its directory", () => {
  it("asks once when the class is defined over its tag", async () => {
    const urls = fetched();
    const tag = freshTag();
    document.body.innerHTML = markup(tag);
    define(tag);
    await settled();

    expect(reads(urls, DIRECTORY)).toBe(1);
  });

  it("asks once for markup written into the page after the class", async () => {
    const urls = fetched();
    const tag = freshTag();
    define(tag);
    document.body.innerHTML = markup(tag);
    await settled();

    expect(reads(urls, DIRECTORY)).toBe(1);
  });

  it.each(["poll", "stream"])(
    "reads directory and inbox once each on an upgrade with every attribute, by %s",
    async (transport) => {
      const urls = fetched();
      const tag = freshTag();
      document.body.innerHTML = markup(
        tag,
        `agent="echo" data-inbox-url="${INBOX}" data-inbox-transport="${transport}"`,
      );
      define(tag);
      await settled();

      expect(reads(urls, DIRECTORY)).toBe(1);
      expect(reads(urls, INBOX)).toBe(1);
    },
  );

  it("asks once for one made by script and then attached", async () => {
    const urls = fetched();
    const tag = freshTag();
    define(tag);
    const el = document.createElement(tag);
    el.setAttribute("data-agents-url", DIRECTORY);
    await settled();
    expect(urls).toEqual([]);
    document.body.append(el);
    await settled();

    expect(reads(urls, DIRECTORY)).toBe(1);
  });

  it("asks once per new URL on the page, and afresh once back on it", async () => {
    const urls = fetched();
    const tag = freshTag();
    document.body.innerHTML = markup(tag);
    define(tag);
    const el = document.querySelector(tag) as AgUiAgents;
    await settled();
    urls.length = 0;
    el.setAttribute("data-agents-url", "/others/");
    await settled();
    expect(urls).toEqual(["/others/"]);

    el.remove();
    el.setAttribute("data-agents-url", DIRECTORY);
    await settled();
    expect(urls).toEqual(["/others/"]);
    document.body.append(el);
    await settled();
    expect(urls).toEqual(["/others/", DIRECTORY]);
  });
});
