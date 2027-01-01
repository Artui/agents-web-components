import { afterEach, describe, expect, it, vi } from "vitest";
import { transcribeAudio } from "../src/core/transcribe_audio.js";
import { TranscriptionRefusal } from "../src/core/transcription_refusal.js";

function jsonResponse(body: unknown, ok = true, status = 200): Response {
  return {
    ok,
    status,
    json: () => Promise.resolve(body),
  } as unknown as Response;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("transcribeAudio", () => {
  it("POSTs the clip as multipart audio and returns the text", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ text: "hello there" }));
    vi.stubGlobal("fetch", fetchMock);

    const audio = new Blob(["bytes"], { type: "audio/webm" });
    const text = await transcribeAudio(audio, {
      url: "/agent/transcribe/",
      headers: { "X-CSRFToken": "t" },
    });

    expect(text).toBe("hello there");
    const call = fetchMock.mock.calls[0];
    if (call === undefined) {
      throw new Error("expected a fetch call");
    }
    const [url, init] = call;
    expect(url).toBe("/agent/transcribe/");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ "X-CSRFToken": "t" });
    expect(init.body).toBeInstanceOf(FormData);
    expect((init.body as FormData).get("audio")).toBeInstanceOf(Blob);
  });

  it("sends the configured credentials mode, and none when unset", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ text: "hi" }));
    vi.stubGlobal("fetch", fetchMock);

    await transcribeAudio(new Blob(["x"]), { url: "/t/", credentials: "include" });
    await transcribeAudio(new Blob(["x"]), { url: "/t/" });

    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ credentials: "include" });
    expect(fetchMock.mock.calls[1]?.[1]).not.toHaveProperty("credentials");
  });

  it.each([
    {
      case: "with the server error message on a non-2xx response",
      response: jsonResponse({ error: "audio exceeds the limit" }, false, 413),
      message: "audio exceeds the limit",
      isRefusal: true,
    },
    {
      case: "with the status code when the server error message is empty",
      response: jsonResponse({ error: "" }, false, 413),
      message: "transcription failed (413)",
      isRefusal: false,
    },
    {
      case: "with the status code when the error body has no message",
      response: {
        ok: false,
        status: 500,
        json: () => Promise.reject(new Error("not json")),
      } as unknown as Response,
      message: "transcription failed (500)",
      isRefusal: false,
    },
    {
      // A well-formed JSON error body whose `error` is a nested object — DRF's
      // own validation-error shape. Only a string is safe to surface verbatim.
      case: "with the status code when the error field is not a string",
      response: jsonResponse({ error: { audio: ["too large"] } }, false, 400),
      message: "transcription failed (400)",
      isRefusal: false,
    },
    {
      case: "when the success body has no text field",
      response: jsonResponse({ nope: 1 }),
      message: "unreadable response",
      isRefusal: false,
    },
  ])("rejects $case", async ({ response, message, isRefusal }) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
    const error: unknown = await transcribeAudio(new Blob(["x"]), {
      url: "/agent/transcribe/",
    }).catch((thrown: unknown) => thrown);
    expect((error as Error).message).toContain(message);
    expect(error instanceof TranscriptionRefusal).toBe(isRefusal);
  });

  it("omits custom headers when none are given", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ text: "ok" }));
    vi.stubGlobal("fetch", fetchMock);
    await transcribeAudio(new Blob(["x"]), { url: "/agent/transcribe/" });
    expect(fetchMock.mock.calls[0]?.[1]?.headers).toEqual({});
  });
});
