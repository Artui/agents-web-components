import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CUSTOM_AGENT_EVENT,
  ELEMENT_TAG,
  ROUTINES_TAG,
  SKILLS_CHANGED_CUSTOM_NAME,
} from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import { EditorsServer } from "./helpers/editors_server.js";
import {
  type EditorKind,
  type MountedEditor,
  mountEditor,
  settleEditor,
} from "./helpers/mount_editor.js";

type Kind = Exclude<EditorKind, "connectors">;
type Press = (at: MountedEditor) => void;

const EVENTS: Readonly<Record<Kind, string>> = {
  routines: "ag-ui-routines-change",
  skills: "ag-ui-skills-change",
};

let server: EditorsServer;
let heard: { readonly from: string | undefined; readonly detail: unknown }[];
let listeners: AbortController;

beforeEach(() => {
  document.body.replaceChildren();
  server = new EditorsServer();
  server.install();
  heard = [];
  listeners = new AbortController();
  for (const type of Object.values(EVENTS)) {
    document.addEventListener(
      type,
      (event) => {
        expect(event.cancelable).toBe(false);
        heard.push({
          from: hostOf(event),
          detail: (event as CustomEvent).detail,
        });
      },
      { signal: listeners.signal },
    );
  }
});

afterEach(() => {
  listeners.abort();
  vi.unstubAllGlobals();
});

/** The element a page hears it on. happy-dom does not retarget; the Chromium test reads `target`. */
function hostOf(event: Event): string | undefined {
  return event
    .composedPath()
    .map((each) => (each as Element).localName)
    .find((name) => name?.startsWith("ag-ui-"));
}

function open(at: MountedEditor, kind: Kind, id: string): void {
  at.inRow(id, kind === "routines" ? "routine-row-button" : "skill-row-button").click();
}

function fill(at: MountedEditor, part: string): void {
  at.part<HTMLInputElement>(part).value = "written";
}

/** Every write of the two views: the method it sends, how it is made, and what the page hears. */
const WRITES: readonly (readonly [string, Kind, string, Press, unknown])[] = [
  [
    "creating a routine",
    "routines",
    "POST",
    (at) => {
      at.part("new-routine-button").click();
      fill(at, "routine-name-input");
      at.part("routine-save").click();
    },
    { id: "9", change: "created" },
  ],
  [
    "editing a routine",
    "routines",
    "PUT",
    (at) => {
      open(at, "routines", "1");
      at.part("routine-save").click();
    },
    { id: "1", change: "edited" },
  ],
  [
    "pausing a routine",
    "routines",
    "PATCH",
    (at) => at.inRow("1", "routine-toggle").click(),
    { id: "1", change: "paused" },
  ],
  [
    "resuming a routine",
    "routines",
    "PATCH",
    (at) => at.inRow("2", "routine-toggle").click(),
    { id: "2", change: "resumed" },
  ],
  [
    "deleting a routine",
    "routines",
    "DELETE",
    (at) => {
      at.inRow("1", "routine-delete").click();
      at.inRow("1", "routine-delete-agree").click();
    },
    { id: "1", change: "deleted" },
  ],
  [
    "creating a skill",
    "skills",
    "POST",
    (at) => {
      at.part("new-skill-button").click();
      fill(at, "skill-name-input");
      at.part("skill-save").click();
    },
    { id: "9", change: "created" },
  ],
  [
    "editing a skill",
    "skills",
    "PUT",
    (at) => {
      open(at, "skills", "1");
      at.part("skill-save").click();
    },
    { id: "1", change: "edited" },
  ],
  [
    "turning a skill on",
    "skills",
    "PATCH",
    (at) => at.inRow("2", "skill-turn-on").click(),
    { id: "2", change: "enabled" },
  ],
  [
    "turning a skill off",
    "skills",
    "PATCH",
    (at) => {
      open(at, "skills", "1");
      at.part("skill-turn-off").click();
    },
    { id: "1", change: "disabled" },
  ],
  [
    "sharing a skill",
    "skills",
    "PATCH",
    (at) => {
      open(at, "skills", "1");
      at.part("skill-share").click();
      at.part("skill-share-agree").click();
    },
    { id: "1", change: "shared" },
  ],
  [
    "taking a skill back",
    "skills",
    "PATCH",
    (at) => {
      open(at, "skills", "3");
      at.part("skill-share").click();
      at.part("skill-share-agree").click();
    },
    { id: "3", change: "unshared" },
  ],
];

function prepare(): void {
  server.lists["/r/"] = (server.lists["/r/"] ?? []).map((row) => ({
    ...row,
    enabled: row["id"] === "1",
  }));
  const skills = server.lists["/s/"] ?? [];
  server.lists["/s/"] = [
    ...skills,
    { ...skills[0], id: "3", name: "team-handbook", scope: "shared", scopes: ["personal"] },
  ];
}

