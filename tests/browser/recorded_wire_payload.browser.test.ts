/**
 * The wire seam, crossed for real: recorded server bytes into rendered DOM.
 *
 * Every other element-level test in this suite drives the subscriber through
 * `tests/helpers/fake_agent.ts`, which builds the callback params by hand and
 * casts them through `never`. That is the right tool for plumbing — it is fast,
 * it makes an interleaving easy to write, and the component's behaviour is what
 * those tests are about. What it cannot do is disagree with the component,
 * because both halves are written here. Rename a field on the wire and the fake
 * renames it too; the suite stays green and the browser breaks.
 *
 * So this file starts one layer earlier, at the bytes. It replays SSE bodies
 * recorded from the server side's own encoder (`scripts/record_wire_fixture.py`
 * writes `tests/fixtures/recorded_ag_ui_runs.json`; the fixture's frames are
 * verbatim `EventEncoder` output) through a stubbed `fetch`, and lets the real
 * `HttpAgent` decode them: SSE framing, JSON, chunk transformation, event
 * application, subscriber dispatch, render. Nothing between the recorded byte
 * and the asserted pixel is written by this repository's tests.
 *
 * **Why the browser project.** Two reasons, and the first is the finding's own
 * words — the drift this covers "surfaces only in a browser against a live
 * server", so an emulated DOM is the wrong place to go looking for it.
 * `HttpAgent` reads the response through `body.getReader()` and a `TextDecoder`,
 * which is real streaming machinery that happy-dom only approximates. The
 * second is the same reason the sanitisation tests live here: DOMPurify does
 * not sanitise under happy-dom, so an assertion that markdown from the wire
 * rendered as markdown cannot be evaluated there at all.
 *
 * **Why these events.** The protocol has thirty-three; a uniform sweep of all
 * of them would mostly pin events nothing in this package looks at. The corpus
 * covers the ones `AgUiClient`'s subscriber reads *fields* off, plus the two
 * activity payloads whose interior shape the server package owns (a chart spec
 * and a compaction summary), and the activities pydantic-ai's own AG-UI
 * adapter sends, recorded from its event stream rather than from django-ag-ui.
 * `RECORDED_EVENT_TYPES` states that cut so it cannot drift silently.
 */

import { EventType } from "@ag-ui/core";
import { EventSchemas } from "@ag-ui/core/schemas";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { DEFAULT_UI_STRINGS } from "../../src/ui/ui_strings.js";
import {
  corrupt,
  ENDPOINT,
  framesOf,
  payloadOf,
  RUNS,
  refusalOf,
  replay,
  replayRefusal,
  shadow,
  text,
} from "../helpers/recorded_wire.js";

/**
 * The events the corpus deliberately carries.
 *
 * Written out rather than derived from the fixture, for the same reason
 * `ag_ui_chat_charts.test.ts` pins the chart activity type as a literal:
 * comparing a recording against itself is a tautology. This is the list a
 * reviewer has to change on purpose.
 */
const RECORDED_EVENT_TYPES: readonly string[] = [
  "ACTIVITY_DELTA",
  "ACTIVITY_SNAPSHOT",
  "REASONING_END",
  "REASONING_MESSAGE_CONTENT",
  "REASONING_MESSAGE_END",
  "REASONING_MESSAGE_START",
  "REASONING_START",
  "RUN_ERROR",
  "RUN_FINISHED",
  "RUN_STARTED",
  "STATE_SNAPSHOT",
  "TEXT_MESSAGE_CONTENT",
  "TEXT_MESSAGE_END",
  "TEXT_MESSAGE_START",
  "TOOL_CALL_ARGS",
  "TOOL_CALL_END",
  "TOOL_CALL_RESULT",
  "TOOL_CALL_START",
];

/**
 * Mount a real `<ag-ui-chat>` with its real agent factory.
 *
 * Deliberately no `agentFactory` override: the element must build the same
 * `HttpAgent` it builds in production, or this test proves nothing about the
 * path production takes.
 */
function mount(attrs: Record<string, string> = {}): AgUiChat {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", ENDPOINT);
  for (const [key, value] of Object.entries(attrs)) {
    el.setAttribute(key, value);
  }
  document.body.appendChild(el);
  return el;
}

defineChat();

beforeEach(() => {
  document.body.replaceChildren();
  sessionStorage.clear();
  // Layout preferences are durable on purpose, so the per-tab clear no longer
  // reaches all of them. Without this a dragged position leaks into the next
  // test, which reads as a drag that travelled the wrong distance.
  localStorage.clear();
});

