import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { INPUT_STYLES } from "../../src/a2ui/inputs/input_styles.js";
import { SaveControl } from "../../src/a2ui/save_control.js";
import { defineAnswer } from "../../src/answer/define_answer.js";
import { defineConnectors } from "../../src/connectors/define_connectors.js";
import {
  ANSWER_TAG,
  CONNECTORS_TAG,
  ELEMENT_TAG,
  INBOX_TAG,
  NAMED_AGENTS_TAG,
  THREADS_TAG,
} from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { SessionStorageStore } from "../../src/core/conversation_store.js";
import { defineChat } from "../../src/core/define_chat.js";
import { defineInbox } from "../../src/inbox/define_inbox.js";
import { defineNamedAgents } from "../../src/named_agents/define_named_agents.js";
import type { AgUiThreads } from "../../src/threads/ag_ui_threads.js";
import { defineThreads } from "../../src/threads/define_threads.js";
import { SKILLS_MENU_STYLES } from "../../src/ui/composer/skills_menu_styles.js";
import { SUBAGENT_CONTROL_STYLES } from "../../src/ui/progress/subagent_control_styles.js";
import { SKILL_EDITOR_STYLES } from "../../src/ui/skill_editor/skill_editor_styles.js";

/**
 * A host's `::part()` rule that sets `display` outranks a plain rule inside the
 * shadow root, so what an element hides stays hidden only by an important one.
 */

beforeAll(() => {
  defineChat();
  defineThreads();
  defineInbox();
  defineAnswer();
  defineConnectors();
  defineNamedAgents();
});

afterEach(() => {
  document.body.replaceChildren();
});

function hostRule(css: string): void {
  const style = document.createElement("style");
  style.textContent = css;
  document.body.append(style);
}

const shadow = (element: Element): ShadowRoot => element.shadowRoot as ShadowRoot;

const displayOf = (root: ShadowRoot, selector: string): string =>
  getComputedStyle(root.querySelector(selector) as Element).display;

/** A thread list over one stored conversation, bound to a chat. */
async function threadList(): Promise<AgUiThreads> {
  const list = document.createElement(THREADS_TAG) as AgUiThreads;
  list.setAttribute("for", "chat");
  const chat = document.createElement(ELEMENT_TAG) as AgUiChat;
  chat.id = "chat";
  chat.setAttribute("endpoint", "/agent/");
  const inner = new SessionStorageStore("hidden-parts");
  chat.conversationStore = {
    threadId: () => inner.threadId(),
    loadMessages: (id) => inner.loadMessages(id),
    saveMessages: (id, messages) => inner.saveMessages(id, messages),
    loadCheckpoint: (id) => inner.loadCheckpoint(id),
    saveCheckpoint: (id, checkpoint) => inner.saveCheckpoint(id, checkpoint),
    clear: (id) => inner.clear(id),
    listThreads: () =>
      Promise.resolve([{ threadId: "t", title: "Figures", updatedAt: 0, preview: "" }]),
    setActiveThread: (id) => inner.setActiveThread(id),
    renameThread: (id, title) => inner.renameThread(id, title),
  };
  const restored = new Promise((resolve) => chat.addEventListener("ag-ui-thread", resolve));
  document.body.append(list, chat);
  await restored;
  await list.refresh();
  return list;
}

/** A class list, the part where it differs from the first class, and the panel class around it. */
type Node = readonly [classes: string, part?: string, within?: string];

const CHAT_NODES: readonly Node[] = [
  ["approval-always"],
  ["approval-args"],
  ["approval-error"],
  ["approval-field", "approval-field"],
  ["approval-fields"],
  ["approval-modes"],
  ["attach-btn", "attach-button"],
  ["attachment-note"],
  ["attachment-tray"],
  ["bar-place"],
  ["child-report"],
  ["child-report-toggle"],
  ["child-session-link"],
  ["composer-counter"],
  ["confirm-args"],
  ["connect-row", "connector-connect"],
  ["drawer-filter"],
  ["empty"],
  ["enqueued-messages"],
  ["launcher-badge"],
  ["mcp-app-view-exit", "mcp-app-exit"],
  ["message message--failed", "message"],
  ["message-failed-icon"],
  ["model-file"],
  ["model-file-image"],
  ["model-file-row"],
  ["panel-view"],
  ["parent-breadcrumb"],
  ["place"],
  ["place-detail"],
  ["place-icon"],
  ["place-toggle"],
  ["queued"],
  ["quote-selection"],
  ["reference"],
  ["sheet-strip-badge"],
  ["skill-chips"],
  ["skill-hint"],
  ["skill-palette"],
  ["subagent-actions"],
  ["skill-editor-btn subagent-answer", "subagent-answer"],
  ["skill-editor-btn subagent-cancel", "subagent-cancel"],
  ["subagent-control-error"],
  ["subagent-controls"],
  ["subagent-question"],
  ["subagent-reply"],
  ["skill-editor-btn subagent-steer", "subagent-steer"],
  ["subagent-steps"],
  ["skill-editor-btn subagent-stop", "subagent-stop"],
  ["thoughts-body"],
  ["tool-call-decision", "tool-card-decision"],
  ["tool-call-field", "tool-card-field"],
  ["tool-call-fields", "tool-card-fields"],
  ["tool-call-rows", "tool-card-rows"],
  ["tool-call-section", "tool-card-section"],
  ["tool-call-section-head", "tool-card-section-head"],
  ["tool-group"],
  ["tool-group-head"],
  ["tool-group-list"],
  ["tool-group-meta"],
  ["tool-group-stop"],
  ["tool-group-stop-error"],
  ["a2ui-drawn", "a2ui-text-field-message"],
  ["panel-view-sub", "panel-view-sub", "panel-view"],
  ["panel-view-footer", "panel-view-footer", "panel-view"],
  ["skill-field-error", "editor-error", "panel-view"],
];

