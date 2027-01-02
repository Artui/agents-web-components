import { describe, expect, it } from "vitest";
import { httpUrl } from "../src/core/http_url.js";

describe("httpUrl", () => {
  it.each(["capacitor://localhost/app/", "tauri://localhost/", "file:///srv/app/index.html"])(
    "reads a relative address against a page at %j",
    (base) => {
      expect(httpUrl("saved.html", base)).toBe(new URL("saved.html", base).href);
    },
  );

  it.each(["javascript:alert(1)", "data:text/html,hi", "file:///etc/hosts"])(
    "takes no %j on a page of another scheme",
    (url) => {
      expect(httpUrl(url, "capacitor://localhost/app/")).toBeNull();
      expect(httpUrl(url, "https://example.com/")).toBeNull();
    },
  );

  it("takes only http and https without a page to read against", () => {
    expect(httpUrl("https://example.com/a")).toBe("https://example.com/a");
    expect(httpUrl("file:///srv/app/index.html")).toBeNull();
    expect(httpUrl("saved.html")).toBeNull();
  });
});