describe("the recorded corpus", () => {
  it("is framed the way the server's encoder frames it", () => {
    for (const frames of Object.values(RUNS)) {
      for (const frame of frames) {
        // `data: ` prefix, one JSON object, blank-line terminator. Asserted
        // rather than assumed because the parser silently drops a line it does
        // not recognise, so a mis-framed fixture would decode to *nothing* and
        // every render assertion below would fail for the wrong reason.
        expect(frame.startsWith("data: ")).toBe(true);
        expect(frame.endsWith("\n\n")).toBe(true);
        expect(typeof payloadOf(frame)["type"]).toBe("string");
      }
    }
  });

  it("validates field-for-field against the protocol's own schemas", () => {
    // `@ag-ui/client` does run these schemas on the HTTP path, but it runs them
    // one event at a time and *errors the stream* on the first rejection — so
    // against a live server a single drifted field reads as "the run failed",
    // with the offending name only in a console. Checking the whole corpus up
    // front instead turns that into a list of exactly which events drifted and
    // which of their fields, before a single byte is replayed.
    // Collected rather than asserted frame by frame, so a failure names every
    // event that drifted at once instead of only the first.
    const rejected: string[] = [];
    for (const [run, frames] of Object.entries(RUNS)) {
      for (const frame of frames) {
        const payload = payloadOf(frame);
        const result = EventSchemas.safeParse(payload);
        if (!result.success) {
          const issues = result.error.issues.map((i) => `${i.path.join(".")} ${i.message}`);
          rejected.push(`${run} / ${payload["type"] as string}: ${issues.join("; ")}`);
        }
      }
    }
    expect(rejected).toEqual([]);
  });

  it("covers the declared cut of the protocol, and nothing outside it", () => {
    const present = new Set<string>();
    for (const frames of Object.values(RUNS)) {
      for (const frame of frames) {
        present.add(payloadOf(frame)["type"] as string);
      }
    }
    expect([...present].sort()).toEqual([...RECORDED_EVENT_TYPES]);
    // Every recorded name is one the shared cross-repo contract knows about, so
    // this corpus can never drift into pinning an event that no longer exists.
    const known = new Set<string>(Object.values(EventType).filter((v) => typeof v === "string"));
    expect(RECORDED_EVENT_TYPES.filter((name) => !known.has(name))).toEqual([]);
  });
});

describe("an ordinary run, decoded from recorded bytes", () => {
  it("renders reasoning, a server tool, a chart, a notice and the answer", async () => {
    const el = mount();
    el.enableCharts(["activity"]);
    await replay(el, framesOf("ordinary"));

    // REASONING_MESSAGE_CONTENT.delta, accumulated by the client. Asserted on
    // the first delta rather than the whole reasoning text: `@ag-ui/client`
    // hands a content subscriber the buffer *before* the announced delta is
    // appended, so the trailing one has not landed at the point this element
    // last redraws. That gap is real and belongs to the client layer, not to
    // this fixture; a `toContain` states what is both true and correct now, and
    // stays true once the trailing delta arrives too.
    expect(text(el, ".thoughts-body")).toContain("Checking the order table");

    // TOOL_CALL_START.toolCallName, and the two TOOL_CALL_ARGS deltas joined
    // into one argument object. A single-frame payload would not prove the join.
    expect(text(el, ".tool-call-name")).toContain("Query orders");
    expect(text(el, ".tool-call-args").toLowerCase()).toContain("week");
    expect(text(el, ".tool-call-args")).toContain("current");
    // TOOL_CALL_RESULT.content — the field the fake helper's comment names.
    expect(text(el, ".tool-call-result")).toContain("3 orders on Mon");
    expect(shadow(el).querySelector(".tool-call")?.getAttribute("data-status")).toBe("done");

    // ACTIVITY_SNAPSHOT with the server's compaction content shape.
    expect(text(el, ".run-notice--compaction")).toContain("8");

    // ACTIVITY_SNAPSHOT with the server's chart content shape, then the
    // ACTIVITY_DELTA's JSON Patch applied on top of it.
    expect(text(el, ".chart-title")).toBe("Orders this week");
    const bars = shadow(el).querySelectorAll<SVGRectElement>(".chart-block rect");
    expect(bars).toHaveLength(3);
    const heights = [...bars].map((bar) => Number(bar.getAttribute("height")));
    // Snapshot points were [3, 5, 4]; the patch replaced them with [9, 1, 4].
    // Monday taller than Tuesday is only true after the patch landed.
    expect(heights[0]).toBeGreaterThan(heights[1] as number);

    // STATE_SNAPSHOT.snapshot, applied by the agent rather than by this package.
    expect(el.sharedState).toEqual({ selectedWeek: "current" });

    // TEXT_MESSAGE_CONTENT deltas, accumulated and rendered as markdown. The
    // `<strong>` is the half happy-dom cannot evaluate.
    const bubbles = shadow(el).querySelectorAll(".message");
    const answer = bubbles[bubbles.length - 1];
    expect(answer?.textContent).toContain("Orders are up on Tuesday.");
    expect(answer?.querySelector("strong")?.textContent).toBe("up");
  });
});

