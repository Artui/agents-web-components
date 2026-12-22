/**
 * The files a model makes, from django-ag-ui's own bytes to the screen.
 *
 * In a browser because the subject is one: whether a picture decodes, whether a
 * page or an SVG with a script in it gets anywhere it could run, and whether the
 * row fits a narrow panel. The run goes through the real `HttpAgent`, and the
 * reload through the messages the server stored for that same run.
 */

import type { Message } from "@ag-ui/core";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import type {
  ClientConversationStore,
  NavigationCheckpoint,
  ThreadMeta,
} from "../../src/core/conversation_store.js";
import { defineChat } from "../../src/core/define_chat.js";
import fixture from "../fixtures/model_files.json";
import { ENDPOINT, replay, shadow } from "../helpers/recorded_wire.js";

const FILE = "pydantic_ai_file";

function store(messages: readonly unknown[]): ClientConversationStore {
  return {
    threadId: () => "t1",
    setActiveThread: () => {},
    loadMessages: () =>
      Promise.resolve(messages.length === 0 ? null : (messages as readonly Message[])),
    saveMessages: () => {},
    loadCheckpoint: (): NavigationCheckpoint | null => null,
    saveCheckpoint: () => {},
    clear: () => {},
    listThreads: (): Promise<readonly ThreadMeta[]> => Promise.resolve([]),
    renameThread: () => {},
  };
}

function create(messages: readonly unknown[] = [], width = "420px"): AgUiChat {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", ENDPOINT);
  el.setAttribute("placement", "floating");
  el.setAttribute("data-start-open", "");
  el.style.setProperty("--ag-ui-width", width);
  el.conversationStore = store(messages);
  return el;
}

