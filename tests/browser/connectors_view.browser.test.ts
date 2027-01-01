import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cdp } from "vitest/browser";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import recorded from "../fixtures/connectors.json";

/**
 * The connectors panel's sign-in waiting screen in Chromium: what is drawn, where focus is and what
 * the browser's own accessibility tree holds once a line says the sign-in is not under way.
 */

const { created, firstTest } = recorded.answers;
const HEADING = "Waiting for Linear";
const SENTENCE =
  "Sign in and allow access in the window that opened. This panel carries on by itself when you are done.";
const BLOCKED = "The sign-in window did not open. Allow pop-ups for this page, then Open again.";
const CLOSED =
  "The sign-in window seems to be closed. If it is still open, finish signing in there. If not, Open again, or cancel.";

/** One node of Chromium's accessibility tree, as far as it is read here. */
interface AxNode {
  readonly ignored: boolean;
  readonly role?: { readonly value: string };
  readonly name?: { readonly value: string };
}

/** What a screen reader can reach in this document, as `role name` lines. */
async function accessible(): Promise<string[]> {
  const session = cdp() as unknown as {
    send(method: string, params?: object): Promise<unknown>;
  };
  interface Frames {
    readonly frame: { readonly id: string; readonly url: string };
    readonly childFrames?: readonly Frames[];
  }
  const { frameTree } = (await session.send("Page.getFrameTree")) as { frameTree: Frames };
  const flat = (tree: Frames): Frames["frame"][] => [
    tree.frame,
    ...(tree.childFrames ?? []).flatMap(flat),
  ];
  const own = flat(frameTree).find((frame) => frame.url === location.href);
  const { nodes } = (await session.send("Accessibility.getFullAXTree", {
    frameId: own?.id,
  })) as { nodes: AxNode[] };
  return nodes
    .filter((node) => !node.ignored)
    .map((node) => `${node.role?.value} ${node.name?.value ?? ""}`);
}

let popup: { closed: boolean } | null;
let chat: AgUiChat;

function root(): ShadowRoot {
  return chat.shadowRoot as ShadowRoot;
}

function button(label: string): HTMLButtonElement {
  const found = [...root().querySelectorAll("button")].find((one) => one.textContent === label);
  return found as HTMLButtonElement;
}

function shown(): string[] {
  return [".connector-wait h3", ".connector-wait h3 + p"].map(
    (selector) => getComputedStyle(root().querySelector(selector) as Element).display,
  );
}

/** Press Connect on the list's one row, which leaves the waiting screen. */
async function connect(): Promise<void> {
  chat = document.createElement(ELEMENT_TAG) as AgUiChat;
  chat.setAttribute("endpoint", "/agent/");
  chat.setAttribute("placement", "floating");
  chat.setAttribute("data-start-open", "");
  chat.setAttribute("data-connectors-url", "/c/");
  chat.style.setProperty("--ag-ui-width", "240px");
  document.body.append(chat);
  chat.openConnectors();
  await expect.poll(() => button("Connect")).toBeDefined();
  button("Connect").click();
  await expect.poll(() => root().querySelector(".connector-wait")).not.toBeNull();
}

describe("the connectors sign-in screen (real browser)", () => {
  beforeAll(() => {
    defineChat();
  });

  beforeEach(() => {
    popup = { closed: false };
    vi.stubGlobal("fetch", async (url: string) => {
      const body = url.endsWith("/test/")
        ? firstTest.body
        : { connectors: [{ ...created.body, editable: true }] };
      return new Response(JSON.stringify(body), { status: 200 });
    });
    vi.spyOn(window, "open").mockImplementation(() => popup as Window | null);
  });

  afterEach(() => {
    chat.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("takes the heading and sentence out of sight and out of the accessibility tree", async () => {
    await connect();
    expect(shown()).toEqual(["block", "block"]);
    expect(await accessible()).toEqual(
      expect.arrayContaining([`heading ${HEADING}`, `StaticText ${SENTENCE}`]),
    );

    (popup as { closed: boolean }).closed = true;
    await expect.poll(() => shown(), { timeout: 3000 }).toEqual(["none", "none"]);
    const tree = await accessible();
    expect(tree).not.toContain(`heading ${HEADING}`);
    expect(tree).not.toContain(`StaticText ${HEADING}`);
    expect(tree).not.toContain(`StaticText ${SENTENCE}`);
    // The panel still says which connector this is, and the line is in the alert.
    expect(tree).toEqual(
      expect.arrayContaining([
        "region Connect Linear",
        "heading Connect Linear",
        "alert ",
        `StaticText ${CLOSED}`,
      ]),
    );
  });

  it("keeps focus on Open again as the heading goes and comes back", async () => {
    popup = null;
    await connect();
    expect(shown()).toEqual(["none", "none"]);
    expect(await accessible()).toEqual(
      expect.arrayContaining(["region Connect Linear", `StaticText ${BLOCKED}`]),
    );
    const again = button("Open again");
    again.focus();

    popup = { closed: false };
    again.click();
    expect(root().activeElement).toBe(again);
    expect(shown()).toEqual(["block", "block"]);

    popup.closed = true;
    await expect.poll(() => shown(), { timeout: 3000 }).toEqual(["none", "none"]);
    expect(root().activeElement).toBe(again);

    popup = null;
    again.click();
    expect(root().activeElement).toBe(again);
    expect(shown()).toEqual(["none", "none"]);
  });
});
