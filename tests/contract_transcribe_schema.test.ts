import { afterEach, describe, expect, it, vi } from "vitest";
import schema from "../docs/contract/transcribe.schema.json";
import { transcribeAudio } from "../src/core/transcribe_audio.js";
import recorded from "./fixtures/transcribe.json";
import { type Case, validatorFor, withRequired } from "./helpers/contract_schema.js";

const answers = recorded.answers as Record<string, { status: number; body: unknown }>;
const DEFS: Record<string, string> = {
  transcribed: "transcript",
  missingAudio: "error",
  tooLarge: "error",
  typeRefused: "error",
  throttled: "error",
  unauthenticated: "error",
  disabled: "error",
};
const cases: (Case & { status: number })[] = Object.entries(DEFS).map(([key, def]) => {
  const answer = answers[key] as { status: number; body: unknown };
  return { key, def, body: answer.body, status: answer.status };
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function serve(status: number, body: unknown): void {
  vi.stubGlobal("fetch", async () => new Response(JSON.stringify(body), { status }));
}

describe("transcribe.schema.json against the recorded django-ag-ui bodies", () => {
  it("names every recorded answer, so a newly recorded body cannot go unchecked", () => {
    expect(Object.keys(DEFS).sort()).toEqual(Object.keys(answers).sort());
  });

  it.each(cases)("$key validates as $def", ({ def, body }) => {
    expect(validatorFor(schema)(def, body)).toBeNull();
  });

  it("fails a recorded refusal once the server-only retry_after is required", () => {
    const check = validatorFor(withRequired(schema, "error", "retry_after"));
    expect(check("error", (answers["disabled"] as { body: unknown }).body)).not.toBeNull();
  });

  it("fails a transcript without its text", () => {
    expect(validatorFor(schema)("transcript", {})).not.toBeNull();
  });
});

describe("the component's transcription accepts the recorded bodies", () => {
  it("resolves the recorded transcript to its text", async () => {
    const answer = answers["transcribed"] as { status: number; body: { text: string } };
    serve(answer.status, answer.body);
    await expect(transcribeAudio(new Blob(["x"]), { url: "/t/" })).resolves.toBe(answer.body.text);
  });

  it.each(cases.filter((entry) => entry.def === "error"))(
    "$key rejects with the server's message",
    async ({ body, status }) => {
      serve(status, body);
      await expect(transcribeAudio(new Blob(["x"]), { url: "/t/" })).rejects.toThrow(
        (body as { error: string }).error,
      );
    },
  );
});
