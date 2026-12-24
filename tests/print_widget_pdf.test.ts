// @vitest-environment node
import { writeFileSync } from "node:fs";
import { build } from "esbuild";
import { type Browser, chromium, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { WIDGET_BUNDLE } from "../esbuild.config.mjs";
import { pdfText } from "./helpers/pdf_text.js";

/**
 * What a printed widget, and a printed list of them, puts on paper, read out of the
 * PDF Chromium makes of it.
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
  components: { Tall: {}, Rows: {}, Wide: {}, Bar: {} },
  renderers: {
    Tall: ({ name }) => {
      const tall = Object.assign(document.createElement("div"), { textContent: name });
      tall.setAttribute("part", "a2ui-chart");
      tall.append(Object.assign(document.createElement("img"), { height: 180 }));
      return tall;
    },
    Rows: ({ count, name }) =>
      table(["Number", "Customer"], upTo(count, (n) => [name + n + ".", "Customer"])),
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
      { id: "rows", component: "Rows", count: ROWS, name: "No." } as never,
    ]),
  },
  other: { title: "Another widget", operations: surface([text("o", "Of another widget")]) },
};

/** What the list has besides once a test asks for it: a snapshot, and one that is gone. */
const MORE: Record<string, unknown> = {
  kept: {
    title: "Kept as it was",
    mode: "snapshot",
    savedAt: "2026-11-30T16:30:00Z",
    savedBy: "Ana Sousa",
    operations: surface([text("k", "Of the kept one")]),
  },
  gone: { title: "The lost one" },
};

/** A list whose cards end anywhere on a page: each has three lines, what cannot be cut, and a table of its own length. */
const MANY = Array.from({ length: 30 }, (_, at) => [
  `many${at}`,
  {
    title: `Title${at}.`,
    paths: [
      { path: "/rate", binding: "bound" },
      { path: "/typed", binding: "frozen" },
    ],
    operations: surface([
      { id: "tall", component: "Tall", name: `Tall${at}.` } as never,
      { id: "rows", component: "Rows", count: at + 1, name: `R${at}.` } as never,
    ]),
  },
]);

const LISTS: Record<string, Record<string, unknown>> = {
  "/widgets/": WIDGETS,
  "/report/": { ...WIDGETS, ...MORE },
  "/many/": Object.fromEntries(MANY),
};
const PINNED = ["other", "kept"];

function answer({ pathname: path, search }: URL): { type: string; body: string } | null {
  const [, mount = "", id] = /^(\/\w+\/)(?:(\w+)\/)?$/.exec(path) ?? [];
  const widgets = LISTS[mount];
  const row = (id: string) => ({ id, scope: "personal", mode: "live", pinned: false });
  const json = (body: unknown) => ({ type: "application/json", body: JSON.stringify(body) });
  if (id === "gone") {
    return null;
  }
  if (widgets !== undefined && id !== undefined) {
    const paths = [{ path: "/rate", binding: "bound" }];
    const kept = { catalogId: CATALOG_ID, paths, actions: [], minRefreshSeconds: 0 };
    return json({ ...row(id), ...kept, ...(widgets[id] as object) });
  }
  if (widgets !== undefined) {
    const listed = Object.entries(widgets).filter(
      ([id]) => search !== "?pinned=1" || PINNED.includes(id),
    );
    return json({
      widgets: listed.map(([id, widget]) => ({
        ...row(id),
        title: (widget as { title: string }).title,
      })),
    });
  }
  if (path.endsWith("/refresh/")) {
    return json({ paths: [{ path: "/rate", status: "ok", value: 2 }] });
  }
  switch (path) {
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
    const found = answer(new URL(route.request().url()));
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

function kept(name: string, pdf: Uint8Array): Uint8Array {
  if (SHOTS !== undefined) {
    writeFileSync(`${SHOTS}/${name}.pdf`, pdf);
  }
  return pdf;
}

/** The pages' text, each page's runs joined, and every run. */
async function onPaper(name: string) {
  const pages = pdfText(kept(name, await page.pdf({ format: "A4" })));
  return { pages: pages.map((runs) => runs.map((run) => run.text).join("\n")), runs: pages.flat() };
}

/** A4 in points, and the 15mm that stay free above and under the text. */
const [HEIGHT, FREE] = [842, 42.5];

/**
 * The same with the lines the browser prints around each page, as a viewer's own
 * dialog does: per page what is in the top and bottom 15mm, and the text between.
 */
async function withLines(name: string) {
  const session = await page.context().newCDPSession(page);
  const { data } = await session.send("Page.printToPDF", {
    displayHeaderFooter: true,
    paperWidth: 8.27,
    paperHeight: 11.69,
  });
  return pdfText(kept(name, Buffer.from(data, "base64"))).map((runs) => {
    const joined = (wanted: (y: number) => boolean) =>
      runs.flatMap(({ text, y }) => (wanted(y) ? [text] : [])).join("");
    return {
      top: joined((y) => y > HEIGHT - FREE),
      bottom: joined((y) => y < FREE),
      text: joined((y) => y >= FREE && y <= HEIGHT - FREE),
    };
  });
}

/** Show another list, and wait until every card of it is drawn, or says why not. */
async function show(url: string, pinned = false): Promise<void> {
  const list = page.locator("ag-ui-widgets");
  await list.evaluate(
    (element, [url, pinned]) => {
      element.toggleAttribute("pinned", pinned);
      element.setAttribute("data-widgets-url", url);
    },
    [url, pinned] as const,
  );
  await page.waitForFunction((url) => {
    const cards = document
      .querySelector("ag-ui-widgets")
      ?.shadowRoot?.querySelectorAll("ag-ui-widget");
    return (
      cards?.length &&
      [...cards].every((card) => {
        const shown = (part: string) =>
          card.shadowRoot?.querySelector(`[part~=${part}]`)?.matches(":not([hidden])");
        return card.getAttribute("data-widgets-url") === url && (shown("title") || shown("retry"));
      })
    );
  }, url);
}
const printAll = () => page.getByRole("button", { name: "Print all", exact: true }).click();
/** Where each text is first found, all pages as one; -1 where it is not. */
const places = (pages: string[], ...texts: string[]) =>
  texts.map((text) => pages.join("\n").indexOf(text));
const inOrder = (at: number[]) => at.every((each, n) => each > (at[n - 1] ?? -1));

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

describe("a list of widgets printed as one report", () => {
  it("has them all in the list's order, each with its title, time and lines, and nothing of the page", async () => {
    await open();
    await show("/report/");
    await printAll();
    const { pages, runs } = await onPaper("report");

    const whole = pages.join("\n");
    const found = places(
      pages,
      "Widgets",
      "Printed",
      "The big report",
      "No.1.",
      `No.${ROWS}.`,
      "Another widget",
      "Of another widget",
      "Kept as it was",
      "by Ana Sousa",
      "Of the kept one",
      "The lost one",
      "This widget could not be found.",
    );
    expect(found).not.toContain(-1);
    expect(inOrder(found)).toBe(true);
    const rows = Array.from({ length: ROWS }, (_, at) => `No.${at + 1}.`);
    expect(rows.filter((row) => !whole.includes(row))).toEqual([]);
    // One line for when it was printed, and one for each live widget's data.
    expect([count(pages, /Printed /g), count(pages, /Data read /g)]).toEqual([1, 2]);
    expect(
      count(
        pages,
        /ost (header|aside|text|pseudo)|button|Refresh|Pin\b|Print\b|Export|Delete|Try/g,
      ),
    ).toBe(0);
    const pale = runs.filter(({ text, color }) => text.trim() !== "" && Math.min(...color) > 0.5);
    expect(pale).toEqual([]);
    expect(refused).toEqual([]);
    expect(await page.locator("html").getAttribute("data-printed")).toMatch(
      /^Widgets \d{4}-\d\d-\d\d$/,
    );

    expect(await page.locator("ag-ui-print").count()).toBe(0);
    expect(await page.title()).toBe("The host page");
    expect(await big().locator("table").count()).toBe(2);

    // One card still prints alone.
    await page
      .locator("ag-ui-widget[widget-id=kept]")
      .getByRole("button", { name: "Print", exact: true })
      .click();
    const alone = (await onPaper("report-one")).pages;
    expect(alone).toHaveLength(1);
    expect(alone[0]).toContain("Of the kept one");
    expect(count(alone, /Widgets|big report|Another|lost/g)).toBe(0);
  });

  it("has only the pinned ones of a list that shows only those", async () => {
    await open();
    await show("/report/", true);
    await printAll();
    const { pages } = await onPaper("report-pinned");
    const found = places(pages, "Pinned widgets", "Another widget", "Kept as it was");
    expect(found).not.toContain(-1);
    expect(inOrder(found)).toBe(true);
    expect(count(pages, /big report|lost one/g)).toBe(0);
    expect(pages).toHaveLength(1);
  });

  it("lets widgets follow one another, and parts no heading from what is under it", async () => {
    await open();
    await show("/many/");
    await printAll();
    const { pages } = await onPaper("report-many");
    const at = (text: string) => pages.findIndex((page) => page.includes(text));
    const parted = MANY.flatMap((_, n) => (at(`Title${n}.`) === at(`Tall${n}.`) ? [] : [n]));
    expect(parted).toEqual([]);
    // Several begin on one page, and one begins under the rows of another.
    expect(count([pages[0] ?? ""], /Title\d+\./g)).toBeGreaterThan(1);
    expect(pages.length).toBeLessThan(MANY.length);
  });
});

describe("the browser's own lines around a print", () => {
  const list = () => page.locator("ag-ui-widgets");
  const set = (value: string) =>
    list().evaluate((each, value) => each.setAttribute("data-print-page-header", value), value);
  const today = () =>
    page.evaluate(() =>
      new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date()),
    );
  const spaceless = (text: string) => text.replace(/\s/g, "");
  const NUMBERS = (at: number, of: number) => `${at + 1} / ${of}`;

  const VALUES = [
    ["false", false, false],
    ["page-number", true, false],
    ["date", false, true],
    ["page-number date", true, true],
    [" date  other page-number", true, true],
  ] as const;

  /** What the browser prints is the kept lines alone, with room above and under every page's text. */
  async function holds(name: string, number: boolean, date: boolean): Promise<string> {
    const day = await today();
    const pages = await withLines(name);
    expect(pages.length).toBeGreaterThan(2);
    pages.forEach(({ top, bottom, text }, at) => {
      expect(top).toBe("");
      const lines = `${number ? NUMBERS(at, pages.length) : ""}${date ? day : ""}`;
      expect(spaceless(bottom)).toBe(spaceless(lines));
      expect(text).not.toBe("");
    });
    // Nothing of it stays for what the page prints next.
    expect(await page.evaluate(() => document.adoptedStyleSheets.length)).toBe(0);
    return pages.map(({ text }) => text).join("\n");
  }

  it.each(VALUES)("are what %j keeps for one widget", async (value, number, date) => {
    await open();
    await set(value);
    await big().getByRole("button", { name: "Print", exact: true }).click();
    const text = await holds(`lines-one-${value}`, number, date);
    const rows = Array.from({ length: ROWS }, (_, at) => `No.${at + 1}.`);
    expect(rows.filter((row) => !text.includes(row))).toEqual([]);
  });

  it.each(VALUES)("are what %j keeps for Print all", async (value, number, date) => {
    await open();
    await set(value);
    await show("/many/");
    await printAll();
    const text = await holds(`lines-all-${value}`, number, date);
    const wanted = MANY.flatMap((_, at) => [`Title${at}.`, `Tall${at}.`, `R${at}.${at + 1}.`]);
    expect(wanted.filter((each) => !text.includes(each))).toEqual([]);
  });

  it.each([null, "", "true", "FALSE", "title url"])("stay as they are for %j", async (value) => {
    await open();
    if (value !== null) {
      await set(value);
    }
    await big().getByRole("button", { name: "Print", exact: true }).click();
    const pages = await withLines("lines-as-ever");
    pages.forEach(({ top, bottom }, at) => {
      expect(top).toContain("The big report");
      expect(bottom).toContain(`${ORIGIN}/`);
      expect(bottom).toContain(`${at + 1}/${pages.length}`);
    });
  });
});
