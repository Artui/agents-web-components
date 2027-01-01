// Checks the hosted demo where it differs from `make demo`: the first visit, what the
// service worker has to carry (streams, uploads, a sign-in window, shared state, hanging
// up), and that no request leaves the demo's own path. The scenarios themselves are
// `HOSTED=1 node demo/check-reset.mjs`. Run it after `make demo-pages`.
import { rmSync } from "node:fs";
import { cp, mkdtemp, readdir, readFile, rename, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, firefox, webkit } from "playwright";
import { SCENARIOS } from "../app/scenarios.js";
import { startDemoServer } from "../start-demo-server.mjs";

const PORT = Number(process.env.PORT ?? 5198);
// Not localhost or 127.0.0.1, which the Connectors scenario treats as a second origin at hand.
const ORIGIN = `http://demo.localhost:${PORT}`;
const BASE = `${ORIGIN}/agents-web-components/demo/`;
// A copy, since one check publishes a release over it.
const DIR = await mkdtemp(join(tmpdir(), "pages-demo-"));
// On every way out, a refused port and an interrupt included.
process.once("exit", () => rmSync(DIR, { recursive: true, force: true }));
await cp("build/pages-demo", DIR, { recursive: true });
const stopServer = await startDemoServer("demo/pages/static-server.mjs", PORT, { env: { DEMO_DIR: DIR } });

const failures = [];
const browser = await { chromium, firefox, webkit }[process.env.BROWSER ?? "chromium"].launch();
const visit = async (path) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  context.on("request", (request) => {
    const url = request.url();
    if (url.startsWith(ORIGIN) && !url.startsWith(BASE) && !url.endsWith("/favicon.ico")) {
      failures.push(`${path}: asked for ${url}, outside the demo`);
    }
  });
  context.on("response", (response) => {
    const file = /\.(js|css|html)$/.test(new URL(response.url()).pathname);
    if (response.status() >= (file ? 400 : 500)) failures.push(`${path}: ${response.status()} ${response.url()}`);
  });
  const page = await context.newPage();
  page.on("pageerror", (error) => {
    if (!error.message.startsWith("ResizeObserver loop")) failures.push(`${path}: ${error.message}`);
  });
  await page.goto(BASE + path);
  await page.waitForFunction(() => navigator.serviceWorker?.controller != null);
  return page;
};
const check = async (name, run) => {
  let late;
  try {
    await Promise.race([
      run(),
      new Promise((_, reject) => {
        late = setTimeout(reject, 60_000, new Error("nothing after a minute"));
      }),
    ]);
    console.log(`ok   ${name}`);
  } catch (error) {
    failures.push(`${name}: ${error.message.split("\n")[0]}`);
    console.log(`FAIL ${name}`);
  } finally {
    // Left running, it keeps this process up for the rest of the minute.
    clearTimeout(late);
  }
};
const expect = (holds, message) => {
  if (!holds) throw new Error(message);
};

await check("every page loads cold, with no server", async () => {
  for (const path of [
    "",
    `scenarios/${SCENARIOS.at(-1).slug}/`,
    "page/",
    "threads/?status=stream",
    "threads/?children",
    "threads/?states",
    "agents/",
    "agents/alone.html?piece=inbox",
    "editors/",
    "answer/",
    "app/widget.html",
  ]) {
    const page = await visit(path);
    await page.waitForFunction(() =>
      [...document.querySelectorAll("*")].some((e) => e.localName.startsWith("ag-ui-") && e.shadowRoot),
    );
    expect((await page.locator("p[role=alert]").count()) === 0, `${path} says the worker failed`);
    await page.context().close();
  }
});

await check("Chat about this on a hosted widget puts a chip in the chat", async () => {
  const page = await visit("app/widget.html");
  const press = page.locator('ag-ui-widgets [part="chat-about"]').first();
  await press.waitFor({ timeout: 15_000 });
  await press.click();
  const chip = page.locator('ag-ui-chat [part~="reference"]');
  await chip.waitFor({ state: "visible", timeout: 10_000 });
  expect((await chip.textContent()).trim() !== "", "the chip names nothing");
  await page.context().close();
});

await check("a hosted list deletes one widget and says why it keeps another", async () => {
  const page = await visit("app/widget.html");
  const list = page.locator("ag-ui-widgets");
  const destroy = async (id) => {
    const card = list.locator(`ag-ui-widget[widget-id="${id}"]`);
    await card.locator('[part~="delete"]').click({ timeout: 15_000 });
    await card.locator('[part~="delete-agree"]').click();
    return card;
  };
  const november = list.locator('ag-ui-widget[widget-id="november"]');
  await november.locator('[part~="shared-mark"]').waitFor({ timeout: 15_000 });
  expect(!(await november.locator('[part~="delete"]').isVisible()), "november offers a delete");
  const kept = await destroy("reminders");
  await kept.getByText("You may not delete this widget.").waitFor({ timeout: 10_000 });
  const gone = await destroy("invoices");
  await gone.waitFor({ state: "detached", timeout: 10_000 });
  await page.context().close();
});

await check("an answer streams rather than landing whole", async () => {
  const page = await visit("answer/");
  const chunks = await page.evaluate(async () => {
    const response = await fetch("../answers/answers/explain-event/events/?subject=running");
    const reader = response.body.getReader();
    const at = [];
    while (!(await reader.read()).done) at.push(performance.now());
    return at;
  });
  expect(chunks.length > 2 && chunks.at(-1) - chunks[0] > 200, `${chunks.length} chunks at once`);
  await page.context().close();
});

