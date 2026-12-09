import { Ajv2020 } from "ajv/dist/2020.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import schema from "../docs/contract/answers.schema.json";
import type { AgUiAnswer } from "../src/answer/ag_ui_answer.js";
import { defineAnswer } from "../src/answer/define_answer.js";
import { ANSWER_TAG } from "../src/constants.js";
import recorded from "./fixtures/answers.json";

type Def = "answer" | "busy" | "error";
type Captured = { status: number; content_type: string; body: string };

const fixture = recorded as Record<string, unknown>;

// Every top-level key of the fixture: the schema body its JSON answer carries, or null when it
// is not a JSON body (recorder metadata, an AG-UI event stream, a stream probe).
const BODIES: Record<string, Def | null> = {
  generator: null,
  djangoAgUi: null,
  get404: "error",
  postStream: null,
  getDone: "answer",
  postCurrent: "answer",
  getRunning: "answer",
  post409: "busy",
  eventsLiveProbe: null,
  eventsReplay: null,
  postRegenerate: null,
  sharedGetRunning: "answer",
  sharedEventsReplay: null,
  sharedGetDone: "answer",
  sharedPost403: "error",
};

const bodies = Object.entries(BODIES).flatMap(([key, def]) => {
  if (def === null) {
    return [];
  }
  const captured = fixture[key] as Captured;
  return [{ key, def, captured, body: JSON.parse(captured.body) as Record<string, unknown> }];
});

function validator(source: object): (def: Def, body: unknown) => string | null {
  const ajv = new Ajv2020({ allErrors: true });
  ajv.addSchema(source);
  return (def, body) => {
    const validate = ajv.getSchema(`${schema.$id}#/$defs/${def}`);
    if (validate === undefined) {
      throw new Error(`no $defs/${def}`);
    }
    return validate(body) ? null : ajv.errorsText(validate.errors);
  };
}

function mutated(key: string): object {
  const copy = structuredClone(schema) as { $defs: Record<Def, { required: string[] }> };
  copy.$defs.answer.required.push(key);
  return copy;
}

describe("answers.schema.json against the recorded django-ag-ui bodies", () => {
  it("names every key of the fixture, so a newly recorded body cannot go unchecked", () => {
    expect(Object.keys(BODIES).sort()).toEqual(Object.keys(fixture).sort());
  });

  it.each(bodies)("$key validates as $def", ({ def, body }) => {
    expect(validator(schema)(def, body)).toBeNull();
  });

  it.each(["run_id", "message_id"])(
    "a recorded answer without %s still validates, and fails a schema that requires it",
    (key) => {
      const done = bodies.find((entry) => entry.key === "getDone")?.body ?? {};
      const { [key]: _sent, ...older } = done;
      expect(validator(schema)("answer", older)).toBeNull();
      expect(validator(mutated(key))("answer", older)).not.toBeNull();
      expect(validator(mutated(key))("answer", done)).toBeNull();
    },
  );

  it("records both ids in a done answer", () => {
    const done = bodies.find((entry) => entry.key === "getDone")?.body;
    expect([typeof done?.["run_id"], typeof done?.["message_id"]]).toEqual(["string", "string"]);
  });

  it("requires text on a done answer only, since a running one is followed, not shown", () => {
    const check = validator(schema);
    const { text: _done, ...doneBare } =
      bodies.find((entry) => entry.key === "getDone")?.body ?? {};
    const { text: _run, ...runningBare } =
      bodies.find((entry) => entry.key === "getRunning")?.body ?? {};
    expect(check("answer", doneBare)).not.toBeNull();
    expect(check("answer", runningBare)).toBeNull();
  });

  it("takes run_id and message_id as a string or null", () => {
    const done = bodies.find((entry) => entry.key === "getDone")?.body;
    const check = validator(schema);
    expect(check("answer", { ...done, run_id: "r1", message_id: "m1" })).toBeNull();
    expect(check("answer", { ...done, run_id: null, message_id: null })).toBeNull();
    expect(check("answer", { ...done, run_id: 1 })).not.toBeNull();
  });
});

describe("<ag-ui-answer> accepts the recorded done answers", () => {
  afterEach(() => {
    document.body.replaceChildren();
    vi.unstubAllGlobals();
  });

  it.each(bodies.filter((entry) => entry.def === "answer" && entry.body["status"] === "done"))(
    "$key shows its text",
    async ({ captured, body }) => {
      vi.stubGlobal(
        "fetch",
        vi.fn(
          async () =>
            new Response(captured.body, {
              status: captured.status,
              headers: { "Content-Type": captured.content_type },
            }),
        ),
      );
      defineAnswer();
      const element = document.createElement(ANSWER_TAG) as AgUiAnswer;
      for (const [name, value] of Object.entries({ src: "/a/", skill: "s", subject: "42" })) {
        element.setAttribute(name, value);
      }
      document.body.append(element);
      (element.shadowRoot as ShadowRoot).querySelector<HTMLElement>('[part="trigger"]')?.click();
      await vi.waitFor(() => {
        expect(element.state).toBe("done");
      });
      const shown = element.shadowRoot?.querySelector('[part="body"]')?.textContent ?? "";
      const words = String(body["text"]).replace(/[*_]/g, "");
      expect(shown).toContain(words);
    },
  );
});
