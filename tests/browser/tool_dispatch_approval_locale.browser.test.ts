/**
 * The language an approval card draws a call's dates and fractions in: the chat's,
 * as the tool card above it does, so one value never reads two ways.
 *
 * In Chromium, where `navigator.language` and `Intl`'s default are a browser's own.
 * The catalog is the one recorded from django-spec-agents, shared with the
 * happy-dom suite.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import type { ApprovalRequest } from "../../src/ui/interrupts/approval_card.js";
import fixture from "../fixtures/tool_arguments.json";
import { makeFakeAgent } from "../helpers/fake_agent.js";

const DAY = "2024-03-01";

/** `file_ticket` has catalog displays; `ping` has none. */
const DISPLAYED = { due_date: DAY, hours: 1.5 };
const UNDISPLAYED = { hours: 1.5 };

let pageLang: string | null = null;

beforeEach(() => {
  document.body.innerHTML = "";
  sessionStorage.clear();
  pageLang = document.documentElement.getAttribute("lang");
  document.documentElement.removeAttribute("lang");
  defineChat();
});

afterEach(() => {
  if (pageLang !== null) {
    document.documentElement.setAttribute("lang", pageLang);
  }
  vi.unstubAllGlobals();
});

async function settle(): Promise<void> {
  for (let i = 0; i < 20; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

/** Run one gated call of `toolName` under approveWithEdits, up to its approval card. */
async function gate(
  toolName: string,
  args: Record<string, unknown>,
  configure: (el: AgUiChat) => void = () => {},
): Promise<ShadowRoot> {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({ json: () => Promise.resolve(fixture.catalog) }),
  );
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("data-start-open", "");
  el.setAttribute("data-tool-display", "full");
  el.setAttribute("data-tools-url", "/agent/tools/");
  el.approveWithEdits = true;
  el.agentFactory = () =>
    makeFakeAgent({
      script: (emit, params) => {
        emit.runStart();
        if (params.resume !== undefined) {
          emit.runEnd();
          return;
        }
        emit.toolCall("call-1", toolName, args);
        emit.interrupt([{ id: "int-1", reason: "tool_call", toolCallId: "call-1" } as never]);
      },
    }).agent;
  document.body.append(el);
  await settle();
  // Set once the element is up: the locale is read when a card is drawn, not at mount.
  configure(el);
  const root = el.shadowRoot as ShadowRoot;
  const input = root.querySelector<HTMLTextAreaElement>(".input") as HTMLTextAreaElement;
  input.value = "go";
  root.querySelector<HTMLButtonElement>(".send")?.click();
  await settle();
  return root;
}

/** The words one argument reads as, in the tool card's region or the approval card's list. */
function drawn(
  root: ShadowRoot,
  region: ".tool-call-args" | ".approval-edit",
  key: string,
): string {
  const cell = root.querySelector(`${region} [data-key="${key}"] .tool-call-field-value`);
  if (cell === null) {
    throw new Error(`no ${key} in ${region}`);
  }
  return cell.textContent ?? "";
}

function german(el: AgUiChat): void {
  el.lang = "de-DE";
}

describe("the approval card of a call that can be edited", () => {
  it("draws a date and a fraction in the chat's language, as the tool card does", async () => {
    const root = await gate("file_ticket", DISPLAYED, german);

    expect(drawn(root, ".tool-call-args", "due_date")).toBe("01.03.2024");
    expect(drawn(root, ".approval-edit", "due_date")).toBe("01.03.2024");
    expect(drawn(root, ".tool-call-args", "hours")).toBe("1,5");
    expect(drawn(root, ".approval-edit", "hours")).toBe("1,5");
  });

  it("draws a fraction of a tool without argument displays in the chat's language", async () => {
    const root = await gate("ping", UNDISPLAYED, german);

    expect(drawn(root, ".tool-call-args", "hours")).toBe("1,5");
    expect(drawn(root, ".approval-edit", "hours")).toBe("1,5");
  });

  it("draws in the browser's language where the chat sets none", async () => {
    const root = await gate("file_ticket", DISPLAYED);
    const day = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeZone: "UTC" });
    const hours = new Intl.NumberFormat(undefined).format(1.5);

    expect(drawn(root, ".approval-edit", "due_date")).toBe(day.format(new Date(DAY)));
    expect(drawn(root, ".approval-edit", "hours")).toBe(hours);
    // The premise of the German cases: the test browser reads neither value that way.
    expect(day.format(new Date(DAY))).not.toBe("01.03.2024");
    expect(hours).not.toBe("1,5");
  });

  it("hands a host's own renderer the arguments as sent, with no locale or display", async () => {
    const asked: [ApprovalRequest, string[]][] = [];
    await gate("file_ticket", DISPLAYED, (el) => {
      german(el);
      el.approvalRenderer = (request, options) => {
        asked.push([request, Object.keys(options)]);
        return Promise.resolve(true);
      };
    });

    expect(asked).toEqual([[{ toolName: "file_ticket", args: DISPLAYED }, ["signal"]]]);
  });
});