await check("an upload comes back with its name and type", async () => {
  const page = await visit("");
  const stored = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const form = new FormData();
        form.append("file", new File(["hello"], "note.txt", { type: "text/plain" }));
        const xhr = new XMLHttpRequest();
        xhr.open("POST", "attachments/");
        xhr.onload = () => resolve(JSON.parse(xhr.responseText));
        xhr.send(form);
      }),
  );
  expect(stored.url.startsWith(new URL(BASE).pathname), `${stored.url} leaves the demo`);
  expect(stored.name === "note.txt" && stored.mime === "text/plain", JSON.stringify(stored));
  await page.context().close();
});

await check("pages share the server's state, across a reload", async () => {
  const page = await visit("");
  const add = () =>
    page.evaluate(() =>
      fetch("answers/answers/explain-event/?subject=42").then((response) => response.status),
    );
  expect((await add()) === 404, "subject 42 was already answered");
  await page.evaluate(() =>
    fetch("answers/answers/explain-event/", {
      method: "POST",
      body: JSON.stringify({ subject: "42" }),
    }).then((response) => response.text()),
  );
  await page.reload();
  await page.waitForSelector("#nav-groups a");
  expect((await add()) === 200, "the answer did not survive the reload");
  await page.context().close();
});

await check("the sign-in window goes through consent and back", async () => {
  const page = await visit("editors/");
  await page.evaluate(() => {
    window.heard = new Promise((resolve) => {
      window.addEventListener("message", (event) => {
        if (event.data?.type === "ag_ui.connector_authorized") resolve(event.data);
      });
    });
  });
  const id = await page.evaluate(() =>
    fetch("../connectors/available/")
      .then((response) => response.json())
      .then(({ connectors }) => connectors[0].id),
  );
  const [popup] = await Promise.all([
    page.waitForEvent("popup"),
    page.evaluate((one) => void window.open(`../connectors/${one}/authorize/`, "signin"), id),
  ]);
  await popup.getByRole("link", { name: "Allow" }).click();
  const heard = await page.evaluate(() => window.heard);
  expect(heard.ok === true && heard.id === id, JSON.stringify(heard));
  await page.context().close();
});

await check("hanging up stops what the server was doing", async () => {
  const page = await visit("");
  const status = await page.evaluate(async () => {
    const hangUp = new AbortController();
    const threadId = `t-${Math.random()}`;
    const response = await fetch("detached/agent/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        threadId,
        runId: "r1",
        messages: [{ id: "m1", role: "user", content: "run for a while" }],
        tools: [],
        context: [],
        state: {},
        forwardedProps: {},
      }),
      signal: hangUp.signal,
    });
    await response.body.getReader().read();
    const of = async () =>
      (await (await fetch("detached/threads/")).json()).threads.find((t) => t.thread_id === threadId)?.status;
    const before = await of();
    hangUp.abort();
    await new Promise((resolve) => setTimeout(resolve, 1500));
    return [before, await of()];
  });
  expect(status.join() === "running,idle", status.join());
  await page.context().close();
});

await check("a poll with the ETag it was sent gets a 304", async () => {
  const page = await visit("");
  const status = await page.evaluate(async () => {
    const tag = (await fetch("agents-home/agents/")).headers.get("ETag");
    return (await fetch("agents-home/agents/", { headers: { "If-None-Match": tag } })).status;
  });
  expect(status === 304, `answered ${status}`);
  await page.context().close();
});

if (browser.browserType() === chromium) {
  await check("a forced reload, which goes past the worker, still loads", async () => {
    const page = await visit("");
    const session = await page.context().newCDPSession(page);
    const loaded = page.waitForEvent("load");
    await session.send("Page.reload", { ignoreCache: true });
    await loaded;
    await page.waitForSelector("#nav-groups a", { timeout: 10_000 });
    await page.context().close();
  });
}

await check("a browser without service workers is told so", async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, "serviceWorker", { value: undefined });
  });
  await page.goto(BASE);
  await page.waitForSelector("p[role=alert]", { timeout: 10_000 });
  await context.close();
});

// Last, since it changes what is published.
await check("the first visit after a release loads, under the old worker", async () => {
  const page = await visit("");
  await page.waitForSelector("#nav-groups a");
  const chunks = (await readdir(join(DIR, "agents-web-components.chunks"))).filter((name) =>
    name.startsWith("chunk-"),
  );
  for (const name of chunks) {
    const from = join(DIR, "agents-web-components.chunks", name);
    await rename(from, from.replace("chunk-", "chunk-NEXT"));
  }
  for (const entry of await readdir(DIR, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith(".js")) continue;
    const path = join(entry.parentPath, entry.name);
    let text = await readFile(path, "utf8");
    for (const name of chunks) text = text.replaceAll(name, name.replace("chunk-", "chunk-NEXT"));
    await writeFile(path, text);
  }
  await cp(join(DIR, "scenarios", SCENARIOS[0].slug), join(DIR, "scenarios", "next"), {
    recursive: true,
  });
  const next = await page.context().newPage();
  await next.goto(`${BASE}scenarios/next/`);
  await next.waitForSelector("#nav-groups a", { timeout: 10_000 });
  await page.context().close();
});

await browser.close();
stopServer();
if (failures.length > 0) {
  console.error([...new Set(failures)].join("\n"));
  process.exit(1);
}
console.log("The hosted demo answers for itself.");
