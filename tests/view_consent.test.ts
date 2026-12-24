import { afterEach, describe, expect, it } from "vitest";
import { viewConsent } from "../src/mcp_apps/view_consent.js";
import { DEFAULT_UI_STRINGS } from "../src/ui/ui_strings.js";
import { ASKED_VALUES } from "./helpers/asked_values.js";

afterEach(() => {
  document.body.innerHTML = "";
});

function staged(): { stage: HTMLElement; consent: ReturnType<typeof viewConsent> } {
  const stage = document.createElement("div");
  document.body.append(stage);
  return {
    stage,
    consent: viewConsent(
      stage,
      () => DEFAULT_UI_STRINGS,
      () => "de",
    ),
  };
}

function click(stage: HTMLElement, which: "confirm" | "cancel"): void {
  stage.querySelector<HTMLButtonElement>(`.confirm-btn--${which}`)?.click();
}

describe("viewConsent", () => {
  it("draws a confirmation card the host styles through the confirm part, and focuses nothing", () => {
    const { stage, consent } = staged();
    const focused = document.activeElement;

    void consent.ask({ method: "tools/call", name: "forecast", arguments: {} });

    const card = stage.querySelector<HTMLElement>(".mcp-app-consent");
    expect(card?.className).toBe("confirm mcp-app-consent");
    expect(card?.getAttribute("part")).toBe("confirm mcp-app-consent");
    expect(card?.getAttribute("aria-label")).toBe(DEFAULT_UI_STRINGS.confirmAction);
    expect(card?.querySelector<HTMLElement>(".confirm-args")?.hidden).toBe(true);
    expect([...(card?.querySelectorAll(".confirm-btn") ?? [])].map((b) => b.textContent)).toEqual([
      DEFAULT_UI_STRINGS.cancel,
      DEFAULT_UI_STRINGS.confirm,
    ]);
    expect(document.activeElement).toBe(focused);
  });

  it("resolves with the user's answer and removes the card", async () => {
    const { stage, consent } = staged();

    const allowed = consent.ask({ method: "ui/message", text: "hi" });
    click(stage, "confirm");
    const declined = consent.ask({ method: "ui/message", text: "again" });
    click(stage, "cancel");

    expect([await allowed, await declined]).toEqual([true, false]);
    expect(stage.children).toHaveLength(0);
  });

  it("ignores a second click on a card already answered, and the cards after it still answer", async () => {
    const { stage, consent } = staged();
    const first = consent.ask({ method: "ui/message", text: "one" });
    const second = consent.ask({ method: "ui/message", text: "two" });
    const third = consent.ask({ method: "ui/message", text: "three" });
    const spent = stage.querySelector<HTMLButtonElement>(".confirm-btn--confirm");

    spent?.click();
    spent?.click();

    expect(await first).toBe(true);
    expect(stage.children).toHaveLength(1);
    expect(stage.querySelector(".confirm-args")?.textContent).toBe("two");
    click(stage, "confirm");
    expect(await second).toBe(true);
    expect(stage.querySelector(".confirm-args")?.textContent).toBe("three");
    click(stage, "cancel");
    expect(await third).toBe(false);
    expect(stage.children).toHaveLength(0);
  });

  it("declines every waiting request on reset, removes the card and still asks after", async () => {
    const { stage, consent } = staged();
    const shown = consent.ask({ method: "ui/message", text: "one" });
    const queued = consent.ask({ method: "ui/message", text: "two" });
    const spent = stage.querySelector<HTMLButtonElement>(".confirm-btn--confirm");

    consent.reset();
    spent?.click();

    expect([await shown, await queued]).toEqual([false, false]);
    expect(stage.children).toHaveLength(0);
    const later = consent.ask({ method: "ui/message", text: "three" });
    click(stage, "confirm");
    expect(await later).toBe(true);
  });

  it("declines every waiting request on dispose, removes the card and asks nothing after", async () => {
    const { stage, consent } = staged();
    const shown = consent.ask({ method: "ui/message", text: "one" });
    const queued = consent.ask({ method: "ui/message", text: "two" });
    const spent = stage.querySelector<HTMLButtonElement>(".confirm-btn--confirm");

    consent.dispose();
    spent?.click();

    expect([await shown, await queued]).toEqual([false, false]);
    expect(await consent.ask({ method: "ui/message", text: "three" })).toBe(false);
    expect(stage.children).toHaveLength(0);
  });
});

describe("viewConsent for a connector view's link", () => {
  const request = {
    method: "ui/open-link" as const,
    url: "https://linear.app/team/issue/ENG-1?q=<b>x</b>",
    connector: { name: "Lin<i>ear</i>", host: "mcp.linear.app" },
  };

  it("names the connector, its host and the link's host, and shows the whole URL, as text", async () => {
    const { stage, consent } = staged();
    const allowed = consent.ask(request);

    const card = stage.querySelector<HTMLElement>(".mcp-app-consent");
    expect(card?.dataset["mcpAppRequest"]).toBe("ui/open-link");
    expect(card?.querySelector(".confirm-body")?.textContent).toBe(
      "Lin<i>ear</i> (mcp.linear.app) wants to open a page on linear.app:",
    );
    expect(card?.querySelector("i")).toBeNull();
    const detail = card?.querySelector<HTMLElement>(".confirm-args");
    expect(detail?.textContent).toBe(request.url);
    expect(detail?.hidden).toBe(false);
    click(stage, "confirm");
    expect(await allowed).toBe(true);
  });
});

