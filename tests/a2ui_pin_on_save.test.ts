/** `pinOnSave`: a surface saved as a widget is pinned too, from a real chat. */

import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { WIDGET_PINNED_EVENT, WIDGET_SAVED_EVENT } from "../src/a2ui.js";
import { defineChat } from "../src/core/define_chat.js";
import { WidgetClient } from "../src/widget/widget_client.js";
import { type Answer, type Asked, drawn, kept, WIDGETS } from "./helpers/saving_chat.js";

beforeAll(() => {
  defineChat();
});

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const SAVED_HEARD = `${WIDGET_SAVED_EVENT} {"id":"22","scope":"personal","mode":"live"} after 0 PUT`;

describe("pinOnSave", () => {
  it("pins what was saved once the page has heard of the save, and then says so", async () => {
    const chat = await drawn({ pinOnSave: true });
    await chat.press();

    expect(chat.puts().map(({ url }) => url)).toEqual([`${WIDGETS}22/pin/`]);
    expect(chat.heard).toEqual([
      SAVED_HEARD,
      `${WIDGET_PINNED_EVENT} {"id":"22","pinned":true} after 1 PUT`,
    ]);
    expect(chat.status()).toBe("Saved.");
    expect(chat.unpinned()?.textContent).toBe("");
  });

  it("asks as the Pin button of a widget does, with the chat's headers and cookies", async () => {
    const id = "a/b c";
    const chat = await drawn({ pinOnSave: true }, { id });
    await chat.press();
    const own: Asked[] = [];
    const client = new WidgetClient(WIDGETS, id, async (url, init) => {
      own.push({ url, init });
      return new Response(null, { status: 204 });
    });
    await client.pin(new AbortController().signal);

    const [sent] = chat.puts();
    expect([sent?.url, sent?.init.method, sent?.init.body]).toEqual([
      own[0]?.url,
      own[0]?.init.method,
      own[0]?.init.body,
    ]);
    expect(new Headers(sent?.init.headers).get("X-CSRFToken")).toBe("token");
    expect(sent?.init.credentials).toBe("include");
  });

  it("asks for no pin without the option, and has no line for one", async () => {
    const chat = await drawn({});
    await chat.press();

    expect(chat.puts()).toEqual([]);
    expect(chat.heard).toEqual([SAVED_HEARD]);
    expect(chat.unpinned()).toBeNull();
  });

  it.each<[string, Answer]>([
    ["the server has no such route", () => new Response("{}", { status: 404 })],
    ["the server refuses it", () => new Response("{}", { status: 403 })],
    ["the answer is no 204", () => Response.json({}, { status: 200 })],
    ["no answer comes", () => Promise.reject(new TypeError("offline"))],
  ])("leaves the widget saved and says it is not pinned when %s", async (_, pin) => {
    const chat = await drawn({ pinOnSave: true }, { pin });
    await chat.press("July orders");

    expect(chat.heard).toEqual([SAVED_HEARD]);
    expect(chat.status()).toBe("Saved.");
    expect(chat.part("button")?.textContent).toBe("Save another widget");
    expect(chat.unpinned()?.textContent).toBe("July orders was saved, but it could not be pinned.");
    expect(chat.unpinned()?.getAttribute("role")).toBe("alert");
  });

  it("says it in the host's words, and no more once another widget is saved", async () => {
    let pin: Answer = () => new Response("{}", { status: 500 });
    const chat = await drawn(
      { pinOnSave: true, strings: { savePinFailed: "{title}: nicht angeheftet." } },
      { pin: () => pin() },
    );
    await chat.press();
    expect(chat.unpinned()?.textContent).toBe("Orders: nicht angeheftet.");
    pin = kept;
    await chat.press();

    expect(chat.unpinned()?.textContent).toBe("");
    expect(chat.puts()).toHaveLength(2);
  });

  it("sends nothing for an id that would leave the widgets URL", async () => {
    const chat = await drawn({ pinOnSave: true }, { id: ".." });
    await chat.press();

    expect(chat.puts()).toEqual([]);
    expect(chat.unpinned()?.textContent).toContain("could not be pinned");
  });

  it("gives up on a pin that is not answered", async () => {
    const chat = await drawn({ pinOnSave: true }, { pin: () => new Promise(() => {}) });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    chat.part("button")?.click();
    await vi.advanceTimersByTimeAsync(10);
    chat.part("form")?.dispatchEvent(new Event("submit", { cancelable: true }));
    await vi.advanceTimersByTimeAsync(59_000);
    expect(chat.puts()).toHaveLength(1);
    expect(chat.unpinned()?.textContent).toBe("");
    await vi.advanceTimersByTimeAsync(2_000);

    expect(chat.unpinned()?.textContent).toContain("could not be pinned");
  });
});
