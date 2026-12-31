import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import type { AttachmentRef } from "../src/core/attachment.js";
import { defineChat } from "../src/core/define_chat.js";
import { RunAnnouncer } from "../src/ui/progress/run_announcer.js";
import { type Emit, makeFakeAgent } from "./helpers/fake_agent.js";
import { settleChunks } from "./helpers/settle_chunks.js";

/** A file in the composer is sent, or stays there with a line that says why. */

const WAIT_FOR_RUN = "Files stay here for now. Send them when the chat has finished.";
const STILL_UPLOADING = "Wait for the upload to finish, then send.";
const NOT_UPLOADED = "Files that did not upload can't be sent.";

interface Chat {
  readonly el: AgUiChat;
  /** End the run that is going. */
  readonly release: () => Promise<void>;
  /** End, well or not, the upload of the file of that name. */
  readonly settle: (name: string, error?: Error) => Promise<void>;
  /** The user messages as the agent was sent them. */
  readonly sent: () => { content: unknown; files: string[] }[];
  readonly said: ReturnType<typeof vi.spyOn>;
}

/** A chat whose runs and uploads end when the test says so. */
async function mount(attributes: Record<string, string> = {}): Promise<Chat> {
  let release: (() => void) | null = null;
  const uploads = new Map<string, (error?: Error) => void>();
  const handle = makeFakeAgent({
    script: async (emit: Emit) => {
      emit.runStart();
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      emit.textEnd("answer", "m1");
    },
  });
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("data-attachment-accept", ".txt");
  for (const [name, value] of Object.entries(attributes)) {
    el.setAttribute(name, value);
  }
  el.uploadHandler = (file) =>
    new Promise((resolve, reject) => {
      uploads.set(file.name, (error) =>
        error === undefined ? resolve(ref(file.name)) : reject(error),
      );
    });
  el.agentFactory = () => handle.agent;
  document.body.appendChild(el);
  await settleChunks();
  return {
    el,
    release: async () => {
      release?.();
      release = null;
      await settleChunks();
    },
    settle: async (name, error) => {
      uploads.get(name)?.(error);
      await settleChunks();
    },
    sent: () =>
      handle.messages
        .filter(({ role }) => role === "user")
        .map((message) => ({ content: message.content, files: filesOf(message) })),
    said: vi.spyOn(RunAnnouncer.prototype, "announce"),
  };
}

function filesOf(message: unknown): string[] {
  const { metadata } = message as { metadata?: { attachments?: AttachmentRef[] } };
  return (metadata?.attachments ?? []).map(({ name }) => name);
}

const ref = (name: string): AttachmentRef => ({ id: name, name, mime: "text/plain", size: 1 });
const file = (name: string): File => new File(["x"], name, { type: "text/plain" });
const root = (el: AgUiChat): ShadowRoot => el.shadowRoot as ShadowRoot;
const input = (el: AgUiChat): HTMLTextAreaElement =>
  root(el).querySelector(".input") as HTMLTextAreaElement;

/** The files in the tray, each with the state its chip is in. */
const tray = (el: AgUiChat): string[] =>
  [...root(el).querySelectorAll(".attachment-tray .attachment-chip")].map(
    (chip) =>
      `${chip.querySelector(".attachment-chip-name")?.textContent} ${chip.className.split("--")[1]}`,
  );

/** The line under the tray, as it is seen: null while it is hidden. */
function line(el: AgUiChat): string | null {
  const note = root(el).querySelector<HTMLElement>(".attachment-note");
  return note === null || note.hidden ? null : note.textContent;
}

const queued = (el: AgUiChat): (string | null)[] =>
  [...root(el).querySelectorAll(".queued-chip")].map((chip) => chip.textContent);

async function enter(el: AgUiChat, text = ""): Promise<void> {
  if (text !== "") {
    input(el).value = text;
    input(el).dispatchEvent(new Event("input", { bubbles: true }));
  }
  input(el).dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  await settleChunks();
}

