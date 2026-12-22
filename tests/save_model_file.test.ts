import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { saveModelFile } from "../src/ui/model_files/save_model_file.js";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("saveModelFile", () => {
  it("downloads the bytes as an opaque blob, from a link outside the document", async () => {
    const blobs: Blob[] = [];
    vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => {
      blobs.push(blob as Blob);
      return "blob:saved";
    });
    const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const clicked: HTMLAnchorElement[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicked.push(this);
    });

    saveModelFile("/wBB", "image.png");

    expect(blobs.map((blob) => blob.type)).toEqual(["application/octet-stream"]);
    expect([...new Uint8Array((await blobs[0]?.arrayBuffer()) as ArrayBuffer)]).toEqual([
      255, 0, 65,
    ]);
    expect(clicked.map((link) => [link.href, link.download, link.target])).toEqual([
      ["blob:saved", "image.png", ""],
    ]);
    expect(clicked[0]?.isConnected).toBe(false);
    expect(revoke).not.toHaveBeenCalled();

    vi.advanceTimersByTime(60_000);

    expect(revoke).toHaveBeenCalledWith("blob:saved");
  });
});
