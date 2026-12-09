import { afterEach, beforeEach, describe, expect, it } from "vitest";
import schema from "../docs/contract/attachments.schema.json";
import { uploadAttachment } from "../src/core/upload_attachment.js";
import recorded from "./fixtures/attachments.json";
import { type Case, validatorFor, withRequired } from "./helpers/contract_schema.js";
import { type FakeXhrController, installFakeXhr } from "./helpers/fake_xhr.js";

const answers = recorded.answers as Record<string, { status: number; body: unknown }>;
const DEFS: Record<string, string> = {
  uploaded: "ref",
  uploadedWithUrl: "ref",
  missingFile: "error",
  tooLarge: "error",
  typeRefused: "error",
  notFound: "error",
  unauthenticated: "error",
  disabled: "error",
};
const cases: (Case & { status: number })[] = Object.entries(DEFS).map(([key, def]) => {
  const answer = answers[key] as { status: number; body: unknown };
  return { key, def, body: answer.body, status: answer.status };
});

describe("attachments.schema.json against the recorded django-ag-ui bodies", () => {
  it("names every recorded answer, so a newly recorded body cannot go unchecked", () => {
    expect(Object.keys(DEFS).sort()).toEqual(Object.keys(answers).sort());
  });

  it.each(cases)("$key validates as $def", ({ def, body }) => {
    expect(validatorFor(schema)(def, body)).toBeNull();
  });

  it("fails a recorded ref once the optional url is required", () => {
    const check = validatorFor(withRequired(schema, "ref", "url"));
    expect(check("ref", (answers["uploaded"] as { body: unknown }).body)).not.toBeNull();
  });

  it("fails a ref that lacks a key the parser needs", () => {
    const { size: _size, ...rest } = (answers["uploaded"] as { body: Record<string, unknown> })
      .body;
    expect(validatorFor(schema)("ref", rest)).not.toBeNull();
  });
});

describe("the component's upload accepts the recorded bodies", () => {
  let xhr: FakeXhrController;

  beforeEach(() => {
    xhr = installFakeXhr();
  });

  afterEach(() => {
    xhr.restore();
  });

  it.each(cases.filter((entry) => entry.def === "ref"))(
    "$key resolves to the ref",
    async ({ body, status }) => {
      const promise = uploadAttachment(new File(["x"], "x.txt"), { url: "/a/" });
      xhr.last().succeed(status, JSON.stringify(body));
      await expect(promise).resolves.toEqual(body);
    },
  );

  it.each(cases.filter((entry) => entry.def === "error"))(
    "$key rejects with the server's message",
    async ({ body, status }) => {
      const promise = uploadAttachment(new File(["x"], "x.txt"), { url: "/a/" });
      xhr.last().succeed(status, JSON.stringify(body));
      await expect(promise).rejects.toThrow((body as { error: string }).error);
    },
  );
});
