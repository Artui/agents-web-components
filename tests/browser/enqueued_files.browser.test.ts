/**
 * A file the model made, inside the messages a run took in while it worked.
 *
 * In a browser because the subject is one: whether the picture decodes, whether
 * a page or an SVG with a script in it gets anywhere it could run, and where the
 * row lands beside the user's lines. The bytes are a real django-ag-ui server's:
 * the run it streamed, and what its thread route then gave back.
 */

import type { Message } from "@ag-ui/core";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import type {
  ClientConversationStore,
  NavigationCheckpoint,
  ThreadMeta,
} from "../../src/core/conversation_store.js";
import { defineChat } from "../../src/core/define_chat.js";
import fixture from "../fixtures/enqueued_files.json";
import split from "../fixtures/enqueued_files_split.json";
import { ENDPOINT, replay, shadow } from "../helpers/recorded_wire.js";

interface Recorded {
  readonly sse: string;
  readonly stored: readonly unknown[];
}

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

async function settle(): Promise<void> {
  for (let i = 0; i < 8; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  await new Promise((resolve) => requestAnimationFrame(resolve));
}

async function mount(messages: readonly unknown[], width = "420px"): Promise<AgUiChat> {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", ENDPOINT);
  el.setAttribute("placement", "floating");
  el.setAttribute("data-start-open", "");
  el.style.setProperty("--ag-ui-width", width);
  el.conversationStore = store(messages);
  document.body.append(el);
  await settle();
  return el;
}

/** A chat that has just run `sse`. */
async function live({ sse }: Recorded, width?: string): Promise<AgUiChat> {
  const el = await mount([], width);
  await replay(
    el,
    sse.split(/(?<=\n\n)/).filter((frame) => frame !== ""),
  );
  await settle();
  return el;
}

/** A chat put back from what the server stored. */
const reloaded = ({ stored }: Recorded, width?: string): Promise<AgUiChat> => mount(stored, width);

function all<T extends HTMLElement = HTMLElement>(el: AgUiChat, selector: string): T[] {
  return [...shadow(el).querySelectorAll<T>(selector)];
}

const texts = (el: AgUiChat, selector: string): (string | null)[] =>
  all(el, selector).map((node) => node.textContent);

/** What the one delivery holds, in the order it is drawn. */
const delivered = (el: AgUiChat): string[] =>
  all(el, ".enqueued-messages > *").map((node) => node.className);

const WAYS: readonly [string, (run: Recorded, width?: string) => Promise<AgUiChat>][] = [
  ["live", live],
  ["after a reload", reloaded],
];

beforeAll(() => {
  defineChat();
});

afterEach(() => {
  document.body.replaceChildren();
});

describe("a model's file in the messages a run took in", () => {
  it.each(WAYS)("shows as a picture in its place among them, %s", async (_, open) => {
    const el = await open(fixture.image);

    const images = all<HTMLImageElement>(el, ".enqueued-messages img");
    expect(images.map((image) => image.alt)).toEqual(["Image made by the assistant"]);
    const [image] = images as [HTMLImageElement];
    await expect.poll(() => image.naturalWidth).toBe(96);
    expect([image.offsetWidth, image.offsetHeight]).toEqual([96, 64]);
    expect(texts(el, ".model-file-name")).toEqual(["image.png"]);
    expect(delivered(el)).toEqual([
      "child-report",
      "model-file",
      "message message--user",
      "enqueued-messages-note",
    ]);
  });

  it.each(WAYS)(
    "leaves the user's line and the child's report as they were, %s",
    async (_, open) => {
      const el = await open(fixture.image);

      expect(texts(el, ".enqueued-messages .message--user")).toEqual([
        "Use that picture in the summary",
      ]);
      expect(texts(el, ".enqueued-messages .child-report-body").map((t) => t?.trim())).toEqual([
        "all done",
      ]);
      expect(texts(el, ".enqueued-messages-note")).toEqual(["Added during the run"]);
    },
  );

  it.each(WAYS)("is only ever a download when it is a page or an SVG, %s", async (_, open) => {
    const heard: unknown[] = [];
    const listen = (event: MessageEvent): void => {
      if (event.data === "ran") {
        heard.push(event.data);
      }
    };
    window.addEventListener("message", listen);

    const el = await open(fixture.documents);
    await settle();

    window.removeEventListener("message", listen);
    expect(texts(el, ".enqueued-messages .model-file-name")).toEqual(["file.html", "file.svg"]);
    expect(all(el, ".enqueued-messages .model-file-download")).toHaveLength(2);
    expect(all(el, ".messages :is(img, iframe, object, embed, a)")).toEqual([]);
    expect(heard).toEqual([]);
  });

  it.each(WAYS)("stays among them when its model also said something, %s", async (_, open) => {
    const el = await open(fixture.worded);

    expect(delivered(el)).toEqual([
      expect.stringContaining("message message--assistant"),
      "model-file",
      "message message--user",
      "enqueued-messages-note",
    ]);
    expect(texts(el, ".enqueued-messages .message--assistant").map((t) => t?.trim())).toEqual([
      "Here you are.",
    ]);
    expect(texts(el, ".messages .model-file-name")).toEqual(["image.png"]);
    const [image] = all<HTMLImageElement>(el, ".enqueued-messages img") as [HTMLImageElement];
    await expect.poll(() => image.naturalWidth).toBe(96);
  });

  it("leaves the removal notice once the server has cleaned it out", async () => {
    const el = await mount(fixture.cleaned);

    expect(texts(el, ".enqueued-messages .run-notice--model-file .run-notice-text")).toEqual([
      "A file was here and has been removed",
    ]);
    expect(all(el, ".model-file")).toEqual([]);
  });

  // The server takes a user turn's own bytes out of the thread, so only the line is drawn.
  it.each(WAYS)("is not what a user turn's own picture is taken for, %s", async (_, open) => {
    const el = await open(fixture.prompt);

    expect(delivered(el)).toEqual(["message message--user", "enqueued-messages-note"]);
    expect(texts(el, ".enqueued-messages .message--user")).toEqual(["Look at this"]);
  });

  it.each(["260px", "375px"])(
    "starts at the answer's edge and fits a panel %s wide",
    async (width) => {
      for (const run of [fixture.image, fixture.documents]) {
        const el = await live(run, width);

        const column = all(el, ".enqueued-messages")[0]?.getBoundingClientRect() as DOMRect;
        const files = all(el, ".enqueued-messages .model-file");
        expect(files.length).toBeGreaterThan(0);
        for (const file of files) {
          expect(file.getBoundingClientRect().left).toBeCloseTo(column.left, 0);
        }
        for (const part of all(el, ".enqueued-messages .model-file *:not(svg *)")) {
          expect(part.getBoundingClientRect().right).toBeLessThanOrEqual(column.right + 0.5);
        }
        el.remove();
      }
    },
  );
});

describe("a thread stored before django-ag-ui 0.120.0, with a model's text and file apart", () => {
  it("draws the file once, among the thread's own messages", async () => {
    const el = await mount(split.worded.stored);

    expect(all(el, ".enqueued-messages")).toEqual([]);
    expect(texts(el, ".messages .message--assistant").map((t) => t?.trim())).toEqual([
      "Here you are.",
      "Done.",
    ]);
    expect(texts(el, ".messages .message--user")).toEqual([
      "hi",
      "Use that picture in the summary",
    ]);
    expect(texts(el, ".messages .model-file-name")).toEqual(["image.png"]);
    const [image] = all<HTMLImageElement>(el, ".messages .model-file img") as [HTMLImageElement];
    await expect.poll(() => image.naturalWidth).toBe(96);
  });
});