describe("pydantic-ai's own adapter activities, decoded from its recorded bytes", () => {
  // Literals, not the exported constant: these are the names on the wire.
  const ADAPTER_TYPES = [
    "pydantic_ai_enqueued_messages",
    "mcp-apps",
    "pydantic_ai_compaction",
    "pydantic_ai_tool_availability_delta",
    "pydantic_ai_model_settings_delta",
    "pydantic_ai_capability_load_delta",
  ];
  const MODEL_RECORDS = ADAPTER_TYPES.slice(2);
  const HOSTILE = '<img src="x" onerror="globalThis.hostileRan = true">';

  /** The run's frames, an ACTIVITY_SNAPSHOT's content rewritten where `edit` says. */
  function withContent(
    activityType: string,
    edit: (content: Record<string, unknown>) => void,
  ): readonly string[] {
    return corrupt(framesOf("adapterActivities"), "ACTIVITY_SNAPSHOT", (payload) => {
      if (payload["activityType"] === activityType) {
        edit(payload["content"] as Record<string, unknown>);
      }
    });
  }

  it("records every type the adapter sends, from its own stream", () => {
    const sent = framesOf("adapterActivities")
      .map(payloadOf)
      .filter((payload) => payload["type"] === "ACTIVITY_SNAPSHOT")
      .map((payload) => payload["activityType"]);
    expect([...sent].sort()).toEqual([...ADAPTER_TYPES].sort());
  });

  it("leaves none of them unhandled, warns about none, and finishes the run", async () => {
    const warn = vi.spyOn(console, "warn");
    try {
      const el = mount();
      await replay(el, framesOf("adapterActivities"));

      expect(el.unhandledActivityTypes.filter((type) => ADAPTER_TYPES.includes(type))).toEqual([]);
      expect(warn).not.toHaveBeenCalled();
      expect(el.running).toBe(false);
      const answers = shadow(el).querySelectorAll(".message--assistant");
      expect(answers[answers.length - 1]?.textContent).toContain("Twelve orders this week");
    } finally {
      warn.mockRestore();
    }
  });

  it("draws nothing at all for the four records meant for the model", async () => {
    const full = mount();
    await replay(full, framesOf("adapterActivities"));
    const drawn = shadow(full).querySelector(".messages")?.innerHTML;

    document.body.replaceChildren();
    sessionStorage.clear();
    const without = mount();
    await replay(
      without,
      framesOf("adapterActivities").filter(
        (frame) => !MODEL_RECORDS.includes(payloadOf(frame)["activityType"] as string),
      ),
    );

    expect(drawn).toBe(shadow(without).querySelector(".messages")?.innerHTML);
  });

  it("draws the enqueued user text as a user bubble, right-aligned in the answer", async () => {
    const el = mount({ "data-start-open": "" });
    await replay(el, framesOf("adapterActivities"));

    const group = shadow(el).querySelector<HTMLElement>(".answer:has(.enqueued-messages)");
    const bubble = group?.querySelector<HTMLElement>(".enqueued-messages > .message--user");
    // The adapter dumped the user prompt verbatim, markup and all: text, not HTML.
    expect(bubble?.textContent).toBe("Compare with <b>last</b> week");
    expect(bubble?.querySelector("b")).toBeNull();
    expect(getComputedStyle(bubble as HTMLElement).backgroundColor).toBe(
      getComputedStyle(
        shadow(el).querySelector(".message--user:not(.enqueued-messages *)") as Element,
      ).backgroundColor,
    );
    const outer = (group as HTMLElement).getBoundingClientRect();
    const inner = (bubble as HTMLElement).getBoundingClientRect();
    expect(inner.width).toBeGreaterThan(0);
    expect(inner.width).toBeLessThan(outer.width);
    expect(Math.abs(outer.right - inner.right)).toBeLessThan(1);
    expect(text(el, ".enqueued-messages-note")).toBe(DEFAULT_UI_STRINGS.enqueuedMessages);
  });

  it("draws the MCP App placeholder naming the view's URI", async () => {
    const el = mount();
    await replay(el, framesOf("adapterActivities"));

    expect(text(el, ".run-notice--mcp-app .run-notice-text")).toBe(
      DEFAULT_UI_STRINGS.mcpAppUnsupported.replace("{uri}", "ui://sales/week.html"),
    );
  });

  // The first user bubble that lives inside an answer group: each theme, with
  // and without the well, has to draw it as it draws the user's own turn.
  for (const theme of ["", "classic", "code", "soft", "ledger"]) {
    for (const well of [false, true]) {
      it(`draws it as the user's own bubble under theme "${theme}", well ${well}`, async () => {
        const attrs: Record<string, string> = { "data-start-open": "", theme };
        if (well) {
          attrs["data-answer-well"] = "";
        }
        const el = mount(attrs);
        await replay(el, framesOf("adapterActivities"));

        const queued = shadow(el).querySelector(".enqueued-messages > .message--user");
        const own = shadow(el).querySelector(".message--user:not(.enqueued-messages *)");
        const [a, b] = [getComputedStyle(queued as Element), getComputedStyle(own as Element)];
        for (const property of [
          "backgroundColor",
          "color",
          "borderTopLeftRadius",
          "borderBottomRightRadius",
          "borderLeftWidth",
          "fontWeight",
          "paddingLeft",
        ] as const) {
          expect([property, a[property]]).toEqual([property, b[property]]);
        }
        const group = (queued as HTMLElement).closest(".answer") as HTMLElement;
        const inner = (queued as HTMLElement).getBoundingClientRect();
        const outer = group.getBoundingClientRect();
        const padding = Number.parseFloat(getComputedStyle(group).paddingRight);
        const border = Number.parseFloat(getComputedStyle(group).borderRightWidth);
        expect(inner.width).toBeGreaterThan(0);
        expect(Math.abs(outer.right - padding - border - inner.right)).toBeLessThan(1);
      });
    }
  }

  it("puts markup in either as text, never as elements", async () => {
    const frames = corrupt(
      withContent("mcp-apps", (content) => {
        content["resourceUri"] = HOSTILE;
      }),
      "ACTIVITY_SNAPSHOT",
      (payload) => {
        if (payload["activityType"] === "pydantic_ai_enqueued_messages") {
          payload["content"] = { messages: [{ id: "u1", role: "user", content: HOSTILE }] };
        }
      },
    );
    const el = mount();
    await replay(el, frames);

    expect(text(el, ".enqueued-messages .message--user")).toBe(HOSTILE);
    expect(text(el, ".run-notice--mcp-app .run-notice-text")).toContain(HOSTILE);
    expect(shadow(el).querySelector(".answer img")).toBeNull();
    expect((globalThis as { hostileRan?: boolean }).hostileRan).toBeUndefined();
  });
});

