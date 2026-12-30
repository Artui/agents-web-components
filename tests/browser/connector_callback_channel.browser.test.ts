import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { defineConnectors } from "../../src/connectors/define_connectors.js";
import { CONNECTOR_AUTHORIZED_MESSAGE, CONNECTORS_TAG } from "../../src/constants.js";
import recorded from "../fixtures/connectors.json";

/**
 * A Connect whose popup the browser cut off: it reads closed at once, its callback cannot post to
 * its opener and nothing gives the page the focus, so only the channel says that it is done. In
 * Chromium, whose channel this is.
 */

const { created, firstTest } = recorded.answers;
const DONE = recorded.pages.callbackOk.message;
const FAILED = recorded.pages.callbackFailed.message;
const NOT_CONNECTED = "Linear was not connected. Open again to retry, or cancel.";

let authorized: boolean;
let asked: string[];
let other: BroadcastChannel;
let closed: ReturnType<typeof vi.spyOn>;

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200 });
}

function text(el: Element, selector: string): string {
  return el.shadowRoot?.querySelector(selector)?.textContent ?? "";
}

const title = (el: Element): string => text(el, ".panel-view-title");
const lists = (): number => asked.filter((url) => url.endsWith("/available/")).length;

function press(el: Element, label: string): void {
  const buttons = [...(el.shadowRoot as ShadowRoot).querySelectorAll("button")];
  (buttons.find((one) => one.textContent === label) as HTMLButtonElement).click();
}

/** Wait until the popup's one look at the list after it read closed is over: it still says no. */
async function waiting(): Promise<HTMLElement> {
  const el = document.createElement(CONNECTORS_TAG);
  el.setAttribute("data-connectors-url", "/c/");
  document.body.append(el);
  await vi.waitFor(() => expect(text(el, "[part~='connector-action']")).toBe("Connect"));
  press(el, "Connect");
  await vi.waitFor(() => expect(lists()).toBe(2), { timeout: 2000 });
  expect(title(el)).toBe("Connect Linear");
  return el;
}

/** Long enough for a message to arrive and for the list it asks for to be read. */
async function settled(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 60));
}

describe("a Connect whose popup was cut off, by the callback's channel", () => {
  beforeAll(() => defineConnectors());

  beforeEach(() => {
    authorized = false;
    asked = [];
    vi.stubGlobal("fetch", async (url: string) => {
      asked.push(url);
      return json(
        url.endsWith("/test/")
          ? firstTest.body
          : { connectors: [{ ...created.body, authorized, editable: true }] },
      );
    });
    vi.spyOn(window, "open").mockReturnValue({ closed: true } as Window);
    closed = vi.spyOn(BroadcastChannel.prototype, "close");
    other = new BroadcastChannel(CONNECTOR_AUTHORIZED_MESSAGE);
  });

  afterEach(() => {
    other.close();
    document.body.replaceChildren();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("completes with no focus once the list confirms it, and closes the channel", async () => {
    const el = await waiting();
    authorized = true;
    other.postMessage(DONE);
    await vi.waitFor(() => expect(title(el)).toBe("Linear"));
    expect(text(el, ".panel-view-status")).toBe("Signed in to Linear; choose its tools");
    expect(closed).toHaveBeenCalledTimes(1);
    const before = asked.length;
    other.postMessage(DONE);
    await settled();
    expect(asked).toHaveLength(before);
  });

  it("completes nothing the list does not confirm", async () => {
    const el = await waiting();
    other.postMessage(DONE);
    await vi.waitFor(() => expect(lists()).toBe(3));
    await settled();
    expect(title(el)).toBe("Connect Linear");
    expect(closed).not.toHaveBeenCalled();
  });

  it("asks nothing for another connector, another type or a body that is no message", async () => {
    const el = await waiting();
    authorized = true;
    for (const said of [{ ...DONE, id: "2" }, { ...DONE, type: "other" }, null, "done"]) {
      other.postMessage(said);
    }
    await settled();
    expect(lists()).toBe(2);
    expect(title(el)).toBe("Connect Linear");
  });

  it("says a sign-in that did not work, and goes on waiting", async () => {
    const el = await waiting();
    other.postMessage(FAILED);
    await vi.waitFor(() =>
      expect(text(el, ".connector-wait [role=alert]:not([hidden])")).toBe(NOT_CONNECTED),
    );
    expect(lists()).toBe(2);
    expect(title(el)).toBe("Connect Linear");
  });

  it.each([
    ["on Cancel", (el: HTMLElement) => press(el, "Cancel")],
    ["when the element leaves the page", (el: HTMLElement) => el.remove()],
  ])("closes the channel %s", async (_, leave) => {
    const el = await waiting();
    expect(closed).not.toHaveBeenCalled();
    leave(el);
    expect(closed).toHaveBeenCalledTimes(1);
    await settled();
    const before = asked.length;
    other.postMessage(DONE);
    await settled();
    expect(asked).toHaveLength(before);
  });
});
