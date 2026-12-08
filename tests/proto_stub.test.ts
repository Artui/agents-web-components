import { describe, expect, it } from "vitest";
import {
  AGUI_MEDIA_TYPE,
  AGUIUnknownEventTypeError,
  decode,
  encode,
} from "../src/core/proto_stub.js";

describe("the protobuf stand-in", () => {
  it("names the media type the client compares a response against", () => {
    expect(AGUI_MEDIA_TYPE).toBe("application/vnd.ag-ui.event+proto");
  });

  it("refuses to decode, naming SSE as the one format", () => {
    expect(() => decode(new Uint8Array())).toThrow("this bundle reads AG-UI over SSE only");
  });

  it("refuses to encode, naming SSE as the one format", () => {
    expect(() => encode({})).toThrow("this bundle reads AG-UI over SSE only");
  });

  it("carries an error class under the real package's name", () => {
    const error = new AGUIUnknownEventTypeError();
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe("AGUIUnknownEventTypeError");
    expect(error.message).toBe("this bundle reads AG-UI over SSE only");
  });
});