describe("a run the server aborts, decoded from recorded bytes", () => {
  it("words RUN_ERROR by its code, the generic text for one it does not know", async () => {
    // The recording's code is `upstream_timeout`, which no server of this family sends.
    const el = mount();
    await replay(el, framesOf("failed"));

    const bubbles = shadow(el).querySelectorAll(".message");
    const failed = bubbles[bubbles.length - 1]?.textContent;
    expect(failed).toContain(DEFAULT_UI_STRINGS.runErrorFailed);
    expect(failed).not.toContain("The upstream model timed out");
  });
});

describe("a run refused for an over-long identifier, decoded from recorded bytes", () => {
  it("shows the server's own message and offers a new conversation", async () => {
    const el = mount();
    await replay(el, framesOf("identifierTooLong"));

    const bubbles = shadow(el).querySelectorAll(".message");
    const failed = bubbles[bubbles.length - 1]?.textContent;
    expect(failed).toContain("thread_id is 300 characters, over its 255-character limit");
    expect(failed).not.toContain(DEFAULT_UI_STRINGS.runErrorFailed);
    expect(text(el, ".run-error-offer")).toBe(DEFAULT_UI_STRINGS.runErrorNewChat);
  });

  // django-ag-ui's view refuses an id over the store's limit before any stream
  // opens, with a 400 whose JSON body carries the code; the real client turns
  // it into a rejection, which has to read as the coded RUN_ERROR above does.
  it("draws the same message and offer for the view's preflight 400", async () => {
    const refusal = refusalOf("identifierTooLongPreflight");
    expect(refusal.status).toBe(400);
    const el = mount();
    await replayRefusal(el, refusal);

    const bubbles = shadow(el).querySelectorAll(".message");
    const failed = bubbles[bubbles.length - 1]?.textContent;
    expect(failed).toContain("thread_id is 300 characters, over its 255-character limit");
    expect(failed).not.toContain("HTTP 400");
    expect(text(el, ".run-error-offer")).toBe(DEFAULT_UI_STRINGS.runErrorNewChat);
  });

  it("offers nothing after a failure whose code is not identifier_too_long", async () => {
    const el = mount();
    await replay(el, framesOf("failed"));
    expect(shadow(el).querySelector(".run-error-offer")).toBeNull();
  });
});