describe.each(WRITES)("%s", (_name, kind, method, press, detail) => {
  beforeEach(prepare);

  it("fires once when the server kept it, from the element", async () => {
    const at = mountEditor(kind);
    await settleEditor();
    press(at);
    await settleEditor();
    expect(heard).toEqual([{ from: at.el.localName, detail }]);
  });

  it.each([403, 500, 0])("fires nothing when it is answered with %s", async (status) => {
    const at = mountEditor(kind);
    await settleEditor();
    server.refuse.set(method, status);
    press(at);
    await settleEditor();
    expect(server.seen.some((one) => one.startsWith(method))).toBe(true);
    expect(heard).toEqual([]);
  });

  it("fires once when the answer comes after the view was loaded again", async () => {
    const at = mountEditor(kind);
    await settleEditor();
    server.held.set(method, []);
    press(at);
    at.el.reload();
    await settleEditor();
    server.release(method);
    await settleEditor();
    expect(heard).toEqual([{ from: at.el.localName, detail }]);
  });

  it("says nothing of a refusal that comes after the view was loaded again", async () => {
    const at = mountEditor(kind);
    await settleEditor();
    server.held.set(method, []);
    server.refuse.set(method, 403);
    press(at);
    at.el.reload();
    await settleEditor();
    server.release(method);
    await settleEditor();
    expect(heard).toEqual([]);
    expect(at.status()).toBe("");
  });

  it("does not loop for a host that calls refresh() from the event, and keeps what was said", async () => {
    const at = mountEditor(kind);
    await settleEditor();
    const reads: Promise<void>[] = [];
    at.el.addEventListener(EVENTS[kind], () => reads.push(at.el.refresh()));
    press(at);
    await settleEditor();
    await Promise.all(reads);
    await settleEditor();
    expect(reads).toHaveLength(1);
    expect(heard).toHaveLength(1);
    expect(at.status()).not.toBe("");
    const url = kind === "routines" ? "/r/" : "/s/";
    expect(server.reads(url)).toBeLessThanOrEqual(3);
    expect(at.names()).toHaveLength((server.lists[url] ?? []).length);
  });

  it("is heard on a chat that draws the view in its own panel", async () => {
    defineChat();
    const chat = document.createElement(ELEMENT_TAG) as AgUiChat;
    chat.setAttribute("endpoint", "/a/");
    chat.setAttribute("data-start-open", "");
    chat.setAttribute("data-routines-url", "/r/");
    chat.setAttribute("data-skill-editor-url", "/s/");
    document.body.append(chat);
    await settleEditor();
    if (kind === "routines") {
      chat.openRoutines();
    } else {
      chat.openSkillEditor();
    }
    const at = mountEditor(kind, chat);
    await vi.waitFor(() => expect(at.names().length).toBeGreaterThan(0));
    press(at);
    await settleEditor();
    expect(heard).toEqual([{ from: ELEMENT_TAG, detail }]);
  });
});

describe("what is no write of a person's", () => {
  it("fires nothing for Run now, which starts a run and leaves the routine as it was", async () => {
    const at = mountEditor("routines");
    await settleEditor();
    at.inRow("1", "routine-run").click();
    await settleEditor();
    expect(server.seen).toContain("POST /r/1/run/");
    expect(heard).toEqual([]);
  });

  it("fires nothing for a read, a refresh, or a skill that a run saved", async () => {
    const chat = Object.assign(document.createElement("div"), {
      request: (url: string, init: RequestInit) => fetch(url, init),
    });
    const at = mountEditor("skills");
    Object.assign(at.el, { chat });
    await settleEditor();
    const before = server.reads("/s/");
    await at.el.refresh();
    chat.dispatchEvent(
      new CustomEvent(CUSTOM_AGENT_EVENT, {
        detail: { name: SKILLS_CHANGED_CUSTOM_NAME, value: null },
      }),
    );
    await settleEditor();
    expect(server.reads("/s/")).toBe(before + 2);
    expect(heard).toEqual([]);
  });
});

it("tells an element that left the page, but not the page", async () => {
  prepare();
  const at = mountEditor("routines");
  await settleEditor();
  const own = vi.fn();
  at.el.addEventListener(EVENTS.routines, own);
  server.held.set("PATCH", []);
  at.inRow("1", "routine-toggle").click();
  at.el.remove();
  server.release("PATCH");
  await settleEditor();
  expect(at.el.localName).toBe(ROUTINES_TAG);
  expect(own).toHaveBeenCalledOnce();
  expect(heard).toEqual([]);
});