describe("viewConsent for a connector view's tool call", () => {
  const connector = { name: "Lin<i>ear</i>", host: "mcp.linear.app" };

  it("names the connector, its host and the tool, and shows the arguments, as text", async () => {
    const { stage, consent } = staged();
    const allowed = consent.ask({
      method: "tools/call",
      name: "close<b>_issue</b>",
      arguments: { id: "<script>x</script>" },
      connector,
    });

    const card = stage.querySelector<HTMLElement>(".mcp-app-consent");
    expect(card?.dataset["mcpAppRequest"]).toBe("tools/call");
    expect(card?.querySelector(".confirm-body")?.textContent).toBe(
      "Lin<i>ear</i> (mcp.linear.app) wants to run close<b>_issue</b> with:",
    );
    expect(card?.querySelector("i, b, script")).toBeNull();
    const detail = card?.querySelector<HTMLElement>(".confirm-args");
    expect(detail?.querySelector("dt")?.textContent).toBe("Id");
    expect(detail?.querySelector("dd")?.textContent).toBe("<script>x</script>");
    expect(detail?.hidden).toBe(false);
    click(stage, "cancel");
    expect(await allowed).toBe(false);
  });

  it.each([
    ["an app's", {}],
    ["a connector's", { connector }],
  ])(
    "lists what %s tool call carries in the chat's locale, with the exact call under View raw",
    (_, from) => {
      const { stage, consent } = staged();
      const args = { rate: 1.239, filter: { "<b>who</b>": "Ana" }, ids: [1, 2] };
      void consent.ask({ method: "tools/call", name: "search", arguments: args, ...from });

      const detail = stage.querySelector<HTMLElement>(".confirm-args");
      expect([...stage.querySelectorAll("dt")].map((label) => label.textContent)).toEqual([
        "Rate",
        "Filter",
        "<b>who</b>",
        "Ids",
      ]);
      expect(stage.querySelector("dd")?.textContent).toBe("1,239");
      expect(stage.querySelectorAll("ul > li")).toHaveLength(2);
      stage.querySelector<HTMLButtonElement>(".tool-call-raw-toggle")?.click();
      expect(detail?.textContent).toBe(JSON.stringify(args, null, 2));
      expect(stage.querySelector("b")).toBeNull();
    },
  );

  it.each([
    ["an app's", {}],
    ["a connector's", { connector }],
  ])("writes every digit and tells the empties apart in %s tool call", (_, from) => {
    const { stage, consent } = staged();
    void consent.ask({
      method: "tools/call",
      name: "search",
      arguments: ASKED_VALUES.args,
      ...from,
    });
    expect(ASKED_VALUES.drawn(stage)).toEqual(ASKED_VALUES.comma);
  });

  it.each([
    ["an app's", {}],
    ["a connector's", { connector }],
  ])("lists a time in %s tool call as it is sent, seconds and all", (_, from) => {
    const { stage, consent } = staged();
    const at = "2026-08-14T10:00:07.123456Z";
    void consent.ask({ method: "tools/call", name: "search", arguments: { at }, ...from });
    expect(ASKED_VALUES.drawn(stage)).toEqual([at]);
  });

  it.each([
    ["an app's", {}],
    ["a connector's", { connector }],
  ])("spells out a control character in a key and a value of %s tool call", (_, from) => {
    const { stage, consent } = staged();
    const args = { "to\u0008": "ab\u0008cd\u009b" };
    void consent.ask({ method: "tools/call", name: "search", arguments: args, ...from });

    const detail = stage.querySelector<HTMLElement>(".confirm-args");
    expect(detail?.querySelector("dt")?.textContent).toBe(String.raw`To\u0008`);
    expect(detail?.querySelector("dd")?.textContent).toBe(String.raw`ab\u0008cd\u009b`);
    expect(detail?.textContent).not.toMatch(/\p{Cc}/u);
    stage.querySelector<HTMLButtonElement>(".tool-call-raw-toggle")?.click();
    expect(detail?.textContent).toContain(String.raw`"to\b": "ab\bcd\u009b"`);
    expect(detail?.textContent).not.toMatch(/[^\P{Cc}\n]/u);
  });

  it("shows empty arguments too, so the card always names what the call carries", () => {
    const { stage, consent } = staged();
    void consent.ask({ method: "tools/call", name: "refresh", arguments: {}, connector });

    const detail = stage.querySelector<HTMLElement>(".confirm-args");
    expect(detail?.textContent).toBe("{}");
    expect(detail?.hidden).toBe(false);
  });
});