describe("a run that reports its token usage, decoded from recorded bytes", () => {
  it("draws the usage line from RUN_FINISHED.usage when show-usage is set", async () => {
    // `HttpAgent` strips keys its schema does not declare, so a line here means
    // the real client carried `usage` through to the subscriber.
    const el = mount({ "show-usage": "" });
    await replay(el, framesOf("usage"));
    expect(text(el, ".usage-line")).toBe("1,234 in · 567 out tokens");
  });

  it("draws nothing without show-usage", async () => {
    const el = mount();
    await replay(el, framesOf("usage"));
    expect(shadow(el).querySelector(".usage-line")).toBeNull();
  });
});

describe("a server tool that failed, decoded from recorded bytes", () => {
  it("settles the card as an error from the outcome the server stamped", async () => {
    // Stamped by the server package's own helper, which writes the outcome on
    // two carriers. `@ag-ui/client` 1.0 strips the top-level copy before any
    // subscriber runs and keeps the one in `metadata`, so this card is red only
    // if the element reads the carrier that survives the real client.
    const el = mount();
    await replay(el, framesOf("refused"));

    const card = shadow(el).querySelector(".tool-call");
    expect(card?.getAttribute("data-status")).toBe("error");
    expect(text(el, ".tool-call-result")).toContain("Aula is already booked at that time");
  });
});

describe("a gated tool that deferred, decoded from recorded bytes", () => {
  it("reads the interrupt out of RUN_FINISHED's outcome object", async () => {
    // The terminal event the fakes flatten hardest: on the wire `outcome` is an
    // object carrying its own discriminator and a list of interrupts, each with
    // an id, a reason, a prompt and the call it gates. The fake helper writes
    // `{ outcome: "interrupt", interrupts }` — a shape no server ever sends.
    const el = mount();
    await replay(el, framesOf("deferred"));

    const card = shadow(el).querySelector(".tool-call");
    expect(card?.getAttribute("data-status")).toBe("deferred");
    expect(text(el, ".tool-call-approval .approval")).toContain("Delete order 41?");
  });
});

describe("field-level drift is visible from here", () => {
  it("catches a renamed field at the schema, and again at the render", async () => {
    // The finding's scenario, run forwards: the protocol renames a field, the
    // server follows, and this repository does not. Both halves of the guard
    // must fire, because either alone can rot — a schema check with no render
    // behind it pins a name nothing reads, and a render check with no schema
    // behind it cannot say *why* the pixel went missing. Note what the render
    // half actually shows: the drift does not degrade the card, it takes the
    // whole run down, because the client errors the stream on a rejected event.
    const drifted = corrupt(framesOf("ordinary"), "TOOL_CALL_START", (payload) => {
      payload["toolName"] = payload["toolCallName"];
      delete payload["toolCallName"];
    });
    const offending = drifted
      .map(payloadOf)
      .filter((payload) => payload["type"] === "TOOL_CALL_START");
    expect(offending).toHaveLength(1);
    expect(EventSchemas.safeParse(offending[0]).success).toBe(false);

    const el = mount();
    await replay(el, drifted);
    expect(text(el, ".tool-call-name")).not.toContain("Query orders");
  });

  it("catches a dropped required field at the schema, and again at the render", async () => {
    const drifted = corrupt(framesOf("ordinary"), "TOOL_CALL_RESULT", (payload) => {
      delete payload["content"];
    });
    const offending = drifted
      .map(payloadOf)
      .filter((payload) => payload["type"] === "TOOL_CALL_RESULT");
    expect(offending).toHaveLength(1);
    expect(EventSchemas.safeParse(offending[0]).success).toBe(false);

    const el = mount();
    await replay(el, drifted);
    expect(text(el, ".tool-call-result")).not.toContain("3 orders on Mon");
  });
});