/** What the chat adopts only once the feature that draws these is used. */
function adoptLazyStyles(root: ShadowRoot): void {
  const sheets = [INPUT_STYLES, SKILLS_MENU_STYLES, SUBAGENT_CONTROL_STYLES, SKILL_EDITOR_STYLES];
  root.adoptedStyleSheets = [
    ...root.adoptedStyleSheets,
    ...sheets.map((css) => {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(css);
      return sheet;
    }),
  ];
}

const ELEMENT_NODES: readonly (readonly [tag: string, nodes: readonly Node[]])[] = [
  [ELEMENT_TAG, CHAT_NODES],
  [
    CONNECTORS_TAG,
    [
      ["panel-view"],
      ["panel-view-sub", "panel-view-sub", "panel-view"],
      ["panel-view-footer", "panel-view-footer", "panel-view"],
      ["header-btn", "header-button", "panel-view"],
    ],
  ],
  [
    NAMED_AGENTS_TAG,
    [
      ["panel-view"],
      ["header-btn", "header-button", "panel-view"],
      ["named-agent-section", "named-agent-section", "panel-view"],
      ["named-agent-reason", "named-agent-reason", "panel-view"],
      ["skill-form-error named-agent-error", "editor-error", "panel-view"],
      [
        "skill-field-hint named-agent-ask-unsaved",
        "editor-hint named-agent-ask-unsaved",
        "panel-view",
      ],
    ],
  ],
  [INBOX_TAG, [["badge"], ["panel"], ["list"], ["empty"], ["failed"]]],
  [ANSWER_TAG, [["panel"], ["status"], ["generate"], ["stop"]]],
  [THREADS_TAG, [["list"], ["empty"]]],
];

describe("a hidden node under a host's ::part() rule", () => {
  it("keeps a thread row's buttons hidden while the delete question is up", async () => {
    const list = await threadList();
    hostRule(`${THREADS_TAG}::part(row-button), ${THREADS_TAG}::part(delete) { display: flex; }`);
    const root = shadow(list);

    (root.querySelector(".delete") as HTMLButtonElement).click();

    expect(root.querySelector(".confirm")).not.toBeNull();
    expect([displayOf(root, ".row-main"), displayOf(root, ".delete")]).toEqual(["none", "none"]);
  });

  it("keeps the save control under a surface hidden until it is offered", () => {
    const chat = document.createElement(ELEMENT_TAG);
    chat.setAttribute("endpoint", "/agent/");
    document.body.append(chat);
    const control = new SaveControl({
      url: "/widgets/",
      threadId: "t",
      messageId: "m",
      request: () => Promise.reject(new Error("not asked")),
      strings: {},
      nextId: () => "id",
      onSaved: () => {},
      onPinned: undefined,
    });
    shadow(chat).append(control.element);
    hostRule(`${ELEMENT_TAG}::part(a2ui-save) { display: flex !important; }`);

    expect(control.element.hidden).toBe(true);
    expect(getComputedStyle(control.element).display).toBe("none");
  });

  it.each(ELEMENT_NODES)("stays hidden in %s", (tag, nodes) => {
    const element = document.createElement(tag);
    element.setAttribute("endpoint", "/agent/");
    document.body.append(element);
    if (tag === ELEMENT_TAG) {
      adoptLazyStyles(shadow(element));
    }

    const shown = nodes.filter(([classes, part = classes, within]) => {
      const node = document.createElement("div");
      node.className = classes;
      node.setAttribute("part", part);
      node.hidden = true;
      const holder = within === undefined ? shadow(element) : document.createElement("div");
      if (holder instanceof HTMLElement) {
        holder.className = within as string;
        shadow(element).append(holder);
      }
      holder.append(node);
      hostRule(`${tag}::part(${part}) { display: flex !important; }`);
      return getComputedStyle(node).display !== "none";
    });

    expect(shown.map(([classes]) => classes)).toEqual([]);
  });
});