async function settle(): Promise<void> {
  for (let i = 0; i < 8; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  await new Promise((resolve) => requestAnimationFrame(resolve));
}

/** A chat that has just run `sse`. */
async function live(sse: string, el: AgUiChat = create()): Promise<AgUiChat> {
  document.body.append(el);
  await settle();
  await replay(
    el,
    sse.split(/(?<=\n\n)/).filter((frame) => frame !== ""),
  );
  await settle();
  return el;
}

/** A chat put back from what the server stored. */
async function reloaded(messages: readonly unknown[], width?: string): Promise<AgUiChat> {
  const el = create(messages, width);
  document.body.append(el);
  await settle();
  return el;
}

function all<T extends HTMLElement = HTMLElement>(el: AgUiChat, selector: string): T[] {
  return [...shadow(el).querySelectorAll<T>(selector)];
}

const names = (el: AgUiChat): (string | null)[] =>
  all(el, ".model-file-name").map((node) => node.textContent);

const WAYS: readonly [string, (run: typeof fixture.image) => Promise<AgUiChat>][] = [
  ["live", (run) => live(run.sse)],
  ["after a reload", (run) => reloaded(run.stored)],
];

beforeAll(() => {
  defineChat();
});

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("a file the model made", () => {
  it.each(WAYS)("shows as a picture with alternative text, %s", async (_, open) => {
    const el = await open(fixture.image);

    const images = all<HTMLImageElement>(el, ".messages img");
    expect(images.map((image) => image.alt)).toEqual(["Image made by the assistant"]);
    const [image] = images as [HTMLImageElement];
    await vi.waitFor(() => expect(image.naturalWidth).toBe(96));
    expect(image.naturalHeight).toBe(64);
    expect([image.offsetWidth, image.offsetHeight]).toEqual([96, 64]);
    expect(names(el)).toEqual(["image.png"]);
    expect(el.unhandledActivityTypes).toEqual([]);
  });

  it.each(WAYS)("is only ever a download when it is not a raster image, %s", async (_, open) => {
    const heard: unknown[] = [];
    const listen = (event: MessageEvent): void => {
      if (event.data === "ran") {
        heard.push(event.data);
      }
    };
    window.addEventListener("message", listen);

    const el = await open(fixture.files as typeof fixture.image);
    await settle();

    window.removeEventListener("message", listen);
    expect(names(el)).toEqual(["file.html", "file.svg", "file.csv"]);
    expect(all(el, ".messages :is(img, iframe, object, embed, a)")).toEqual([]);
    expect(heard).toEqual([]);
    expect(el.unhandledActivityTypes).toEqual([]);
  });

  it("saves a page as opaque bytes, without opening a tab or leaving the host's", async () => {
    const blobs: Blob[] = [];
    const create = URL.createObjectURL.bind(URL);
    vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => {
      blobs.push(blob as Blob);
      return create(blob);
    });
    const opened = vi.spyOn(window, "open");
    const saved: [string, boolean][] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      saved.push([this.download, this.isConnected]);
    });
    const el = await reloaded(fixture.files.stored);

    all<HTMLButtonElement>(el, ".model-file-download")[0]?.click();

    expect(saved).toEqual([["file.html", false]]);
    expect(opened).not.toHaveBeenCalled();
    expect(blobs[0]?.type).toBe("application/octet-stream");
    expect(await blobs[0]?.text()).toContain("<h1>Report</h1>");
  });

  it("keeps the download of a picture that does not decode", async () => {
    const el = await reloaded([
      {
        id: "m1",
        role: "activity",
        activityType: FILE,
        content: { url: "data:image/png;base64,QUJD", media_type: "image/png" },
      },
    ]);

    await vi.waitFor(() => expect(all(el, ".messages img")).toEqual([]));
    expect(names(el)).toEqual(["image.png"]);
  });

  it("holds a square open for a picture, so the transcript's foot stays put", async () => {
    const decoding = vi.spyOn(HTMLImageElement.prototype, "src", "set").mockReturnValue();

    const el = await reloaded(fixture.image.stored);

    expect(decoding).toHaveBeenCalled();
    const [image] = all<HTMLImageElement>(el, ".model-file-image") as [HTMLImageElement];
    expect([image.offsetWidth, image.offsetHeight]).toEqual([320, 320]);
  });

  it("gives way to a host's own renderer", async () => {
    const el = create();
    const drawn: unknown[] = [];
    el.registerActivityRenderer({
      type: FILE,
      render: (content) => {
        drawn.push((content as { media_type?: unknown }).media_type);
        return Object.assign(document.createElement("p"), { className: "host-file" });
      },
    });

    await live(fixture.image.sse, el);

    expect(drawn).toEqual(["image/png"]);
    expect(all(el, ".host-file")).toHaveLength(1);
    expect(all(el, ".model-file")).toEqual([]);
  });

  it.each(["260px", "375px"])("fits a panel %s wide", async (width) => {
    const files = fixture.files.stored.slice(2).map((file) => ({ ...file, id: `f-${file.id}` }));
    const el = await reloaded([...fixture.image.stored, ...files], width);

    await vi.waitFor(() =>
      expect(all<HTMLImageElement>(el, ".messages img")[0]?.naturalWidth).toBe(96),
    );
    const box = all(el, ".messages")[0]?.getBoundingClientRect() as DOMRect;
    const parts = all(el, ".model-file, .model-file *:not(svg *)");
    expect(all(el, ".model-file")).toHaveLength(4);
    for (const part of parts) {
      const rect = part.getBoundingClientRect();
      expect(rect.left).toBeGreaterThanOrEqual(box.left);
      expect(rect.right).toBeLessThanOrEqual(box.right);
    }
  });
});

describe("a file with no bytes in the thread", () => {
  it.each([
    [
      "the provider holds",
      fixture.uploaded,
      "A file kept by the model's provider, which can't be shown here",
    ],
    ["was cleaned out", fixture.cleaned, "A file was here and has been removed"],
  ])("leaves a notice for one that %s, and no unhandled type", async (_, messages, notice) => {
    const el = await reloaded(messages);

    expect(all(el, ".run-notice--model-file .run-notice-text").map((n) => n.textContent)).toEqual([
      notice,
    ]);
    expect(all(el, ".model-file")).toEqual([]);
    expect(el.unhandledActivityTypes).toEqual([]);
  });
});
