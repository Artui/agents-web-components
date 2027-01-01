import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { installFakeMedia } from "../helpers/fake_media.js";

/** The mic while a clip transcribes, in Chromium: the size of the button and what stands in it. */
let media: ReturnType<typeof installFakeMedia>;

beforeEach(() => {
  defineChat();
  media = installFakeMedia();
});

afterEach(() => {
  media.restore();
  document.body.replaceChildren();
});

it("turns the spinner in the middle of the mic while it transcribes, and keeps the focus", async () => {
  let answer: (text: string) => void = () => {};
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("placement", "embedded");
  el.transcribeHandler = () => new Promise((resolve) => (answer = resolve));
  document.body.append(el);
  const root = el.shadowRoot as ShadowRoot;
  const mic = await vi.waitFor(() => {
    const found = root.querySelector<HTMLButtonElement>("[part~=voice-button]");
    expect(found).not.toBeNull();
    return found as HTMLButtonElement;
  });
  const size = () => [mic.offsetWidth, mic.offsetHeight];
  const resting = size();
  const glyph = mic.querySelector("svg") as SVGElement;
  mic.focus();
  mic.click();
  await vi.waitFor(() => expect(mic.dataset["state"]).toBe("recording"));
  mic.click();
  await vi.waitFor(() => expect(mic.dataset["state"]).toBe("transcribing"));

  const ring = mic.querySelector("[part=spinner]") as HTMLElement;
  expect(size()).toEqual(resting);
  expect(glyph.getBoundingClientRect().width).toBe(0);
  expect(getComputedStyle(mic).opacity).toBe("1");
  expect(getComputedStyle(ring).animationName).toBe("ag-ui-busy-spin");
  // The layout box, which the turn of the ring does not change.
  const middle = [ring.offsetLeft + ring.offsetWidth / 2, ring.offsetTop + ring.offsetHeight / 2];
  expect(middle[0]).toBeCloseTo(mic.offsetWidth / 2, 0);
  expect(middle[1]).toBeCloseTo(mic.offsetHeight / 2, 0);
  expect(root.activeElement).toBe(mic);

  answer("");
  await vi.waitFor(() => expect(mic.dataset["state"]).toBe("idle"));
  expect(mic.querySelector("[part=spinner]")).toBeNull();
  expect(glyph.getBoundingClientRect().width).toBeGreaterThan(0);
});
