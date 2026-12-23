// @vitest-environment node
import { readFileSync } from "node:fs";
import { build } from "esbuild";
import { type Browser, chromium, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { WIDGET_BUNDLE } from "../esbuild.config.mjs";

/**
 * The files a person gets from the Export button, as Chromium saves them.
 *
 * It runs in Node with a browser of its own, since the bytes on disk are the question:
 * the byte order mark, the separators and the quotes a spreadsheet will read. Set
 * EXPORT_SAMPLES to a directory to keep the files, to open them in one.
 */

const ORIGIN = "http://export.test";
const CATALOG_ID = "https://export.test/catalog";

const COLUMNS = [
  { key: "customer", label: "Customer" },
  { key: "note", label: "Observação" },
  { key: "owed", label: "Owed" },
  { key: "asText", label: "Owed, as text" },
];
const ROWS = [
  { id: "secret", customer: "Almada, Livros", note: "São João", owed: 120.5, asText: "120.50" },
  { id: "secret", customer: 'The "Brook" & Sons', note: "Call on\nMonday", owed: -5, asText: "-5" },
  { id: "secret", customer: "=1+1", note: '=HYPERLINK("https://x.test","y")', owed: -0.25 },
  { id: "secret", customer: "+1+1", note: "-1+1", asText: "-1,234.50" },
  { id: "secret", customer: "@SUM(A1)", note: "a;b\tc", owed: 0, asText: "-12.50 €" },
];

/** What each value is written as, before the separators: the same in both formats. */
const CELLS = [
  ["Customer", "Observação", "Owed", '"Owed, as text"'],
  ['"Almada, Livros"', "São João", "120.5", "120.50"],
  ['"The ""Brook"" & Sons"', '"Call on\nMonday"', "-5", "-5"],
  ["'=1+1", '"\'=HYPERLINK(""https://x.test"",""y"")"', "-0.25", ""],
  ["'+1+1", "'-1+1", "", '"-1,234.50"'],
  ["'@SUM(A1)", '"a;b\tc"', "0", "-12.50 €"],
];

const SCRIPT = `
import { defineWidget } from "/widget.js";
document.addEventListener("click", ({ target }) => {
  if (target.closest("a")) document.title = "a router took the click";
});
defineWidget();
document.querySelector("ag-ui-widget").catalog = {
  catalogId: "${CATALOG_ID}",
  components: { Table: { properties: {} } },
  renderers: {
    Table: (component, scope) => {
      scope.offer(() => ({
        title: component.title,
        columns: component.columns,
        rows: scope.resolve(component.rows),
      }));
      return document.createElement("table");
    },
  },
};
`;

const PAGE = `<!doctype html><title>The host page</title>
<ag-ui-widget data-widgets-url="/widgets/" widget-id="1"></ag-ui-widget>
<script type="module" src="/page.js"></script>`;

const DETAIL = {
  id: "1",
  title: "Owed / by customer",
  scope: "personal",
  mode: "snapshot",
  savedAt: "2026-11-30T16:30:00Z",
  savedBy: "Ana",
  pinned: false,
  catalogId: CATALOG_ID,
  operations: [
    {
      version: "1.0",
      createSurface: {
        surfaceId: "s",
        catalogId: CATALOG_ID,
        components: [
          {
            id: "root",
            component: "Table",
            title: "",
            columns: COLUMNS,
            rows: { "@path": "/rows" },
          },
        ],
        dataModel: { rows: ROWS },
      },
    },
  ],
  paths: [],
  actions: [],
  minRefreshSeconds: 0,
};

const SAMPLES = process.env["EXPORT_SAMPLES"];

let browser: Browser;
let page: Page;

beforeAll(async () => {
  const built = await build({ ...WIDGET_BUNDLE, sourcemap: false, write: false });
  const answers: Record<string, [string, string]> = {
    "/": ["text/html", PAGE],
    "/page.js": ["text/javascript", SCRIPT],
    "/widget.js": ["text/javascript", built.outputFiles[0]?.text ?? ""],
    "/widgets/1/": ["application/json", JSON.stringify(DETAIL)],
  };
  browser = await chromium.launch();
  page = await browser.newPage();
  await page.route("**/*", (route) => {
    const [contentType, body] = answers[new URL(route.request().url()).pathname] ?? ["", ""];
    const headers = { "Content-Security-Policy": "default-src 'self'; style-src 'self'" };
    return route.fulfill({ status: contentType === "" ? 404 : 200, contentType, body, headers });
  });
  await page.goto(ORIGIN);
}, 60_000);

afterAll(() => browser.close(), 60_000);

describe("the file an export saves", () => {
  it.each([
    ["CSV", "csv", ","],
    ["TSV", "tsv", "\t"],
  ])("is %s a spreadsheet can read, under the widget's title", async (label, ending, separator) => {
    await page.getByRole("button", { name: "Export", exact: true }).click();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: label, exact: true }).click(),
    ]);
    expect(download.suggestedFilename()).toBe(`Owed by customer.${ending}`);
    if (SAMPLES !== undefined) {
      await download.saveAs(`${SAMPLES}/${download.suggestedFilename()}`);
    }
    const bytes = readFileSync(await download.path());
    expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const text = bytes.subarray(3).toString("utf8");
    expect(text).toBe(CELLS.map((cells) => `${cells.join(separator)}\r\n`).join(""));
    expect(text).not.toContain("secret");
    await page.getByText("Exported.").waitFor();
    expect(await page.title()).toBe("The host page");
  });
});