async function attach({ el, settle }: Chat, name: string, end?: "ready" | Error): Promise<void> {
  el.attachFile(file(name));
  await settleChunks();
  if (end !== undefined) {
    await settle(name, end === "ready" ? undefined : end);
  }
}

beforeEach(() => {
  defineChat();
});

afterEach(() => {
  vi.doUnmock("../src/ui/composer/upload_tray.js");
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe("files while the chat is busy", () => {
  it("queues the text alone, and says that the files stay", async () => {
    const chat = await mount();
    await enter(chat.el, "first");
    await attach(chat, "a.txt", "ready");
    chat.said.mockClear();
    await enter(chat.el, "second");

    expect(queued(chat.el)).toEqual(["second"]);
    expect(tray(chat.el)).toEqual(["a.txt ready"]);
    expect(line(chat.el)).toBe(WAIT_FOR_RUN);
    expect(chat.said).toHaveBeenLastCalledWith(`Waiting to send. ${WAIT_FOR_RUN}`);
  });

  it("keeps the line through the queued turn's own run, and drops it once files can go", async () => {
    const chat = await mount();
    await enter(chat.el, "first");
    await attach(chat, "a.txt", "ready");
    await enter(chat.el, "second");
    await chat.release();
    expect(chat.sent().at(-1)).toEqual({ content: "second", files: [] });
    expect(line(chat.el)).toBe(WAIT_FOR_RUN);
    await chat.release();
    expect(line(chat.el)).toBeNull();

    await enter(chat.el);
    expect(chat.sent().at(-1)).toEqual({ content: "", files: ["a.txt"] });
    expect(line(chat.el)).toBeNull();
  });

  it.each(["Enter", "a drop"])("says why files alone are not sent, by %s", async (how) => {
    const chat = await mount();
    await enter(chat.el, "first");
    if (how === "a drop") {
      const drop = new Event("drop", { bubbles: true, cancelable: true });
      Object.assign(drop, { dataTransfer: { files: [file("a.txt")] } });
      root(chat.el).querySelector(".chat")?.dispatchEvent(drop);
      await settleChunks();
      // Done uploading, which is not said again.
      await chat.settle("a.txt");
    } else {
      await attach(chat, "a.txt", "ready");
      chat.said.mockClear();
      await enter(chat.el);
    }

    expect(line(chat.el)).toBe(WAIT_FOR_RUN);
    expect(chat.said).toHaveBeenLastCalledWith(WAIT_FOR_RUN);
    expect(chat.said).toHaveBeenCalledTimes(how === "a drop" ? 2 : 1);
    expect(queued(chat.el)).toEqual([]);
  });

  it("says nothing of files that could not go anyway, until Send is pressed for them", async () => {
    const chat = await mount();
    await enter(chat.el, "first");
    await attach(chat, "a.png");
    expect(tray(chat.el)).toEqual(["a.png error"]);
    expect(line(chat.el)).toBeNull();
    await enter(chat.el);
    expect(line(chat.el)).toBe(NOT_UPLOADED);
  });

  it("says that files stay once a run starts with nothing sent, as a Retry does", async () => {
    const chat = await mount();
    await enter(chat.el, "first");
    await chat.release();
    await attach(chat, "a.txt", "ready");
    expect(line(chat.el)).toBeNull();
    void chat.el.retryLastTurn();
    await settleChunks();
    expect(line(chat.el)).toBe(WAIT_FOR_RUN);
    await chat.release();
    expect(line(chat.el)).toBeNull();
  });

  it("drops the line when the last file is removed", async () => {
    const chat = await mount();
    await enter(chat.el, "first");
    await attach(chat, "a.txt", "ready");
    root(chat.el).querySelector<HTMLButtonElement>(".attachment-chip-remove")?.click();
    expect(line(chat.el)).toBeNull();
  });

  it("drops the line when the run is stopped", async () => {
    const chat = await mount();
    await enter(chat.el, "first");
    await attach(chat, "a.txt", "ready");
    void chat.el.stop();
    await chat.release();
    expect(line(chat.el)).toBeNull();
    expect(tray(chat.el)).toEqual(["a.txt ready"]);
  });
});

describe("Send with no text", () => {
  it("says to wait for a file still uploading, until it is done", async () => {
    const chat = await mount();
    await attach(chat, "a.txt");
    expect(line(chat.el)).toBeNull();
    root(chat.el).querySelector<HTMLButtonElement>(".send")?.click();

    expect(line(chat.el)).toBe(STILL_UPLOADING);
    expect(chat.said).toHaveBeenLastCalledWith(STILL_UPLOADING);
    await chat.settle("a.txt");
    expect(line(chat.el)).toBeNull();
    expect(chat.sent()).toEqual([]);
  });

  it("says that a failed file cannot be sent, until it is retried", async () => {
    const chat = await mount();
    await attach(chat, "a.txt", new Error("offline"));
    await enter(chat.el);
    expect(line(chat.el)).toBe(NOT_UPLOADED);

    root(chat.el).querySelector<HTMLButtonElement>(".attachment-chip-retry")?.click();
    expect(line(chat.el)).toBeNull();
    expect(tray(chat.el)).toEqual(["a.txt uploading"]);
  });

  it.each<[string, (el: AgUiChat) => void]>([
    ["typing", (el) => input(el).dispatchEvent(new Event("input", { bubbles: true }))],
    [
      "a host's draft",
      (el) => {
        el.draft = "words";
      },
    ],
  ])("takes the answer down on %s, since text can go alone", async (_, write) => {
    const chat = await mount();
    await attach(chat, "a.txt");
    await enter(chat.el);
    write(chat.el);
    expect(line(chat.el)).toBeNull();
  });

  it("says nothing with nothing in the composer", async () => {
    const chat = await mount();
    await enter(chat.el);
    expect(line(chat.el)).toBeNull();
    expect(chat.said).not.toHaveBeenCalled();
  });
});

describe("what a message leaves in the tray", () => {
  it("keeps a failed and a refused file, and takes the ready one", async () => {
    const chat = await mount();
    await attach(chat, "a.txt", "ready");
    await attach(chat, "b.txt", new Error("offline"));
    await attach(chat, "c.png");
    await enter(chat.el, "look");

    expect(chat.sent()).toEqual([{ content: "look", files: ["a.txt"] }]);
    expect(tray(chat.el)).toEqual(["b.txt error", "c.png error"]);
  });

  it("notes a file still uploading under the message it is not in", async () => {
    const chat = await mount();
    await attach(chat, "a.txt");
    await enter(chat.el, "look");

    const message = root(chat.el).querySelector(".message--user") as HTMLElement;
    const notice = root(chat.el).querySelector(".run-notice--attachment-pending") as HTMLElement;
    expect(message.compareDocumentPosition(notice)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(notice.textContent).toContain(
      "Not in this message: files that were still uploading (1).",
    );
    expect(chat.said.mock.calls.flat()).toContain(
      "Not in this message: files that were still uploading (1).",
    );
  });

  it("sends the ready files with a skill the server resolves, and queues one picked mid-run", async () => {
    const chat = await mount({
      "data-prompt-chips": "true",
      "data-skills": JSON.stringify([{ name: "triage", title: "Triage", chip: true }]),
    });
    await attach(chat, "a.txt", "ready");
    const chip = root(chat.el).querySelector<HTMLButtonElement>(".skill-chip");
    chip?.click();
    await settleChunks();
    expect(chat.sent()).toEqual([{ content: "/triage", files: ["a.txt"] }]);
    expect(tray(chat.el)).toEqual([]);

    root(chat.el).querySelector<HTMLButtonElement>(".skill-chip")?.click();
    expect(queued(chat.el)).toEqual(["/triage"]);
  });
});

describe("files through what replaces the transcript", () => {
  it.each<[string, (el: AgUiChat) => unknown]>([
    ["New chat", (el) => el.newChat()],
    ["another thread", (el) => el.switchThread("t2")],
    ["reload()", (el) => el.reload()],
    ["a Retry", (el) => el.retryLastTurn()],
    [
      "a move in the page",
      (el) => {
        el.remove();
        document.body.append(el);
      },
    ],
  ])("keeps them, as the text is kept, through %s", async (_, replace) => {
    const chat = await mount();
    await enter(chat.el, "first");
    await chat.release();
    await attach(chat, "a.txt", "ready");
    await attach(chat, "b.txt");
    await attach(chat, "c.png");
    void replace(chat.el);
    await settleChunks();

    expect(tray(chat.el)).toEqual(["a.txt ready", "b.txt uploading", "c.png error"]);
    await chat.settle("b.txt");
    expect(tray(chat.el)).toEqual(["a.txt ready", "b.txt ready", "c.png error"]);
  });

  it.each(["attached", "detached"])("forgets them for the next person, while %s", async (when) => {
    const chat = await mount({ "user-key": "alice" });
    await attach(chat, "a.txt", "ready");
    await attach(chat, "b.txt");
    if (when === "detached") {
      chat.el.remove();
    }
    chat.el.setAttribute("user-key", "bob");
    document.body.append(chat.el);
    await settleChunks();
    expect(tray(chat.el)).toEqual([]);
  });

  it("forgets them when it comes back with no uploads", async () => {
    const chat = await mount();
    await attach(chat, "a.txt", "ready");
    chat.el.remove();
    chat.el.uploadHandler = null;
    document.body.append(chat.el);
    await settleChunks();
    expect(root(chat.el).querySelector(".attachment-chip")).toBeNull();
    expect(chat.el.attachFile(file("b.txt"))).toBe(false);
  });
});

describe("the row of messages that wait", () => {
  it("has a label that is seen, and is not read twice", async () => {
    const { el } = await mount();
    await enter(el, "first");
    await enter(el, "second");
    const label = root(el).querySelector(".queued .queued-label");
    expect(label?.textContent).toBe("Waiting to send");
    expect(label?.getAttribute("aria-hidden")).toBe("true");
    expect(label?.nextElementSibling?.className).toBe("queued-chip");
  });
});

describe("a tray that does not load", () => {
  it("says nothing in a chat that left the page before its load failed", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.doMock("../src/ui/composer/upload_tray.js", () => {
      throw new Error("offline");
    });
    const el = document.createElement(ELEMENT_TAG) as AgUiChat;
    el.uploadHandler = () => new Promise(() => {});
    document.body.append(el);
    el.attachFile(file("a.txt"));
    el.remove();
    await settleChunks();
    expect(warn).toHaveBeenCalledWith(
      "<ag-ui-chat>: loading the upload tray failed",
      expect.any(Error),
    );
    expect(line(el)).toBeNull();
  });

  it("says that a file handed over is not uploaded, and uploads it on the next connect", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.doMock("../src/ui/composer/upload_tray.js", () => {
      throw new Error("offline");
    });
    const chat = await mount();
    expect(line(chat.el)).toBeNull();
    chat.el.attachFile(file("a.txt"));
    expect(line(chat.el)).toBe(NOT_UPLOADED);
    expect(chat.said).toHaveBeenLastCalledWith(NOT_UPLOADED);
    await enter(chat.el, "look");
    expect(root(chat.el).querySelector(".run-notice--attachment-pending")).toBeNull();
    await chat.release();
    await enter(chat.el);
    expect(line(chat.el)).toBe(NOT_UPLOADED);

    vi.doUnmock("../src/ui/composer/upload_tray.js");
    chat.el.remove();
    document.body.append(chat.el);
    root(chat.el).querySelector<HTMLButtonElement>(".send")?.click();
    // The chat is reading its conversation, and the file is on its way again.
    expect(line(chat.el)).toBe(WAIT_FOR_RUN);
    await settleChunks();
    expect(tray(chat.el)).toEqual(["a.txt uploading"]);
  });
});
