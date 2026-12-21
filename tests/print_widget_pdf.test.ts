// @vitest-environment node
import { writeFileSync } from "node:fs";
import { build } from "esbuild";
import { type Browser, chromium, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { WIDGET_BUNDLE } from "../esbuild.config.mjs";
import { pdfText } from "./helpers/pdf_text.js";

/**
 * What a printed widget puts on paper, read out of the PDF Chromium makes of it.
 *
 * It runs in Node with a browser of its own: the browser project draws each test
 * in a frame, which paper cuts off, and its page cannot carry a policy header.
 * The page is a hard one: dark, as tall as the window and no taller, with rules
 * of its own that say `!important`, and no inline style allowed.
 *
 * `window.print` does nothing here, since a browser with no window has no dialog
 * and would end the print at once. `page.pdf()` stands for the dialog: it fires
 * `beforeprint` and `afterprint` as a real one does.
 */

const ORIGIN = "http://print.test";
const ROWS = 120;
const CATALOG_ID = "https://print.test/catalog";

const TABLES = `
import { defineWidgets } from "/widget.js";
const cells = (tag, texts) => texts.map((text) => {
  const cell = document.createElement(tag);
  cell.textContent = text;
  return cell;
});
const table = (heads, rows) => {
  const table = document.createElement("table");
  table.createTHead().insertRow().append(...cells("th", heads));
  const body = table.createTBody();
  for (const row of rows) body.insertRow().append(...cells("td", row));
  return table;
};
const upTo = (count, make) => Array.from({ length: count }, (_, at) => make(at + 1));
/** Keeps what it is given in a property, so a copy of it is blank. */
customElements.define("host-bar", class extends HTMLElement {
  set value(value) {
    this.given = value;
    this.attachShadow({ mode: "open" }).textContent = "Fed " + value;
  }
});
defineWidgets();
document.querySelector("ag-ui-widgets").catalog = {
  catalogId: "${CATALOG_ID}",
  components: { Rows: {}, Wide: {}, Bar: {} },
  renderers: {
    Rows: () => table(["Number", "Customer"], upTo(${ROWS}, (n) => ["No." + n + ".", "Customer"])),
    Wide: () => table(upTo(16, (n) => "Col" + n + "."), [upTo(16, () => "123")]),
    Bar: () => Object.assign(document.createElement("host-bar"), { value: 42 }),
  },
};
`;

const PAGE = `<!doctype html>
<html><head><title>The host page</title><link rel="stylesheet" href="/page.css"></head>
<body>Loose host text
  <header id="top">Host header</header>
  <main class="scroller"><ag-ui-widgets data-widgets-url="/widgets/"></ag-ui-widgets></main>
  <aside id="stubborn">Host aside</aside>
  <script type="module" src="/page.js"></script>
</body></html>`;

const HOST_CSS = `
html, body { height: 100%; margin: 0; overflow: hidden; }
html { color-scheme: dark; background: #101014; color: #ececf1; }
body { display: flex; flex-direction: column; position: relative; }
body::before { content: "Host pseudo"; }
#stubborn { display: block !important; }
.scroller { flex: 1; overflow: auto; }
:root {
  --ag-ui-fg: #f5f5f5; --ag-ui-bg: #101014; --ag-ui-ink-2: #dddddd; --ag-ui-ink-3: #cccccc;
  --ag-ui-line: #333333; --ag-ui-wash: #202024; --ag-ui-input-bg: #202024;
}
`;

const text = (id: string, value: string) => ({ id, component: "Text", text: value });

function surface(components: readonly { id: string }[]) {
  const children = components.filter(({ id }) => !id.startsWith("in-")).map(({ id }) => id);
  const root = { id: "root", component: "Column", children };
  return [
    {
      version: "1.0",
      createSurface: {
        surfaceId: "s",
        catalogId: CATALOG_ID,
        components: [root, ...components],
        dataModel: { typed: "Typed before", rate: 1 },
      },
    },
  ];
}

const WIDGETS: Record<string, unknown> = {
  big: {
    title: "The big report",
    operations: surface([
      text("intro", "Drawn by the agent"),
      {
        id: "side",
        component: "List",
        direction: "horizontal",
        children: ["1", "2", "3", "4", "5"].map((n) => `in-${n}`),
      } as never,
      ...["1", "2", "3", "4", "5"].map((n) => text(`in-${n}`, `Item${n} ${"wide ".repeat(8)}`)),
      {
        id: "field",
        component: "TextField",
        label: "Remark",
        value: { "@path": "/typed" },
      } as never,
      {
        id: "send",
        component: "Button",
        child: "in-send",
        action: { event: { name: "go" } },
      } as never,
      text("in-send", "Surface button"),
      { id: "bar", component: "Bar" } as never,
      { id: "wide", component: "Wide" } as never,
      { id: "rows", component: "Rows" } as never,
    ]),
  },
  other: { title: "Another widget", operations: surface([text("o", "Of another widget")]) },
};

function answer(path: string): { type: string; body: string } | null {
  const id = /^\/widgets\/(\w+)\/$/.exec(path)?.[1];
  const row = (id: string) => ({ id, scope: "personal", mode: "live", pinned: false });
  const json = (body: unknown) => ({ type: "application/json", body: JSON.stringify(body) });
  if (id !== undefined) {
    const paths = [{ path: "/rate", binding: "bound" }];
    const kept = { catalogId: CATALOG_ID, paths, actions: [], minRefreshSeconds: 0 };
    return json({ ...row(id), ...kept, ...(WIDGETS[id] as object) });
  }
  if (path.endsWith("/refresh/")) {
    return json({ paths: [{ path: "/rate", status: "ok", value: 2 }] });
  }
  switch (path) {
    case "/widgets/":
      return json({
        widgets: Object.entries(WIDGETS).map(([id, widget]) => ({
          ...row(id),
          title: (widget as { title: string }).title,
        })),
      });
    case "/":
      return { type: "text/html", body: PAGE };
    case "/page.css":
      return { type: "text/css", body: HOST_CSS };
    case "/page.js":
      return { type: "text/javascript", body: TABLES };
    case "/widget.js":
      return { type: "text/javascript", body: bundle };
    default:
      return null;
  }
}

let bundle: string;
let browser: Browser;
let page: Page;
let refused: string[];

/** Open the page and wait until both widgets are drawn and read. */
async function open(): Promise<void> {
  page = await browser.newPage();
  refused = [];
  page.on("console", (message) => {
    if (message.type() === "error" && /Content Security Policy/.test(message.text())) {
      refused.push(message.text());
    }
  });
  await page.addInitScript(() => {
    window.print = () => {
      document.documentElement.dataset["printed"] = document.title;
    };
  });
  await page.route("**/*", (route) => {
    const found = answer(new URL(route.request().url()).pathname);
    return route.fulfill({
      status: found === null ? 404 : 200,
      contentType: found?.type ?? "text/plain",
      body: found?.body ?? "",
      headers: { "Content-Security-Policy": "default-src 'self'; style-src 'self'" },
    });
  });
  const read = new Promise<void>((resolve) => {
    let left = Object.keys(WIDGETS).length;
    page.on("response", (response) => {
      if (response.url().endsWith("/refresh/") && --left === 0) {
        resolve();
      }
    });
  });
  await page.goto(ORIGIN);
  await read;
  await page.locator("host-bar").waitFor({ state: "attached" });
}

const SHOTS = process.env["PRINT_SHOTS"];

/** The pages' text, each page's runs joined, and every run. */
async function onPaper(name: string) {
  const pdf = await page.pdf({ format: "A4" });
  if (SHOTS !== undefined) {
    writeFileSync(`${SHOTS}/${name}.pdf`, pdf);
  }
  const pages = pdfText(pdf);
  return { pages: pages.map((runs) => runs.map((run) => run.text).join("\n")), runs: pages.flat() };
}

const big = () => page.locator("ag-ui-widget[widget-id=big]");
const count = (pages: string[], wanted: RegExp) => pages.join("\n").match(wanted)?.length ?? 0;

beforeAll(async () => {
  const built = await build({ ...WIDGET_BUNDLE, sourcemap: false, write: false });
  bundle = built.outputFiles[0]?.text ?? "";
  browser = await chromium.launch();
}, 60_000);

afterAll(() => browser.close(), 60_000);

describe("a widget printed from a list on a page that cuts it off", () => {
  it("is whole on paper, alone, and dark on white, under a strict style-src", async () => {
    await open();
    await big().locator("[data-a2ui-control]").first().fill("Typed by the viewer");
    await big().getByRole("button", { name: "Print", exact: true }).click();
    const { pages, runs } = await onPaper("list-widget");

    const rows = Array.from({ length: ROWS }, (_, at) => `No.${at + 1}.`);
    expect(rows.filter((row) => !pages.join("\n").includes(row))).toEqual([]);
    const withRows = pages.filter((page) => /No\.\d+\./.test(page));
    expect(withRows.length).toBeGreaterThan(1);
    expect(withRows.filter((page) => !page.includes("Number"))).toEqual([]);
    expect(count(pages, /Col\d+\./g)).toBe(16);
    expect(count(pages, /Item\d/g)).toBe(5);
    for (const shown of ["The big report", "Data read", "Typed by the viewer", "Fed 42"]) {
      expect(pages[0]).toContain(shown);
    }
    expect(count(pages, /ost (header|aside|text|pseudo)|another|button|Refresh|Pin|Delete/gi)).toBe(
      0,
    );

    const pale = runs.filter(({ text, color }) => text.trim() !== "" && Math.min(...color) > 0.5);
    expect(pale).toEqual([]);
    expect(refused).toEqual([]);
    expect(await page.locator("html").getAttribute("data-printed")).toBe("The big report");

    // The dialog is closed: the card is as it was, and so is the page.
    expect(await page.locator("ag-ui-print").count()).toBe(0);
    expect(await page.title()).toBe("The host page");
    expect(await page.evaluate(() => document.adoptedStyleSheets.length)).toBe(0);
    expect(await big().locator("[data-a2ui-control]").first().inputValue()).toBe(
      "Typed by the viewer",
    );
    const bar = big().locator("host-bar");
    expect(await bar.evaluate((each) => each.shadowRoot?.textContent)).toBe("Fed 42");
  });
});
