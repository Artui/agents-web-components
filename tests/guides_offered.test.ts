import { beforeEach, describe, expect, it } from "vitest";

import {
  CUSTOM_AGENT_EVENT,
  ELEMENT_TAG,
  GUIDES_OFFERED_CUSTOM_NAME,
  LOAD_CAPABILITY_TOOL,
} from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import type { CustomAgentDetail } from "../src/core/events/custom_agent_detail.js";
import type { UiStrings } from "../src/ui/ui_strings.js";
import recorded from "./fixtures/guides_offered.json";
import { type Emit, makeFakeAgent } from "./helpers/fake_agent.js";

defineChat();

type Turn = (emit: Emit) => void;

const FIRST = recorded.firstRunOffered;
const SECOND = recorded.secondRunOffered;
const REFUND = FIRST.value.names[0] as string;
const SHIPPING = SECOND.value.names[0] as string;
const SKILL = "summarise";

/** The event as the server sent it on a run's wire. */
function offer(emit: Emit, event: { name: string; value: unknown }): void {
  emit.custom(event.name, event.value);
}

/** Mount a chat whose n-th interaction plays `turns[n]` on the round a user message opens. */
function mount(turns: readonly Turn[], strings: Partial<UiStrings> = {}): AgUiChat {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.strings = strings;
  let calls = 0;
  const handle = makeFakeAgent({
    script: (emit) => {
      if (handle.messages.at(-1)?.role === "user") {
        turns[calls]?.(emit);
        calls += 1;
      }
    },
  });
  el.agentFactory = () => handle.agent;
  document.body.appendChild(el);
  return el;
}

function shadow(el: AgUiChat): ShadowRoot {
  return el.shadowRoot as ShadowRoot;
}

async function flush(): Promise<void> {
  for (let i = 0; i < 8; i += 1) {
    await Promise.resolve();
  }
}

async function send(el: AgUiChat, text: string): Promise<void> {
  const input = shadow(el).querySelector<HTMLTextAreaElement>(".input") as HTMLTextAreaElement;
  input.value = text;
  shadow(el).querySelector<HTMLButtonElement>(".send")?.click();
  await flush();
}

function notices(el: AgUiChat, kind: string): string[] {
  return [...shadow(el).querySelectorAll(`.run-notice--${kind} .run-notice-text`)].map(
    (node) => node.textContent ?? "",
  );
}

function load(emit: Emit, id: string, name: string): void {
  emit.toolCall(id, LOAD_CAPABILITY_TOOL, { id: name });
}

describe("the guides a run offered", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    sessionStorage.clear();
  });

  it("reads the event the released server recorded", () => {
    expect(FIRST).toMatchObject({ type: "CUSTOM", name: GUIDES_OFFERED_CUSTOM_NAME });
    expect(FIRST.value).toEqual({ names: [REFUND] });
    expect(SECOND.name).toBe(GUIDES_OFFERED_CUSTOM_NAME);
    expect(recorded.threadAfterSecondRun.body.guides_offered).toEqual([REFUND, SHIPPING]);
    expect(recorded.noGuideRunOffered).toEqual([]);
  });

  it("draws a load of an offered guide as reading it, and any other load as a skill", async () => {
    const el = mount([
      (emit) => {
        offer(emit, FIRST);
        load(emit, "c1", REFUND);
        load(emit, "c2", SKILL);
      },
    ]);
    await send(el, "hi");
    expect(notices(el, "guide")).toEqual([`Reading the guide ${REFUND}`]);
    expect(notices(el, "skill")).toEqual([`Using skill ${SKILL}`]);
    expect(shadow(el).querySelector(".tool-call")).toBeNull();
  });

  it("draws every load as a skill when no run offered guides", async () => {
    const el = mount([
      (emit) => {
        load(emit, "c1", REFUND);
        load(emit, "c2", SKILL);
      },
    ]);
    await send(el, "hi");
    expect(notices(el, "guide")).toEqual([]);
    expect(notices(el, "skill")).toEqual([`Using skill ${REFUND}`, `Using skill ${SKILL}`]);
  });

  it("keeps a guide offered on an earlier run of the thread", async () => {
    const el = mount([
      (emit) => offer(emit, FIRST),
      (emit) => {
        offer(emit, SECOND);
        load(emit, "c1", REFUND);
        load(emit, "c2", SHIPPING);
      },
    ]);
    await send(el, "one");
    await send(el, "two");
    expect(notices(el, "guide")).toEqual([
      `Reading the guide ${REFUND}`,
      `Reading the guide ${SHIPPING}`,
    ]);
  });

  it("does not carry a thread's guides into a new chat", async () => {
    const el = mount([(emit) => offer(emit, FIRST), (emit) => load(emit, "c1", REFUND)]);
    await send(el, "one");
    el.newChat();
    await flush();
    await send(el, "two");
    expect(notices(el, "guide")).toEqual([]);
    expect(notices(el, "skill")).toEqual([`Using skill ${REFUND}`]);
  });

  it("ignores a malformed value and still hands the event to the page", async () => {
    const seen: unknown[] = [];
    const el = mount([
      (emit) => {
        emit.custom(FIRST.name, null);
        emit.custom(FIRST.name, { ...FIRST.value, names: REFUND });
        emit.custom(FIRST.name, { ...SECOND.value, names: [7, SHIPPING] });
        load(emit, "c1", REFUND);
        load(emit, "c2", SHIPPING);
      },
    ]);
    el.addEventListener(CUSTOM_AGENT_EVENT, (event) => {
      seen.push((event as CustomEvent<CustomAgentDetail>).detail.value);
    });
    await send(el, "hi");
    expect(seen).toHaveLength(3);
    expect(notices(el, "skill")).toEqual([`Using skill ${REFUND}`]);
    expect(notices(el, "guide")).toEqual([`Reading the guide ${SHIPPING}`]);
  });

  it("takes an overridden readingGuide string", async () => {
    const el = mount(
      [
        (emit) => {
          offer(emit, FIRST);
          load(emit, "c1", REFUND);
        },
      ],
      { readingGuide: "Leyendo la guía {name}" },
    );
    await send(el, "hi");
    expect(notices(el, "guide")).toEqual([`Leyendo la guía ${REFUND}`]);
  });
});
