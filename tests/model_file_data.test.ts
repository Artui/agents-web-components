import { describe, expect, it } from "vitest";
import { modelFileData } from "../src/ui/model_files/model_file_data.js";

const PNG = "data:image/png;base64,QUJD";

describe("modelFileData", () => {
  it("reads the type, the bytes and their size", () => {
    expect(modelFileData({ url: PNG, media_type: "image/png" })).toEqual({
      mediaType: "image/png",
      base64: "QUJD",
      size: 3,
    });
  });

  it.each([
    ["QUJD", 3],
    ["QUI=", 2],
    ["QQ==", 1],
  ])("counts the bytes in %s", (base64, size) => {
    expect(modelFileData({ url: `data:image/png;base64,${base64}` })?.size).toBe(size);
  });

  it.each([
    ["absent", undefined],
    ["null", null],
    ["the same in another case", "IMAGE/PNG"],
    ["the same with a parameter", "image/png; q=1"],
  ])("takes the URL's type when the declared one is %s", (_, media_type) => {
    expect(modelFileData({ url: PNG, media_type })?.mediaType).toBe("image/png");
  });

  it("drops the URL's parameters from its type", () => {
    const url = "data:Text/Plain;charset=utf-8;base64,QUJD";
    expect(modelFileData({ url, media_type: "text/plain" })?.mediaType).toBe("text/plain");
  });

  it.each([
    ["another type", "image/png", "text/html"],
    ["an image type over a page", "text/html", "image/png"],
    ["something that is not text", "image/png", 5],
    ["an empty string", "image/png", ""],
    ["a list holding the same type", "image/png", ["image/png"]],
  ])("leaves a file with no type when %s is declared", (_, named, media_type) => {
    const url = `data:${named};base64,QUJD`;
    expect(modelFileData({ url, media_type })).toEqual({
      mediaType: null,
      base64: "QUJD",
      size: 3,
    });
  });

  it("offers a file whose declared type cannot be made into text", () => {
    const content = { url: PNG, media_type: { toString: 1, valueOf: 1 } };
    expect(() => modelFileData(content)).not.toThrow();
    expect(modelFileData(content)?.mediaType).toBeNull();
  });

  it.each(["", "image", "image/", "/png", 'image/png"x', "image/png/x", " "])(
    "gives no type for a URL naming %j",
    (named) => {
      expect(modelFileData({ url: `data:${named};base64,QUJD` })?.mediaType).toBeNull();
    },
  );

  it.each([
    ["no content", undefined],
    ["null content", null],
    ["text content", "data:image/png;base64,QUJD"],
    ["no url", { media_type: "image/png" }],
    ["a url that is not text", { url: 5 }],
    ["a remote url", { url: "https://example.com/a.png" }],
    ["a remote url with a data one in it", { url: "https://e.com/?data:image/png;base64,QUJD" }],
    ["a script url", { url: "javascript:alert(1)//;base64,QUJD" }],
    ["a blob url", { url: "blob:https://example.com/1" }],
    ["a data url with no comma", { url: "data:image/png;base64" }],
    ["a data url that is not base64", { url: "data:text/html,<script>1</script>" }],
    ["base64 that is not the last parameter", { url: "data:image/png;base64;x=1,QUJD" }],
    ["a header past any real length", { url: `data:image/png;x=${"a".repeat(300)};base64,QUJD` }],
    ["no bytes", { url: "data:image/png;base64," }],
    ["only padding", { url: "data:image/png;base64,====" }],
    ["a character outside the alphabet", { url: "data:image/png;base64,QU-D" }],
    ["markup in the bytes", { url: 'data:image/png;base64,QU"><img src=x>' }],
    ["a length no encoder writes", { url: "data:image/png;base64,QUJDQ" }],
    ["padding in the middle", { url: "data:image/png;base64,QQ==QQ==" }],
    ["a character after the padding", { url: "data:image/png;base64,QUJDQQ=Q" }],
    ["too much padding", { url: "data:image/png;base64,Q===" }],
  ])("reads nothing from %s", (_, content) => {
    expect(modelFileData(content)).toBeNull();
  });

  it("reads a file of many megabytes", () => {
    const base64 = "QUJD".repeat(4_000_000);
    expect(modelFileData({ url: `data:image/png;base64,${base64}` })?.size).toBe(12_000_000);
  });
});
