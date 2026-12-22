import { afterEach, describe, expect, it, vi } from "vitest";
import { renderModelFile } from "../src/ui/model_files/model_file.js";
import { DEFAULT_UI_STRINGS } from "../src/ui/ui_strings.js";

function draw(type: string, declared: unknown = type): HTMLElement {
  const url = `data:${type};base64,QUJD`;
  return renderModelFile({ url, media_type: declared }, DEFAULT_UI_STRINGS);
}

const text = (node: HTMLElement, selector: string): string | null | undefined =>
  node.querySelector(selector)?.textContent;

afterEach(() => {
  vi.restoreAllMocks();
});

describe("renderModelFile", () => {
  it.each([
    ["image/png", "image.png"],
    ["image/jpeg", "image.jpg"],
    ["image/jpg", "image.jpg"],
    ["image/gif", "image.gif"],
    ["image/webp", "image.webp"],
    ["image/avif", "image.avif"],
  ])("draws %s, with alternative text, over a row naming %s", (type, name) => {
    const node = draw(type);
    const image = node.querySelector("img");
    expect(image?.getAttribute("src")).toBe(`data:${type};base64,QUJD`);
    expect(image?.alt).toBe("Image made by the assistant");
    expect(text(node, ".model-file-name")).toBe(name);
    expect(text(node, ".model-file-size")).toBe("3 B");
  });

  it.each([
    ["image/svg+xml", "file.svg"],
    ["text/html", "file.html"],
    ["application/pdf", "file.pdf"],
    ["application/xhtml+xml", "file.bin"],
    ["image/tiff", "file.bin"],
    ["application/x-msdownload", "file.bin"],
  ])("offers %s as %s and draws nothing of it", (type, name) => {
    const node = draw(type);
    expect(node.querySelector("img, iframe, object, embed, a")).toBeNull();
    expect(text(node, ".model-file-name")).toBe(name);
  });

  it.each([
    ["image/png", "text/html"],
    ["image/svg+xml", "image/png"],
  ])("does not draw a URL of %s declared as %s", (type, declared) => {
    const node = draw(type, declared);
    expect(node.querySelector("img")).toBeNull();
    expect(text(node, ".model-file-name")).toBe("file.bin");
  });

  it("rebuilds the picture's URL without the parameters it came with", () => {
    const node = renderModelFile(
      { url: "data:IMAGE/PNG;x=1;base64,QUJD", media_type: "image/png" },
      DEFAULT_UI_STRINGS,
    );
    expect(node.querySelector("img")?.getAttribute("src")).toBe("data:image/png;base64,QUJD");
  });

  it("names no file after what the model said", () => {
    const node = renderModelFile(
      {
        url: "data:text/csv;base64,QUJD",
        id: "../../evil.exe",
        vendor_metadata: { filename: "evil.exe" },
      },
      DEFAULT_UI_STRINGS,
    );
    expect(node.textContent).toBe("file.csv3 BDownload");
  });

  it("keeps the name and the size left to right on a right-to-left page", () => {
    const parts = draw("image/png").querySelectorAll<HTMLElement>("[dir=ltr]");
    expect([...parts].map((part) => part.textContent)).toEqual(["image.png", "3 B"]);
  });

  it("does not enlarge a small picture once its size is known", () => {
    const image = draw("image/png").querySelector("img") as HTMLImageElement;
    Object.defineProperty(image, "naturalWidth", { value: 96 });
    image.dispatchEvent(new Event("load"));
    expect(image.style.maxWidth).toBe("min(100%, 96px)");
  });

  it("takes away a picture that does not decode, and keeps its download", () => {
    const node = draw("image/png");
    node.querySelector("img")?.dispatchEvent(new Event("error"));
    expect(node.querySelector("img")).toBeNull();
    expect(node.querySelector(".model-file-download")).not.toBeNull();
  });

  it("saves the file under the name the button says", () => {
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:saved");
    const names: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      names.push(this.download);
    });
    const button = draw("text/html").querySelector<HTMLButtonElement>(".model-file-download");

    button?.click();

    expect(button?.getAttribute("aria-label")).toBe("Download file.html");
    expect(names).toEqual(["file.html"]);
  });

  it("says so for a file it cannot read, and links nothing", () => {
    const node = renderModelFile({ url: "https://example.com/a.png" }, DEFAULT_UI_STRINGS);
    expect(node.className).toBe("run-notice run-notice--model-file");
    expect(text(node, ".run-notice-text")).toBe("A file from the assistant couldn't be read");
    expect(node.innerHTML).not.toContain("example.com");
  });
});
