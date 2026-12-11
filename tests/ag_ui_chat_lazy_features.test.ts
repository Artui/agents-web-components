import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import { makeFakeAgent } from "./helpers/fake_agent.js";
import { settleChunks } from "./helpers/settle_chunks.js";

beforeEach(() => {
  defineChat();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("{}", { status: 503 })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.doUnmock("../src/ui/composer/upload_tray.js");
  vi.doUnmock("../src/ui/composer/voice_mic.js");
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

function shadow(el: AgUiChat): ShadowRoot {
  return el.shadowRoot as ShadowRoot;
}

function file(name = "notes.txt"): File {
  return new File(["notes"], name, { type: "text/plain" });
}

describe("the upload tray <ag-ui-chat> loads once uploads are configured", () => {
  let uploaded: string[];

  function mount(): AgUiChat {
    uploaded = [];
    const el = document.createElement(ELEMENT_TAG) as AgUiChat;
    el.setAttribute("endpoint", "/agent/");
    el.uploadHandler = async (f) => {
      uploaded.push(f.name);
      return { id: f.name, name: f.name, mime: f.type, size: f.size };
    };
    el.agentFactory = () => makeFakeAgent({ script: (emit) => emit.runEnd() }).agent;
    document.body.appendChild(el);
    return el;
  }

  it("holds the files handed over before it lands, and uploads them once it does", async () => {
    const el = mount();
    expect(el.attachFile(file("a.txt"))).toBe(true);
    expect(el.attachFile(file("b.txt"))).toBe(true);
    expect(shadow(el).querySelector(".attachment-tray")).toBeNull();
    expect(shadow(el).querySelector<HTMLButtonElement>(".attach-btn")?.hidden).toBe(true);
    await settleChunks();
    expect(uploaded).toEqual(["a.txt", "b.txt"]);
    expect(shadow(el).querySelectorAll(".attachment-tray")).toHaveLength(1);
    expect(shadow(el).querySelector<HTMLButtonElement>(".attach-btn")?.hidden).toBe(false);
  });

  it("counts a file still waiting for the tray as uploading when Send runs", async () => {
    vi.doMock("../src/ui/composer/upload_tray.js", () => new Promise(() => {}));
    const el = mount();
    await settleChunks();
    el.attachFile(file());
    const input = shadow(el).querySelector<HTMLTextAreaElement>(".input") as HTMLTextAreaElement;
    input.value = "here it is";
    shadow(el).querySelector<HTMLButtonElement>(".send")?.click();
    await settleChunks();
    expect(shadow(el).querySelector(".run-notice--attachment-pending")?.textContent).toContain("1");
  });

  it("mounts nothing in an element that left the page before it landed", async () => {
    const el = mount();
    el.attachFile(file());
    el.remove();
    await settleChunks();
    expect(shadow(el).querySelector(".attachment-tray")).toBeNull();
    expect(uploaded).toEqual([]);
  });

  it("builds one tray for two connects before it lands", async () => {
    const el = mount();
    el.remove();
    document.body.appendChild(el);
    await settleChunks();
    expect(shadow(el).querySelectorAll(".attachment-tray")).toHaveLength(1);
  });

  it("warns when it fails to load, and the next connect tries again", async () => {
    vi.doMock("../src/ui/composer/upload_tray.js", () => {
      throw new Error("chunk missing");
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const el = mount();
    await settleChunks();
    expect(warn).toHaveBeenCalledWith(
      "<ag-ui-chat>: loading the upload tray failed",
      expect.any(Error),
    );
    expect(shadow(el).querySelector(".attachment-tray")).toBeNull();
    vi.doUnmock("../src/ui/composer/upload_tray.js");
    vi.doUnmock("../src/ui/composer/voice_mic.js");
    expect(el.attachFile(file())).toBe(true);
    el.remove();
    document.body.appendChild(el);
    el.attachFile(file());
    await settleChunks();
    expect(uploaded).toEqual(["notes.txt"]);
  });
});

describe("the mic <ag-ui-chat> loads once transcription is configured", () => {
  function mount(): AgUiChat {
    const el = document.createElement(ELEMENT_TAG) as AgUiChat;
    el.setAttribute("endpoint", "/agent/");
    el.setAttribute("data-transcribe-url", "/agent/transcribe/");
    document.body.appendChild(el);
    return el;
  }

  function mics(el: AgUiChat): number {
    return shadow(el).querySelectorAll(".voice-btn").length;
  }

  it("mounts it once its chunk lands", async () => {
    const el = mount();
    expect(mics(el)).toBe(0);
    await settleChunks();
    expect(mics(el)).toBe(1);
  });

  it("mounts nothing in an element that left the page before it landed", async () => {
    const el = mount();
    el.remove();
    await settleChunks();
    expect(mics(el)).toBe(0);
  });

  it("mounts one mic for two connects before it lands", async () => {
    const el = mount();
    el.remove();
    document.body.appendChild(el);
    await settleChunks();
    expect(mics(el)).toBe(1);
  });

  it("warns when it fails to load, and the next connect tries again", async () => {
    vi.doMock("../src/ui/composer/voice_mic.js", () => {
      throw new Error("chunk missing");
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const el = mount();
    await settleChunks();
    expect(warn).toHaveBeenCalledWith("<ag-ui-chat>: loading the mic failed", expect.any(Error));
    expect(mics(el)).toBe(0);
    vi.doUnmock("../src/ui/composer/voice_mic.js");
    el.remove();
    document.body.appendChild(el);
    await settleChunks();
    expect(mics(el)).toBe(1);
  });
});
