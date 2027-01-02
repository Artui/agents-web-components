"use strict";
(() => {
  // demo:demo:published
  var BASE = "/agents-web-components/demo";
  var FILES = ["/a2ui.bundle.js", "/answer.bundle.js", "/bundle.js", "/connectors.bundle.js", "/inbox.bundle.js", "/index.html", "/", "/mcp-apps.bundle.js", "/named-agents.bundle.js", "/root.bundle.js", "/routines.bundle.js", "/skills.bundle.js", "/threads.bundle.js", "/viewport-readout.js", "/widget.bundle.js", "/worker-ready.js", "/threads/index.html", "/threads/", "/threads/threads.js", "/scenarios/widget-changes/index.html", "/scenarios/widget-changes/", "/scenarios/widget/index.html", "/scenarios/widget/", "/scenarios/welcome/index.html", "/scenarios/welcome/", "/scenarios/unloaded-thread/index.html", "/scenarios/unloaded-thread/", "/scenarios/tool-cards/index.html", "/scenarios/tool-cards/", "/scenarios/threads/index.html", "/scenarios/threads/", "/scenarios/themes/index.html", "/scenarios/themes/", "/scenarios/text/index.html", "/scenarios/text/", "/scenarios/task-controls/index.html", "/scenarios/task-controls/", "/scenarios/task-control/index.html", "/scenarios/task-control/", "/scenarios/tabs/index.html", "/scenarios/tabs/", "/scenarios/subagents/index.html", "/scenarios/subagents/", "/scenarios/subagent-stop/index.html", "/scenarios/subagent-stop/", "/scenarios/strings/index.html", "/scenarios/strings/", "/scenarios/skill-editor/index.html", "/scenarios/skill-editor/", "/scenarios/server-started-runs-poll/index.html", "/scenarios/server-started-runs-poll/", "/scenarios/server-started-runs/index.html", "/scenarios/server-started-runs/", "/scenarios/routines/index.html", "/scenarios/routines/", "/scenarios/resume-and-fork/index.html", "/scenarios/resume-and-fork/", "/scenarios/requests/index.html", "/scenarios/requests/", "/scenarios/placements/index.html", "/scenarios/placements/", "/scenarios/place/index.html", "/scenarios/place/", "/scenarios/page-map/index.html", "/scenarios/page-map/", "/scenarios/nested-arguments/index.html", "/scenarios/nested-arguments/", "/scenarios/named-agents/index.html", "/scenarios/named-agents/", "/scenarios/message-actions/index.html", "/scenarios/message-actions/", "/scenarios/mentions/index.html", "/scenarios/mentions/", "/scenarios/mcp-apps/index.html", "/scenarios/mcp-apps/", "/scenarios/managed/index.html", "/scenarios/managed/", "/scenarios/host-content/index.html", "/scenarios/host-content/", "/scenarios/hidden-arguments/index.html", "/scenarios/hidden-arguments/", "/scenarios/guide-notices/index.html", "/scenarios/guide-notices/", "/scenarios/greeting/index.html", "/scenarios/greeting/", "/scenarios/failures/index.html", "/scenarios/failures/", "/scenarios/editors/index.html", "/scenarios/editors/", "/scenarios/drive/index.html", "/scenarios/drive/", "/scenarios/detached-runs/index.html", "/scenarios/detached-runs/", "/scenarios/detached-queued-start/index.html", "/scenarios/detached-queued-start/", "/scenarios/connectors/index.html", "/scenarios/connectors/", "/scenarios/composer/index.html", "/scenarios/composer/", "/scenarios/collapse/index.html", "/scenarios/collapse/", "/scenarios/child-sessions/index.html", "/scenarios/child-sessions/", "/scenarios/charts/index.html", "/scenarios/charts/", "/scenarios/capabilities-document/index.html", "/scenarios/capabilities-document/", "/scenarios/approvals/index.html", "/scenarios/approvals/", "/scenarios/approval-elsewhere/index.html", "/scenarios/approval-elsewhere/", "/scenarios/answer/index.html", "/scenarios/answer/", "/scenarios/activities/index.html", "/scenarios/activities/", "/scenarios/a2ui/index.html", "/scenarios/a2ui/", "/page/index.html", "/page/", "/page/page.js", "/editors/editors.js", "/editors/index.html", "/editors/", "/app/app.css", "/app/app.js", "/app/host-catalog.js", "/app/page-lang.js", "/app/scenarios.js", "/app/state-styles.js", "/app/widget.html", "/app/widget.js", "/answer/answer.js", "/answer/index.html", "/answer/", "/agents-web-components.chunks/chart_drawer-IUXTTBNP.js", "/agents-web-components.chunks/chunk-2FD4LH53.js", "/agents-web-components.chunks/chunk-4PI4EIAQ.js", "/agents-web-components.chunks/chunk-5CDMPMZS.js", "/agents-web-components.chunks/chunk-6CFI7ABM.js", "/agents-web-components.chunks/chunk-6PEVB4NX.js", "/agents-web-components.chunks/chunk-7PPUZA4S.js", "/agents-web-components.chunks/chunk-BUJKCMGX.js", "/agents-web-components.chunks/chunk-CSQ6YAKU.js", "/agents-web-components.chunks/chunk-D523TBZR.js", "/agents-web-components.chunks/chunk-DVHPFT7S.js", "/agents-web-components.chunks/chunk-EKL2ZSP7.js", "/agents-web-components.chunks/chunk-GOCHKGMI.js", "/agents-web-components.chunks/chunk-HIGFN6EO.js", "/agents-web-components.chunks/chunk-HNKXOZYX.js", "/agents-web-components.chunks/chunk-J3QU7JXI.js", "/agents-web-components.chunks/chunk-JIBAIYCP.js", "/agents-web-components.chunks/chunk-JS3B2WLE.js", "/agents-web-components.chunks/chunk-JTKD7UXF.js", "/agents-web-components.chunks/chunk-M3PT6CL2.js", "/agents-web-components.chunks/chunk-OTJPB2I7.js", "/agents-web-components.chunks/chunk-PFIRQPZB.js", "/agents-web-components.chunks/chunk-QM6YHABU.js", "/agents-web-components.chunks/chunk-SYM627VS.js", "/agents-web-components.chunks/chunk-VMGMC3NK.js", "/agents-web-components.chunks/chunk-WTI3HE3K.js", "/agents-web-components.chunks/chunk-X32MKVHA.js", "/agents-web-components.chunks/chunk-YBQYN4LJ.js", "/agents-web-components.chunks/chunk-YMJ2GLUR.js", "/agents-web-components.chunks/chunk-Z33Y3AWU.js", "/agents-web-components.chunks/chunk-ZFM7RDSA.js", "/agents-web-components.chunks/connectors_panel-43SHXSYV.js", "/agents-web-components.chunks/how_it_works_panel-NJI5UAS3.js", "/agents-web-components.chunks/mentions_menu_view-MZR3Z5M3.js", "/agents-web-components.chunks/named_agents_panel-5CORKS23.js", "/agents-web-components.chunks/routines_panel-MCTTXSWH.js", "/agents-web-components.chunks/skill_editor_panel-3K6NT3HU.js", "/agents-web-components.chunks/skills_menu_view-TUHXORHQ.js", "/agents-web-components.chunks/subagent_feed-63ESMYMM.js", "/agents-web-components.chunks/upload_tray-6RMBCFQ6.js", "/agents-web-components.chunks/voice_mic-TZOAPX22.js", "/agents/agents.js", "/agents/alone.html", "/agents/alone.js", "/agents/index.html", "/agents/"];

  // demo/remote-images.mjs
  var REMOTE_ORIGIN = "https://images.example";
  function remoteOrigin(host = "") {
    const [, name, port = ""] = /^(localhost|127\.0\.0\.1)(:\d+)?$/.exec(host) ?? [];
    return name === void 0 ? REMOTE_ORIGIN : `http://${name === "localhost" ? "127.0.0.1" : "localhost"}${port}`;
  }
  var escaped = (text5) => text5.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
  function imagesRoute(req, res, path) {
    if (req.method !== "GET" || !/^\/images\/(own|remote)\.svg$/.test(path)) {
      return false;
    }
    const note = new URLSearchParams(req.url.split("?")[1]).get("note") ?? "";
    const [fill, title, line] = path === "/images/own.svg" ? ["#0f766e", "This site's image", "It loads either way."] : ["#b91c1c", "Another server's image", `It was told: ${note}`];
    res.writeHead(200, { "Content-Type": "image/svg+xml", "Cache-Control": "no-store" });
    res.end(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 90" width="300" height="90" font-family="system-ui, sans-serif" fill="#fff">
  <rect width="300" height="90" fill="${fill}"/>
  <text x="16" y="38" font-size="18" font-weight="600">${title}</text>
  <text x="16" y="64" font-size="14">${escaped(line)}</text>
</svg>`);
    return true;
  }
  function imageComponents(host, base) {
    const note = new URLSearchParams({ note: "Almada Books owes 310" });
    const text5 = (id2, value, variant) => ({ id: id2, component: "Text", text: value, variant });
    const image = (id2, url, description) => ({ id: id2, component: "Image", url, description });
    return [
      { id: "root", component: "Card", child: "body" },
      { id: "body", component: "Column", children: ["title", "own-label", "own", "remote-label", "remote"] },
      text5("title", "**Two images**", "body"),
      text5("own-label", "From this site:", "caption"),
      image("own", `${base}/images/own.svg`, "An image of this site's"),
      text5("remote-label", "From another server, with a customer's balance in its address:", "caption"),
      image("remote", `${remoteOrigin(host)}/images/remote.svg?${note}`, "An image of another server's")
    ];
  }

  // demo/pages/node-shims.mjs
  var process = { env: { DEMO_BASE: BASE }, stdout: { write() {
  } } };
  var Emitter = class {
    #listeners = /* @__PURE__ */ new Map();
    on(name, listener) {
      this.#listeners.set(name, [...this.#listeners.get(name) ?? [], listener]);
      return this;
    }
    emit(name, value) {
      for (const listener of this.#listeners.get(name) ?? []) listener(value);
    }
  };
  var Chunk = class extends Uint8Array {
    toString() {
      return new TextDecoder().decode(this);
    }
  };
  var DemoRequest = class extends Emitter {
    constructor(request, url) {
      super();
      this.method = request.method;
      this.url = url;
      this.headers = Object.fromEntries(request.headers);
    }
    resume() {
    }
  };
  var DemoResponse = class extends Emitter {
    #controller;
    #closed = false;
    constructor() {
      super();
      this.body = new ReadableStream({
        start: (controller) => {
          this.#controller = controller;
        },
        cancel: () => this.close()
      });
      this.head = new Promise((resolve) => {
        this.writeHead = (status, headers = {}) => {
          resolve({ status, headers });
          return this;
        };
        this.destroy = () => {
          resolve({ status: 0 });
          if (!this.#closed) this.#controller.error(new TypeError("network error"));
          this.close();
        };
      });
    }
    write(data) {
      if (!this.#closed) {
        this.#controller.enqueue(typeof data === "string" ? new TextEncoder().encode(data) : data);
      }
    }
    end(data) {
      if (this.#closed) return;
      if (data !== void 0) this.write(data);
      this.#controller.close();
      this.close();
    }
    /** Over, by `end` or because the page hung up: Node emits `close` for both. */
    close() {
      if (this.#closed) return;
      this.#closed = true;
      this.emit("close");
    }
  };
  var BODILESS = [204, 302, 304];
  async function respond(handler, request, url, res) {
    const req = new DemoRequest(request, url);
    res.on("close", () => req.emit("close"));
    request.signal.addEventListener("abort", () => res.close());
    handler(req, res);
    const sent = new Chunk(await request.arrayBuffer());
    if (sent.length > 0) req.emit("data", sent);
    req.emit("end");
    const { status, headers } = await res.head;
    if (status === 0) return Response.error();
    if (status === 404 && headers["Content-Type"] === void 0 && request.method === "GET") {
      return fetch(request);
    }
    return new Response(BODILESS.includes(status) ? null : res.body, { status, headers });
  }
  function createServer(handler) {
    return {
      listen() {
        self.addEventListener("install", () => self.skipWaiting());
        self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
        self.addEventListener("message", (event) => {
          if (event.data === "claim") event.waitUntil(self.clients.claim());
        });
        self.addEventListener("fetch", (event) => {
          const url = new URL(event.request.url);
          if (url.origin === REMOTE_ORIGIN) {
            const res2 = new DemoResponse();
            event.respondWith(respond(handler, event.request, url.pathname + url.search, res2));
            return;
          }
          if (url.origin !== self.location.origin || !url.pathname.startsWith(`${BASE}/`)) return;
          const path = url.pathname.slice(BASE.length);
          if (FILES.includes(path)) return;
          const res = new DemoResponse();
          event.respondWith(respond(handler, event.request, path + url.search, res));
          event.waitUntil(new Promise((resolve) => res.on("close", resolve)));
        });
      }
    };
  }
  var randomUUID = () => crypto.randomUUID();
  function createHash() {
    const seeds = [2166136261, 16777619];
    const hash = {
      update(text5) {
        for (let i = 0; i < text5.length; i += 1) {
          seeds[0] = Math.imul(seeds[0] ^ text5.charCodeAt(i), 16777619);
          seeds[1] = Math.imul(seeds[1] ^ text5.charCodeAt(i), 1540483477);
        }
        return hash;
      },
      digest: () => seeds.map((seed) => (seed >>> 0).toString(16).padStart(8, "0")).join("")
    };
    return hash;
  }
  var readFile = async (path) => {
    throw new Error(`${path} is not in the hosted demo`);
  };
  var networkInterfaces = () => ({});
  var fileURLToPath = () => "/demo/mock-server.mjs";
  var dirname = (path) => path.slice(0, path.lastIndexOf("/"));
  var join = (...parts) => parts.join("/");

  // demo/child-sessions.mjs
  var THREADS = /^\/children\/threads\/(?:([^/]+)\/(read\/)?)?$/;
  var AGENT = "/children/agent/";
  var DAY = 24 * 60 * 60 * 1e3;
  var started = Date.now();
  var at = (offset) => new Date(started + offset).toISOString();
  var NOTE = "The child session is running in its own thread. This is an acceptance receipt, not a result. Do not claim completion or invent findings. Its report will be delivered after it settles.";
  var receipt = (agentId, threadId) => JSON.stringify({ agent_id: agentId, thread_id: threadId, run_id: `run-${threadId}`, note: NOTE });
  var queued = (agentId, threadId, handle) => JSON.stringify({ agent_id: agentId, thread_id: threadId, run_id: null, note: NOTE, handle });
  var delegate = (callId, handle, task) => ({
    id: callId,
    type: "function",
    function: { name: "delegate_to", arguments: JSON.stringify({ handle, task }) }
  });
  var NAMED = [
    ["weekly-report-7f3a", "Weekly report"],
    ["weekly-report-b21c", "Weekly report"],
    ["invoice-filer-2c", "Invoice filer"]
  ];
  var namedThread = () => [
    { id: "n-u1", role: "user", content: "Have both weekly report agents and the invoice filer look at March." },
    {
      id: "n-a1",
      role: "assistant",
      content: "",
      toolCalls: NAMED.map(([handle], i) => delegate(`n-call-${i}`, handle, "Look at March"))
    },
    ...NAMED.map(([handle, shown_name], i) => ({
      id: `n-r${i}`,
      role: "tool",
      toolCallId: `n-call-${i}`,
      content: JSON.stringify({
        agent_id: "assistant",
        thread_id: `children-${handle}`,
        run_id: null,
        note: NOTE,
        handle,
        shown_name
      })
    })),
    { id: "n-a2", role: "assistant", content: "All three have it." },
    ...NAMED.map(([agentHandle, shownName], i) => ({
      id: `n-report-${i}`,
      role: "user",
      content: `<task_output agent_name="assistant">
March is done.
</task_output>`,
      metadata: {
        origin: "task_output",
        task: {
          taskId: `children-${agentHandle}`,
          threadId: `children-${agentHandle}`,
          agentName: "assistant",
          agentHandle,
          shownName,
          outcome: "ok",
          body: "March is done."
        }
      }
    })),
    { id: "n-a3", role: "assistant", content: "All three are back: March is done." }
  ];
  var start = (callId, agent, prompt) => ({
    id: callId,
    type: "function",
    function: { name: "start_session", arguments: JSON.stringify({ agent, prompt }) }
  });
  var WAITING = [
    {
      id: "int-child-call",
      reason: "tool_call",
      message: "delete_invoice",
      toolCallId: "child-call",
      metadata: { destructive: true, kind: "approval" }
    }
  ];
  var LEDGER_REPORT = `### Ledger check

All **four** suppliers reconcile. Two invoices needed a second look, and *one* is still open.

| Supplier | Invoices | Total | Difference | Checked by | Status |
| --- | --- | --- | --- | --- | --- |
| Northwind | 12 | 4,310.00 | 0.00 | researcher | reconciled |
| Contoso | 7 | 1,975.50 | 12.40 | researcher | reconciled |
| Fabrikam | 3 | 880.00 | 0.00 | researcher | reconciled |
| Adventure Works | 9 | 2,204.75 | 310.00 | researcher | open |

#### What I did

1. Matched each invoice to its purchase order.
2. Compared the totals with the bank export.
3. Asked the ledger for every difference over 10.00:

\`\`\`sql
SELECT supplier, SUM(amount) FROM invoices WHERE month = '2026-03' GROUP BY supplier;
\`\`\`

> The open difference is a credit note dated in April.

<script>alert("never runs")<\/script>

[This link does nothing](javascript:alert(1)), and the
[credit note](https://example.com/credit-note) opens in a new tab.`;
  var RISK_REPORT = `## Risks

${["Late invoices", "Duplicate suppliers", "Manual journals", "Currency rounding", "Missing approvals", "Expired contracts"].map((risk, i) => `- **${risk}**: ${i + 1} found, none above the threshold the controller set for this quarter.`).join("\n")}

Nothing here blocks the close.`;
  var LONG_QUESTION = `Which way should I book the credit note?

- **In March**, against the invoice it corrects. The quarter then closes with no difference, and
  April needs a reversal.
- **In April**, by its own date. March keeps an open difference of 310.00, which the auditors
  will ask about.
- **Split**, half in each. No one has done this before, and the ledger needs a manual journal.

I have changed nothing yet. The close is on Friday, so an answer by Thursday leaves time to
run the check again. If you are not sure, the controller decided the same question last year.`;
  var fromChild = (id2, origin, agentName, body3) => ({
    id: id2,
    role: "user",
    content: `<${origin} agent_name="${agentName}">
${body3}
</${origin}>`,
    metadata: {
      origin,
      task: {
        taskId: "children-ledger",
        threadId: "children-ledger",
        agentName,
        body: body3,
        ...origin === "task_output" ? { outcome: "ok" } : {}
      }
    }
  });
  var reportsFor = (prefix) => [
    fromChild(`${prefix}-1`, "task_output", "ledger-check", LEDGER_REPORT),
    fromChild(`${prefix}-2`, "task_output", "risk-review", RISK_REPORT),
    fromChild(`${prefix}-3`, "task_output", "supplier-check", "All four suppliers are **registered**."),
    fromChild(`${prefix}-4`, "task_question", "ledger-check", LONG_QUESTION)
  ];
  var REPORTS_ANSWER = "The quarter can close once you decide where the credit note goes.";
  var threads = /* @__PURE__ */ new Map([
    [
      "children-named",
      { title: "Named agents", updated: -15e4, parent: null, status: "idle", messages: namedThread() }
    ],
    [
      "children-reports",
      {
        title: "Close the quarter",
        updated: -12e4,
        parent: null,
        status: "idle",
        messages: [
          { id: "q-u1", role: "user", content: "Check everything we need to close the quarter." },
          { id: "q-a1", role: "assistant", content: "Three child sessions are on it." },
          ...reportsFor("q-r"),
          { id: "q-a2", role: "assistant", content: REPORTS_ANSWER }
        ]
      }
    ],
    [
      "children-ledger",
      {
        title: "Check the ledger",
        updated: -13e4,
        parent: "children-reports",
        status: "idle",
        messages: [
          { id: "l-u1", role: "user", content: "Check the ledger for March" },
          { id: "l-a1", role: "assistant", content: LEDGER_REPORT }
        ]
      }
    ],
    [
      "children-parent",
      {
        title: "Research the March invoices",
        updated: -6e4,
        parent: null,
        status: "idle",
        messages: [
          { id: "p-u1", role: "user", content: "Research the March invoices and the suppliers behind them, then have @archivist file them." },
          {
            id: "p-a1",
            role: "assistant",
            content: "",
            toolCalls: [
              start("p-call-1", "researcher", "Reconcile the March invoices"),
              start("p-call-2", "supplier-check", "Check the suppliers on the March invoices"),
              delegate("p-call-3", "archivist", "File the March invoices once they are reconciled")
            ]
          },
          { id: "p-r1", role: "tool", toolCallId: "p-call-1", content: receipt("researcher", "children-invoices") },
          { id: "p-r2", role: "tool", toolCallId: "p-call-2", content: receipt("supplier-check", "children-suppliers") },
          { id: "p-r3", role: "tool", toolCallId: "p-call-3", content: queued("assistant", "children-queued", "archivist") },
          { id: "p-a2", role: "assistant", content: "Two child sessions are on it, and filing waits its turn; each has its own thread." },
          // A child's report woke this thread: the wake line and the framed report are marked
          // by origin, as django-ag-ui 0.91.0 replays them, and draw as no bubble and a card.
          { id: "p-u2", role: "user", content: "Messages are waiting for you.", metadata: { origin: "wake" } },
          {
            id: "p-u3",
            role: "user",
            content: '<task_output task_id="children-suppliers" agent_name="supplier-check">\nAll four suppliers are registered.\n</task_output>',
            metadata: {
              origin: "task_output",
              task: { taskId: "children-suppliers", threadId: "children-suppliers", agentName: "supplier-check", outcome: "ok", body: "All four suppliers are registered." }
            }
          },
          { id: "p-a3", role: "assistant", content: "The supplier check is back: all four are registered." }
        ]
      }
    ],
    [
      "children-invoices",
      {
        title: "Reconcile the March invoices",
        updated: -3e4,
        parent: "children-parent",
        status: "waiting",
        messages: [
          { id: "i-u1", role: "user", content: "Reconcile the March invoices" },
          {
            id: "i-a1",
            role: "assistant",
            content: "",
            toolCalls: [
              {
                id: "child-call",
                type: "function",
                function: { name: "delete_invoice", arguments: '{"target":"invoice-7 (duplicate)"}' }
              }
            ]
          }
        ]
      }
    ],
    [
      "children-suppliers",
      {
        title: "Check the suppliers",
        updated: -45e3,
        parent: "children-parent",
        status: "idle",
        messages: [
          { id: "s-u1", role: "user", content: "Check the suppliers on the March invoices" },
          { id: "s-a1", role: "assistant", content: "All four suppliers are registered and in good standing." }
        ]
      }
    ],
    [
      "children-venue",
      {
        title: "Shortlist the venues",
        updated: -2e4,
        parent: "children-offsite",
        status: "idle",
        messages: [
          { id: "v-u1", role: "user", content: "Shortlist three venues" },
          { id: "v-a1", role: "assistant", content: "The boathouse, the old mill and the city library." }
        ]
      }
    ],
    [
      "children-offsite",
      {
        title: "Plan the team offsite",
        updated: -10 * DAY,
        parent: null,
        status: "idle",
        messages: [
          { id: "o-u1", role: "user", content: "Plan the team offsite" },
          {
            id: "o-a1",
            role: "assistant",
            content: "",
            toolCalls: [start("o-call-1", "researcher", "Shortlist three venues")]
          },
          { id: "o-r1", role: "tool", toolCallId: "o-call-1", content: receipt("researcher", "children-venue") }
        ]
      }
    ],
    [
      "children-orphan",
      {
        title: "A child whose parent was deleted",
        updated: -9e4,
        parent: "children-gone",
        status: "idle",
        messages: [{ id: "x-u1", role: "user", content: "Summarise the archive" }]
      }
    ]
  ]);
  function rows() {
    return [...threads.entries()].sort(([, a], [, b]) => b.updated - a.updated).map(([id2, row2]) => ({
      thread_id: id2,
      title: row2.title,
      updated_at: at(row2.updated),
      preview: "",
      parent: row2.parent === null ? null : { thread_id: row2.parent, scope: "assistant" },
      status: row2.status,
      last_read_at: at(row2.updated),
      ...row2.status === "waiting" ? { interrupts: WAITING } : {}
    }));
  }
  function listing() {
    const body3 = JSON.stringify({ threads: rows() });
    return { body: body3, etag: `"${createHash("sha1").update(body3).digest("hex").slice(0, 16)}"` };
  }
  var sse = (events) => events.map((event) => `data: ${JSON.stringify(event)}

`).join("");
  function run(req, res) {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
    });
    req.on("end", () => {
      const input = JSON.parse(raw);
      const { threadId, runId } = input;
      const events = [{ type: "RUN_STARTED", threadId, runId }];
      if (input.resume !== void 0) {
        const approved = input.resume[0]?.payload?.approved === true;
        const content = approved ? "deleted invoice-7" : "declined";
        events.push(
          { type: "TOOL_CALL_RESULT", messageId: "child-result", toolCallId: "child-call", content, role: "tool" },
          { type: "TEXT_MESSAGE_START", messageId: "child-answer", role: "assistant" },
          { type: "TEXT_MESSAGE_CONTENT", messageId: "child-answer", delta: approved ? "Deleted." : "Kept." },
          { type: "TEXT_MESSAGE_END", messageId: "child-answer" }
        );
        const row2 = threads.get(threadId);
        if (row2 !== void 0) {
          row2.status = "idle";
          row2.messages.push(
            { id: "child-result", role: "tool", toolCallId: "child-call", content },
            { id: "child-answer", role: "assistant", content: approved ? "Deleted." : "Kept." }
          );
        }
      } else if (/report back/i.test(String(input.messages.at(-1)?.content))) {
        const id2 = `reports-${Date.now()}`;
        const messages = reportsFor(id2);
        events.push(
          {
            type: "ACTIVITY_SNAPSHOT",
            messageId: `${id2}-activity`,
            activityType: "pydantic_ai_enqueued_messages",
            content: { messages }
          },
          { type: "TEXT_MESSAGE_START", messageId: `${id2}-answer`, role: "assistant" },
          { type: "TEXT_MESSAGE_CONTENT", messageId: `${id2}-answer`, delta: REPORTS_ANSWER },
          { type: "TEXT_MESSAGE_END", messageId: `${id2}-answer` }
        );
        threads.set(threadId, {
          ...threads.get(threadId) ?? { title: "Reports, live", parent: null, status: "idle" },
          updated: Date.now() - started,
          messages: [
            ...input.messages.filter((message) => message.role !== "activity"),
            ...messages,
            { id: `${id2}-answer`, role: "assistant", content: REPORTS_ANSWER }
          ]
        });
      } else {
        const child = `children-live-${threads.size}`;
        const call = `live-call-${threads.size}`;
        const now = Date.now() - started;
        const asked = input.messages.findLast((message) => message.role === "user");
        const parent = threads.get(threadId) ?? {
          title: typeof asked?.content === "string" ? asked.content : "A live parent",
          parent: null,
          status: "idle",
          messages: []
        };
        threads.set(threadId, {
          ...parent,
          updated: now,
          messages: [
            ...input.messages,
            {
              id: `${call}-a1`,
              role: "assistant",
              content: "",
              toolCalls: [start(call, "researcher", "Compare the supplier prices")]
            },
            { id: `${call}-result`, role: "tool", toolCallId: call, content: receipt("researcher", child) },
            { id: `${call}-answer`, role: "assistant", content: "A child session is comparing the prices." }
          ]
        });
        threads.set(child, {
          title: "Supplier price comparison",
          updated: now,
          parent: threadId,
          status: "running",
          messages: [{ id: `${child}-u1`, role: "user", content: "Compare the supplier prices" }]
        });
        events.push(
          { type: "TOOL_CALL_START", toolCallId: call, toolCallName: "start_session" },
          {
            type: "TOOL_CALL_ARGS",
            toolCallId: call,
            delta: JSON.stringify({ agent: "researcher", prompt: "Compare the supplier prices" })
          },
          { type: "TOOL_CALL_END", toolCallId: call },
          { type: "TOOL_CALL_RESULT", messageId: `${call}-result`, toolCallId: call, content: receipt("researcher", child), role: "tool" },
          { type: "TEXT_MESSAGE_START", messageId: `${call}-answer`, role: "assistant" },
          { type: "TEXT_MESSAGE_CONTENT", messageId: `${call}-answer`, delta: "A child session is comparing the prices." },
          { type: "TEXT_MESSAGE_END", messageId: `${call}-answer` }
        );
      }
      events.push({ type: "RUN_FINISHED", threadId, runId });
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.end(sse(events));
    });
  }
  function childSessionsRoute(req, res, path) {
    if (req.method === "POST" && path === AGENT) {
      process.stdout.write(`child-sessions ${req.method} ${req.url}
`);
      run(req, res);
      return true;
    }
    const match = THREADS.exec(path);
    if (match === null) {
      return false;
    }
    process.stdout.write(`child-sessions ${req.method} ${req.url}
`);
    const [, id2, route] = match;
    const row2 = id2 === void 0 ? void 0 : threads.get(decodeURIComponent(id2));
    if (id2 === void 0) {
      const { body: body3, etag } = listing();
      if (req.headers["if-none-match"] === etag) {
        res.writeHead(304, { ETag: etag }).end();
      } else {
        res.writeHead(200, { "content-type": "application/json", ETag: etag }).end(body3);
      }
    } else if (row2 === void 0) {
      res.writeHead(404).end();
    } else if (route === "read/" && req.method === "POST") {
      res.writeHead(204).end();
    } else if (req.method === "GET") {
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ messages: row2.messages }));
    } else {
      res.writeHead(204).end();
    }
    return true;
  }

  // demo/thread-status.mjs
  var THREADS2 = /^\/status\/threads\/(?:([^/]+)\/(read\/)?)?$/;
  var AGENT2 = "/status/agent/";
  var RESUME = /^\/status\/agent\/resume\/[^/]+\/$/;
  var RUN_MS = 2e4;
  var started2 = Date.now();
  var at2 = (offset) => new Date(started2 + offset).toISOString();
  var LABEL_WORDING = [
    "Label these 14 invoices as paid?",
    "",
    ...Array.from({ length: 14 }, (_, at3) => `Invoice ${301 + at3}: paid on ${at3 + 3} March by bank transfer`),
    "",
    "Each customer gets a receipt by email."
  ].join("\n");
  var threads2 = /* @__PURE__ */ new Map([
    [
      "status-approve",
      {
        title: "Delete the duplicate invoice",
        status: "waiting",
        updated: -6e4,
        read: -6e4,
        interrupts: [
          {
            id: "int-call-1",
            reason: "tool_call",
            message: "delete_invoice",
            toolCallId: "call-1",
            metadata: { destructive: true, kind: "approval" }
          }
        ]
      }
    ],
    [
      "status-label",
      {
        title: "Label the March invoices as paid",
        status: "waiting",
        updated: -45e3,
        read: -45e3,
        runId: "run-label-1",
        interrupts: [
          {
            id: "int-call-2",
            reason: "tool_call",
            message: "label_invoices",
            toolCallId: "call-2",
            // Long on purpose: the inbox answers it in its row, so all of it can be read there.
            metadata: { destructive: false, kind: "approval", "x-confirm": LABEL_WORDING }
          }
        ]
      }
    ],
    // Two calls that one Approve answers: the inbox words each.
    [
      "status-remind",
      {
        title: "Chase the late invoices",
        status: "waiting",
        updated: -5e4,
        read: -5e4,
        runId: "run-remind-1",
        interrupts: [
          {
            id: "int-call-3",
            reason: "tool_call",
            message: "send_reminder",
            toolCallId: "call-3",
            metadata: { destructive: false, kind: "approval", "x-confirm": "Send a reminder to Northwind for invoice 41?" }
          },
          {
            id: "int-call-4",
            reason: "tool_call",
            message: "add_note",
            toolCallId: "call-4",
            metadata: { destructive: false, kind: "approval", "x-confirm": "Add this note to the account?\n\nReminder sent. Call them if nothing arrives by Friday." }
          }
        ]
      }
    ],
    ["status-failed", { title: "Import the price list", status: "failed", updated: -12e4, read: -18e4, reason: "error" }],
    ["status-running", { title: "Summarise the board minutes", status: "running", updated: 0, read: -24e4 }],
    ["status-unread", { title: "Draft the welcome email", status: "idle", updated: -3e4, read: -3e5 }],
    ["status-read", { title: "Reconcile the March invoices", status: "idle", updated: -4e5, read: -1e4 }],
    // A routine's firing: a thread nobody has opened yet, so its last_read_at is null and it
    // lists unread until it is opened.
    [
      "status-never-read",
      { title: "Morning sales digest", status: "idle", updated: -9e4, read: null, routine: { id: "rt-digest", name: "Morning digest" } }
    ]
  ]);
  function rows2() {
    const running = threads2.get("status-running");
    if (running.status === "running" && Date.now() - started2 > RUN_MS) {
      running.status = "idle";
      running.updated = RUN_MS;
    }
    return [...threads2.entries()].sort(([, a], [, b]) => b.updated - a.updated).map(([id2, row2]) => ({
      thread_id: id2,
      title: row2.title,
      updated_at: at2(row2.updated),
      preview: "",
      agent_id: "helper",
      status: row2.status,
      last_read_at: row2.read === null ? null : at2(row2.read),
      ...row2.reason === void 0 ? {} : { reason: row2.reason },
      ...row2.routine === void 0 ? {} : { routine: row2.routine },
      ...row2.status === "waiting" ? { interrupts: row2.interrupts } : {},
      ...row2.status === "waiting" && row2.runId !== void 0 ? { run_id: row2.runId } : {}
    }));
  }
  function listing2() {
    const body3 = JSON.stringify({ threads: rows2() });
    return { body: body3, etag: `"${createHash("sha1").update(body3).digest("hex").slice(0, 16)}"` };
  }
  function follow(req, res) {
    res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
    let sent = req.headers["last-event-id"] ?? null;
    const tick = () => {
      const { body: body3, etag } = listing2();
      res.write(etag === sent ? ": demo heartbeat\n\n" : `id: ${etag}
data: ${body3}

`);
      sent = etag;
    };
    tick();
    const timer = setInterval(tick, 1e3);
    req.on("close", () => clearInterval(timer));
  }
  function run2(req, res) {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
    });
    req.on("end", () => {
      const input = JSON.parse(raw);
      const row2 = threads2.get(input.threadId);
      const approved = input.resume?.[0]?.payload?.approved === true;
      const calls2 = row2?.interrupts?.map((interrupt) => interrupt.toolCallId) ?? ["call-1"];
      const results = calls2.map((call) => ({
        id: `status-result-${call}`,
        role: "tool",
        toolCallId: call,
        content: approved ? "done" : "declined"
      }));
      const text5 = input.resume === void 0 ? "Nothing to do here." : approved ? "Done." : "Left as it was.";
      const events = [
        { type: "RUN_STARTED", threadId: input.threadId, runId: input.runId },
        ...input.resume === void 0 ? [] : results.map(({ id: id2, ...result2 }) => ({ type: "TOOL_CALL_RESULT", messageId: id2, ...result2 })),
        { type: "TEXT_MESSAGE_START", messageId: "status-answer", role: "assistant" },
        { type: "TEXT_MESSAGE_CONTENT", messageId: "status-answer", delta: text5 },
        { type: "TEXT_MESSAGE_END", messageId: "status-answer" },
        { type: "RUN_FINISHED", threadId: input.threadId, runId: input.runId }
      ];
      if (row2 !== void 0 && input.resume !== void 0) {
        row2.status = "idle";
        row2.updated = Date.now() - started2;
        row2.read = row2.updated;
        row2.answer = [
          ...results,
          { id: "status-answer", role: "assistant", content: text5 }
        ];
      }
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.end(events.map((event) => `data: ${JSON.stringify(event)}

`).join(""));
    });
  }
  function statusRoute(req, res, path) {
    if (req.method === "POST" && (path === AGENT2 || RESUME.test(path))) {
      process.stdout.write(`thread-status ${req.method} ${req.url}
`);
      run2(req, res);
      return true;
    }
    const match = THREADS2.exec(path);
    if (match === null) {
      return false;
    }
    process.stdout.write(`thread-status ${req.method} ${req.url}
`);
    const [, id2, route] = match;
    const row2 = id2 === void 0 ? void 0 : threads2.get(decodeURIComponent(id2));
    if (id2 === void 0) {
      if ((req.headers.accept ?? "").includes("text/event-stream")) {
        follow(req, res);
        return true;
      }
      const { body: body3, etag } = listing2();
      if (req.headers["if-none-match"] === etag) {
        res.writeHead(304, { ETag: etag }).end();
      } else {
        res.writeHead(200, { "content-type": "application/json", ETag: etag }).end(body3);
      }
    } else if (row2 === void 0) {
      res.writeHead(404).end();
    } else if (route === "read/" && req.method === "POST") {
      row2.read = Date.now() - started2;
      res.writeHead(204).end();
    } else {
      const messages = [
        { id: `u-${id2}`, role: "user", content: row2.title },
        row2.status === "waiting" ? {
          id: `a-${id2}`,
          role: "assistant",
          toolCalls: row2.interrupts.map((interrupt) => ({
            id: interrupt.toolCallId,
            type: "function",
            function: { name: interrupt.message, arguments: '{"target":"invoice-7"}' }
          }))
        } : { id: `a-${id2}`, role: "assistant", content: `Its last run is ${row2.status}.` },
        ...row2.answer === void 0 ? [] : row2.answer
      ];
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ messages }));
    }
    return true;
  }

  // demo/agents-home.mjs
  var AGENTS = "/agents-home/agents/";
  var INBOX = "/agents-home/inbox/";
  var ECHO_CAPABILITIES = "/agents-home/echo-capabilities/";
  var HELD_MS = { slow: 8e3, failing: 1e3 };
  var ORIGIN_PATH = process.env.DEMO_BASE ?? "";
  var NONE = {
    tools_url: null,
    threads_url: null,
    runs_url: null,
    skills_url: null,
    skill_editor_url: null,
    routines_url: null,
    attachments_url: null,
    transcribe_url: null,
    widgets_url: null
  };
  var DIRECTORY = JSON.stringify({
    agents: [
      {
        ...NONE,
        id: "status",
        name: "Status",
        description: "A thread store with run status",
        endpoint: `${ORIGIN_PATH}/status/agent/`,
        threads_url: `${ORIGIN_PATH}/status/threads/`
      },
      {
        ...NONE,
        id: "echo",
        name: "Echo",
        description: "The plain mock agent, which keeps saved widgets",
        endpoint: `${ORIGIN_PATH}/agent/`,
        tools_url: `${ORIGIN_PATH}/tools/`,
        widgets_url: `${ORIGIN_PATH}/widgets/`,
        capabilities_url: `${ORIGIN_PATH}${ECHO_CAPABILITIES}`
      }
    ]
  });
  var CAPABILITIES = JSON.stringify({
    contractVersion: 1,
    surfaces: ["tools", "widgets"],
    identity: { name: "echo" },
    transport: { streaming: true }
  });
  function tagged(body3) {
    return { body: body3, etag: `"${createHash("sha1").update(body3).digest("hex").slice(0, 16)}"` };
  }
  function inbox() {
    const { threads: threads6 } = JSON.parse(listing2().body);
    return tagged(JSON.stringify({ threads: threads6.map((row2) => ({ ...row2, agent_id: "status" })) }));
  }
  function answer(req, res, { body: body3, etag }) {
    if (req.headers["if-none-match"] === etag) {
      res.writeHead(304, { ETag: etag }).end();
    } else {
      res.writeHead(200, { "content-type": "application/json", ETag: etag }).end(body3);
    }
  }
  function follow2(req, res) {
    res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
    let sent = req.headers["last-event-id"] ?? null;
    const tick = () => {
      const { body: body3, etag } = inbox();
      res.write(etag === sent ? ": demo heartbeat\n\n" : `id: ${etag}
data: ${body3}

`);
      sent = etag;
    };
    tick();
    const timer = setInterval(tick, 1e3);
    req.on("close", () => clearInterval(timer));
  }
  function agentsHomeRoute(req, res, path) {
    if (req.method !== "GET" || ![AGENTS, INBOX, ECHO_CAPABILITIES].includes(path)) {
      return false;
    }
    process.stdout.write(`agents-home ${req.method} ${req.url}
`);
    if (path === AGENTS) {
      answer(req, res, tagged(DIRECTORY));
    } else if (path === ECHO_CAPABILITIES) {
      answer(req, res, tagged(CAPABILITIES));
    } else if (req.headers["x-demo-inbox"] in HELD_MS) {
      const how = req.headers["x-demo-inbox"];
      setTimeout(() => {
        if (how === "failing") {
          res.writeHead(500, { "content-type": "application/json" }).end("{}");
        } else {
          answer(req, res, inbox());
        }
      }, HELD_MS[how]);
    } else if ((req.headers.accept ?? "").includes("text/event-stream")) {
      follow2(req, res);
    } else {
      answer(req, res, inbox());
    }
    return true;
  }

  // tests/fixtures/answers.json
  var answers_default = {
    generator: "scripts/record_answer_fixtures.py",
    djangoAgUi: "0.102.0",
    get404: {
      status: 404,
      content_type: "application/json",
      body: '{"error": "no such answer"}'
    },
    postStream: {
      status: 200,
      content_type: "text/event-stream",
      body: 'data: {"type":"RUN_STARTED","timestamp":1796837599497,"threadId":"ans-14efa02016ce5f337beec54e618f820f140d6cc4","runId":"00e58a5cd2f64f1b8904fdea94a89740","protocolVersion":"1.0"}\n\ndata: {"type":"TEXT_MESSAGE_START","timestamp":1796837599504,"messageId":"9251c9d3-f8e1-4916-ad5b-9d793a63774b","role":"assistant"}\n\ndata: {"type":"TEXT_MESSAGE_CONTENT","timestamp":1796837599506,"messageId":"9251c9d3-f8e1-4916-ad5b-9d793a63774b","delta":"**Event "}\n\ndata: {"type":"TEXT_MESSAGE_CONTENT","timestamp":1796837599506,"messageId":"9251c9d3-f8e1-4916-ad5b-9d793a63774b","delta":"42** "}\n\ndata: {"type":"TEXT_MESSAGE_CONTENT","timestamp":1796837599506,"messageId":"9251c9d3-f8e1-4916-ad5b-9d793a63774b","delta":"was "}\n\ndata: {"type":"TEXT_MESSAGE_CONTENT","timestamp":1796837599507,"messageId":"9251c9d3-f8e1-4916-ad5b-9d793a63774b","delta":"*created* "}\n\ndata: {"type":"TEXT_MESSAGE_CONTENT","timestamp":1796837599507,"messageId":"9251c9d3-f8e1-4916-ad5b-9d793a63774b","delta":"by "}\n\ndata: {"type":"TEXT_MESSAGE_CONTENT","timestamp":1796837599507,"messageId":"9251c9d3-f8e1-4916-ad5b-9d793a63774b","delta":"the "}\n\ndata: {"type":"TEXT_MESSAGE_CONTENT","timestamp":1796837599507,"messageId":"9251c9d3-f8e1-4916-ad5b-9d793a63774b","delta":"importer."}\n\ndata: {"type":"TEXT_MESSAGE_END","timestamp":1796837599508,"metadata":{"model_id":"function:function::stream_fn"},"messageId":"9251c9d3-f8e1-4916-ad5b-9d793a63774b"}\n\ndata: {"type":"RUN_FINISHED","timestamp":1796837599512,"threadId":"ans-14efa02016ce5f337beec54e618f820f140d6cc4","runId":"00e58a5cd2f64f1b8904fdea94a89740","outcome":{"type":"success"}}\n\n'
    },
    getDone: {
      status: 200,
      content_type: "application/json",
      body: '{"thread_id": "ans-14efa02016ce5f337beec54e618f820f140d6cc4", "status": "done", "text": "**Event 42** was *created* by the importer.", "run_id": "00e58a5cd2f64f1b8904fdea94a89740", "message_id": "9251c9d3-f8e1-4916-ad5b-9d793a63774b", "generated_at": "2026-12-09T17:33:19.511020+00:00", "degraded": false, "can_regenerate": true}'
    },
    postCurrent: {
      status: 200,
      content_type: "application/json",
      body: '{"thread_id": "ans-14efa02016ce5f337beec54e618f820f140d6cc4", "status": "done", "text": "**Event 42** was *created* by the importer.", "run_id": "00e58a5cd2f64f1b8904fdea94a89740", "message_id": "9251c9d3-f8e1-4916-ad5b-9d793a63774b", "generated_at": "2026-12-09T17:33:19.511020+00:00", "degraded": false, "can_regenerate": true}'
    },
    getRunning: {
      status: 200,
      content_type: "application/json",
      body: '{"thread_id": "ans-14efa02016ce5f337beec54e618f820f140d6cc4", "status": "running", "text": "", "run_id": "28cbd1590a1e4f2bb25a9d2091f92c4f", "message_id": null, "generated_at": null, "degraded": false, "can_regenerate": true}'
    },
    post409: {
      status: 409,
      content_type: "application/json",
      body: '{"error": "the answer is being generated", "thread_id": "ans-14efa02016ce5f337beec54e618f820f140d6cc4"}'
    },
    eventsLiveProbe: {
      live_meta: {
        status: 200,
        content_type: "text/event-stream"
      },
      live_terminated_while_held: false
    },
    eventsReplay: {
      status: 200,
      content_type: "text/event-stream",
      body: 'data: {"type":"RUN_STARTED","timestamp":1796837599522,"threadId":"ans-14efa02016ce5f337beec54e618f820f140d6cc4","runId":"28cbd1590a1e4f2bb25a9d2091f92c4f","protocolVersion":"1.0","input":{"threadId":"ans-14efa02016ce5f337beec54e618f820f140d6cc4","runId":"28cbd1590a1e4f2bb25a9d2091f92c4f","messages":[{"id":"34c3b099633e4be19a9496a5b02b6372","role":"user","content":"Explain event Event 42."}],"tools":[],"context":[]}}\n\ndata: {"type":"MESSAGES_SNAPSHOT","messages":[{"id":"34c3b099633e4be19a9496a5b02b6372","role":"user","content":"Explain event Event 42."}]}\n\nid: 2\ndata: {"type":"TEXT_MESSAGE_START","timestamp":1796837599526,"messageId":"861da1af-a944-4bc5-802d-ba0b0dd04936","role":"assistant"}\n\nid: 3\ndata: {"type":"TEXT_MESSAGE_CONTENT","timestamp":1796837599527,"messageId":"861da1af-a944-4bc5-802d-ba0b0dd04936","delta":"**Event 42** was *regenerated*."}\n\nid: 4\ndata: {"type":"TEXT_MESSAGE_END","timestamp":1796837600533,"metadata":{"model_id":"function:function::stream_fn"},"messageId":"861da1af-a944-4bc5-802d-ba0b0dd04936"}\n\nid: 5\ndata: {"type":"RUN_FINISHED","timestamp":1796837600542,"threadId":"ans-14efa02016ce5f337beec54e618f820f140d6cc4","runId":"28cbd1590a1e4f2bb25a9d2091f92c4f","outcome":{"type":"success"}}\n\n'
    },
    postRegenerate: {
      status: 200,
      content_type: "text/event-stream",
      body: 'data: {"type":"RUN_STARTED","timestamp":1796837600555,"threadId":"ans-14efa02016ce5f337beec54e618f820f140d6cc4","runId":"4917b644c77f4671985120b3aa05e2a6","protocolVersion":"1.0"}\n\ndata: {"type":"TEXT_MESSAGE_START","timestamp":1796837600560,"messageId":"d71d9dbf-f488-49cc-bf7d-97e047612db6","role":"assistant"}\n\ndata: {"type":"TEXT_MESSAGE_CONTENT","timestamp":1796837600562,"messageId":"d71d9dbf-f488-49cc-bf7d-97e047612db6","delta":"**Event "}\n\ndata: {"type":"TEXT_MESSAGE_CONTENT","timestamp":1796837600562,"messageId":"d71d9dbf-f488-49cc-bf7d-97e047612db6","delta":"42** "}\n\ndata: {"type":"TEXT_MESSAGE_CONTENT","timestamp":1796837600562,"messageId":"d71d9dbf-f488-49cc-bf7d-97e047612db6","delta":"was "}\n\ndata: {"type":"TEXT_MESSAGE_CONTENT","timestamp":1796837600563,"messageId":"d71d9dbf-f488-49cc-bf7d-97e047612db6","delta":"*regenerated "}\n\ndata: {"type":"TEXT_MESSAGE_CONTENT","timestamp":1796837600563,"messageId":"d71d9dbf-f488-49cc-bf7d-97e047612db6","delta":"again*."}\n\ndata: {"type":"TEXT_MESSAGE_END","timestamp":1796837600563,"metadata":{"model_id":"function:function::stream_fn"},"messageId":"d71d9dbf-f488-49cc-bf7d-97e047612db6"}\n\ndata: {"type":"RUN_FINISHED","timestamp":1796837600567,"threadId":"ans-14efa02016ce5f337beec54e618f820f140d6cc4","runId":"4917b644c77f4671985120b3aa05e2a6","outcome":{"type":"success"}}\n\n'
    },
    sharedGetRunning: {
      status: 200,
      content_type: "application/json",
      body: '{"thread_id": "ans-bd73b236549d289c8f19e5db5013ad303395fd71", "status": "running", "text": "", "run_id": "595a20f2ca8248fbb5cf375bc49d274d", "message_id": null, "generated_at": null, "degraded": false, "can_regenerate": false}'
    },
    sharedEventsReplay: {
      status: 200,
      content_type: "text/event-stream",
      body: 'data: {"type":"RUN_STARTED","timestamp":1796837600574,"threadId":"ans-bd73b236549d289c8f19e5db5013ad303395fd71","runId":"595a20f2ca8248fbb5cf375bc49d274d","protocolVersion":"1.0","input":{"threadId":"ans-bd73b236549d289c8f19e5db5013ad303395fd71","runId":"595a20f2ca8248fbb5cf375bc49d274d","messages":[{"id":"f67025a96eaa4a8d866ee3ba9d6b5312","role":"user","content":"Explain event Event 42."}],"tools":[],"context":[]}}\n\ndata: {"type":"MESSAGES_SNAPSHOT","messages":[{"id":"f67025a96eaa4a8d866ee3ba9d6b5312","role":"user","content":"Explain event Event 42."}]}\n\nid: 2\ndata: {"type":"TEXT_MESSAGE_START","timestamp":1796837600578,"messageId":"48523304-8083-4d8f-a4ab-c98cc56cd450","role":"assistant"}\n\nid: 3\ndata: {"type":"TEXT_MESSAGE_CONTENT","timestamp":1796837600579,"messageId":"48523304-8083-4d8f-a4ab-c98cc56cd450","delta":"**Event 42** was *explained* for everyone."}\n\nid: 4\ndata: {"type":"TEXT_MESSAGE_END","timestamp":1796837600582,"metadata":{"model_id":"function:function::stream_fn"},"messageId":"48523304-8083-4d8f-a4ab-c98cc56cd450"}\n\nid: 5\ndata: {"type":"RUN_FINISHED","timestamp":1796837600585,"threadId":"ans-bd73b236549d289c8f19e5db5013ad303395fd71","runId":"595a20f2ca8248fbb5cf375bc49d274d","outcome":{"type":"success"}}\n\n'
    },
    sharedGetDone: {
      status: 200,
      content_type: "application/json",
      body: '{"thread_id": "ans-bd73b236549d289c8f19e5db5013ad303395fd71", "status": "done", "text": "**Event 42** was *explained* for everyone.", "run_id": "595a20f2ca8248fbb5cf375bc49d274d", "message_id": "48523304-8083-4d8f-a4ab-c98cc56cd450", "generated_at": "2026-12-09T17:33:20.584798+00:00", "degraded": false, "can_regenerate": false}'
    },
    sharedPost403: {
      status: 403,
      content_type: "application/json",
      body: '{"error": "regenerate is not allowed"}'
    }
  };

  // tests/fixtures/cancelled_answer.json
  var cancelled_answer_default = {
    generator: "scripts/record_answer_fixtures.py",
    djangoAgUi: "0.150.0",
    post409: {
      status: 409,
      content_type: "application/json",
      body: '{"error": "the answer is being generated", "thread_id": "ans-14efa02016ce5f337beec54e618f820f140d6cc4"}'
    },
    cancel202: {
      status: 202,
      content_type: "application/json",
      body: '{"thread_id": "ans-14efa02016ce5f337beec54e618f820f140d6cc4", "cancel_requested": true}'
    },
    cancelledStream: {
      status: 200,
      content_type: "text/event-stream",
      body: 'data: {"type":"RUN_STARTED","timestamp":1798820415763,"threadId":"ans-14efa02016ce5f337beec54e618f820f140d6cc4","runId":"d27ae248fbf34c0ebcba3271835907d3","protocolVersion":"1.0"}\n\ndata: {"type":"TEXT_MESSAGE_START","timestamp":1798820415768,"messageId":"ce23548b-98db-4560-a483-ffd74d1d4b74","role":"assistant"}\n\ndata: {"type":"TEXT_MESSAGE_CONTENT","timestamp":1798820415770,"messageId":"ce23548b-98db-4560-a483-ffd74d1d4b74","delta":"**Event "}\n\ndata: {"type":"TEXT_MESSAGE_CONTENT","timestamp":1798820415770,"messageId":"ce23548b-98db-4560-a483-ffd74d1d4b74","delta":"42** "}\n\ndata: {"type":"TEXT_MESSAGE_CONTENT","timestamp":1798820415770,"messageId":"ce23548b-98db-4560-a483-ffd74d1d4b74","delta":"was "}\n\ndata: {"type":"TEXT_MESSAGE_CONTENT","timestamp":1798820415770,"messageId":"ce23548b-98db-4560-a483-ffd74d1d4b74","delta":"*cut "}\n\ndata: {"type":"TEXT_MESSAGE_CONTENT","timestamp":1798820415771,"messageId":"ce23548b-98db-4560-a483-ffd74d1d4b74","delta":"short*."}\n\ndata: {"type":"TEXT_MESSAGE_END","metadata":{"model_id":"function:function::stream_fn"},"messageId":"ce23548b-98db-4560-a483-ffd74d1d4b74"}\n\ndata: {"type":"RUN_FINISHED","timestamp":1798820425777,"threadId":"ans-14efa02016ce5f337beec54e618f820f140d6cc4","runId":"d27ae248fbf34c0ebcba3271835907d3"}\n\n'
    },
    get404: {
      status: 404,
      content_type: "application/json",
      body: '{"error": "no such answer"}'
    }
  };

  // demo/detached-answers.mjs
  var DETACHED_SUBJECT = "49";
  var STEP_MS = 900;
  var LEASE_MS = 3e3;
  var wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  var run3 = null;
  var idOf = (body3) => /"runId": ?"([^"]+)"/.exec(body3)[1];
  function end(own) {
    own.ended = true;
    if (run3 === own) run3 = null;
  }
  async function write(captured, store2) {
    const own = { id: randomUUID(), log: [], cancelled: false, ended: false };
    run3 = own;
    const lease = setInterval(() => {
      if (own.cancelled) end(own);
    }, LEASE_MS);
    const written = { ...captured, body: captured.body.replaceAll(idOf(captured.body), own.id) };
    for (const frame of written.body.split(/(?<=\n\n)/)) {
      if (own.log.length > 0) await wait(STEP_MS);
      if (own.ended) break;
      own.log.push(frame);
    }
    clearInterval(lease);
    if (own.ended) return;
    store2(written);
    end(own);
  }
  var CUT_END = cancelled_answer_default.cancelledStream.body.split(/(?<=\n\n)/).findLast((frame) => frame !== "");
  async function follow3(res, own) {
    res.writeHead(200, { "Content-Type": answers_default.postStream.content_type });
    let sent = 0;
    while (!own.ended || sent < own.log.length) {
      if (sent < own.log.length) res.write(own.log[sent++]);
      else await wait(50);
    }
    if (!own.log.at(-1).includes("RUN_FINISHED")) res.write(CUT_END.replaceAll(idOf(CUT_END), own.id));
    res.end();
  }
  var detachedRunning = () => run3 === null ? null : answers_default.getRunning;
  function startDetached(res, captured, store2) {
    if (run3 !== null) {
      res.writeHead(409, { "Content-Type": "application/json" });
      res.end(answers_default.post409.body);
      return;
    }
    void write(captured, store2);
    void follow3(res, run3);
  }
  function followDetached(res) {
    if (run3 === null) {
      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(answers_default.get404.body);
      return;
    }
    void follow3(res, run3);
  }
  function cancelDetached(res, subject) {
    const found = subject === DETACHED_SUBJECT && run3 !== null;
    const threadId = JSON.parse(answers_default.getRunning.body).thread_id;
    if (found) run3.cancelled = true;
    const answer5 = found ? { thread_id: threadId, cancel_requested: true } : { error: "the answer has no run in progress", thread_id: threadId };
    res.writeHead(found ? 202 : 404, { "Content-Type": "application/json" });
    res.end(JSON.stringify(answer5));
  }

  // demo/answer.mjs
  var ANSWER = "/answers/answers/explain-event/";
  var EVENTS = `${ANSWER}events/`;
  var CANCEL = `${ANSWER}cancel/`;
  var STEP_MS2 = 120;
  var HEARTBEAT = ": django-ag-ui heartbeat\n\n";
  var HEARTBEAT_MS = 1e3;
  var SLOW_MS = 2e3;
  var stored = /* @__PURE__ */ new Map();
  var refused = false;
  function writtenBy(captured) {
    const events = captured.body.split("\n\n").filter((frame) => frame.startsWith("data: ")).map((frame) => JSON.parse(frame.slice(6)));
    const said = events.filter((event) => event.type === "TEXT_MESSAGE_CONTENT");
    return {
      text: said.map((event) => event.delta).join(""),
      run_id: events[0].runId,
      message_id: said[0].messageId
    };
  }
  function withStored(captured, answer5) {
    return {
      ...captured,
      body: JSON.stringify({ ...JSON.parse(captured.body), ...answer5 })
    };
  }
  function send(res, captured) {
    res.writeHead(captured.status, { "Content-Type": captured.content_type });
    res.end(captured.body);
  }
  async function trickle(res, captured) {
    res.writeHead(captured.status, { "Content-Type": captured.content_type });
    for (const frame of captured.body.split(/(?<=\n\n)/)) {
      res.write(frame);
      await new Promise((resolve) => setTimeout(resolve, STEP_MS2));
    }
    res.end();
  }
  function stall(res, captured) {
    res.writeHead(captured.status, { "Content-Type": captured.content_type });
    res.write(captured.body.split(/(?<=\n\n)/)[0]);
    const beat = setInterval(() => res.write(HEARTBEAT), HEARTBEAT_MS);
    res.on("close", () => clearInterval(beat));
  }
  function body(req) {
    return new Promise((resolve) => {
      let raw = "";
      req.on("data", (chunk) => {
        raw += chunk;
      });
      req.on("end", () => resolve(JSON.parse(raw || "{}")));
    });
  }
  function answerRoute(req, res, path) {
    if (path === CANCEL && req.method === "POST") {
      void body(req).then((asked) => cancelDetached(res, asked.subject));
      return true;
    }
    if (path === ANSWER && req.method === "GET") {
      const subject = new URL(req.url, "http://demo").searchParams.get("subject");
      const answer5 = () => send(
        res,
        subject === "running" ? answers_default.sharedGetRunning : subject === DETACHED_SUBJECT && detachedRunning() !== null ? detachedRunning() : stored.has(subject) ? withStored(answers_default.getDone, stored.get(subject)) : answers_default.get404
      );
      setTimeout(answer5, subject === "48" ? SLOW_MS : 0);
      return true;
    }
    if (path === ANSWER && req.method === "POST") {
      void body(req).then((asked) => {
        const fresh = !stored.has(asked.subject);
        if (asked.subject === "46" || asked.subject === "47" && asked.regenerate === true) {
          stall(res, answers_default.postRegenerate);
        } else if (asked.subject === DETACHED_SUBJECT && (fresh || asked.regenerate === true)) {
          const captured = asked.regenerate === true ? answers_default.postRegenerate : answers_default.postStream;
          startDetached(res, captured, (run7) => stored.set(asked.subject, writtenBy(run7)));
        } else if (asked.subject === "48" && !refused) {
          refused = true;
          res.writeHead(500).end();
        } else if (asked.regenerate === true) {
          stored.set(asked.subject, writtenBy(answers_default.postRegenerate));
          void trickle(res, answers_default.postRegenerate);
        } else if (fresh) {
          stored.set(asked.subject, writtenBy(answers_default.postStream));
          void trickle(res, answers_default.postStream);
        } else {
          send(res, withStored(answers_default.postCurrent, stored.get(asked.subject)));
        }
      });
      return true;
    }
    if (path === EVENTS && req.method === "GET") {
      const subject = new URL(req.url, "http://demo").searchParams.get("subject");
      if (subject === DETACHED_SUBJECT) {
        followDetached(res);
        return true;
      }
      void trickle(res, subject === "running" ? answers_default.sharedEventsReplay : answers_default.eventsReplay);
      return true;
    }
    return false;
  }

  // demo/detached-runs.mjs
  var AGENT3 = "/detached/agent/";
  var QUEUED_AGENT = "/detached/queued/agent/";
  var THREADS3 = /^\/detached\/threads\/(?:([^/]+)\/(events\/|cancel\/|answer\/)?)?$/;
  var CHUNK_MS = 600;
  var CANCEL_LANDS_MS = 3e3;
  var ANSWER2 = [
    "This answer streams slowly on purpose, ",
    "a few words at a time, ",
    "for about twelve seconds. ",
    "Switch to the other thread now: ",
    "the request is aborted, ",
    "but the run carries on here on the server. ",
    "Come back and the element asks whether it is still going, ",
    "replays it from its start ",
    "and follows it live to the end. ",
    "Press Stop instead and it posts the thread's cancel, ",
    "which lands a few seconds later; ",
    "a Send in that window is refused with a 409, ",
    "so your message waits under the Stopped note ",
    "and is answered once this run has let go. ",
    "That is the whole answer."
  ];
  var LATE_REPLAY_MS = 4e3;
  var WAKE_MS = 4e3;
  var REPORT = [
    "A child reported back, ",
    "so the server started this run on the thread by itself, ",
    "and the chat already showing the thread joined it."
  ];
  var BRIEF_REPORT = ["A child reported back in brief: this run was over before the chat looked."];
  function called(name, args, result2) {
    const id2 = randomUUID();
    const call = { id: id2, type: "function", function: { name, arguments: JSON.stringify(args) } };
    return {
      id: id2,
      name,
      events: [
        { type: "TOOL_CALL_START", toolCallId: id2, toolCallName: name },
        { type: "TOOL_CALL_ARGS", toolCallId: id2, delta: call.function.arguments },
        { type: "TOOL_CALL_END", toolCallId: id2 },
        ...result2 === void 0 ? [] : [resultOf(id2, result2)]
      ],
      messages: [
        { id: randomUUID(), role: "assistant", toolCalls: [call] },
        ...result2 === void 0 ? [] : [{ id: randomUUID(), role: "tool", toolCallId: id2, content: result2 }]
      ]
    };
  }
  function resultOf(toolCallId, content) {
    return { type: "TOOL_CALL_RESULT", messageId: randomUUID(), toolCallId, content, role: "tool" };
  }
  function deletion() {
    const asks = called("delete_invoice", { target: "invoice-7" });
    return [called("add_note", { text: "Deleting invoice 7" }, "noted"), { ...asks, asks: true }];
  }
  function answered(toolCallId, approved) {
    const content = approved ? "deleted invoice-7" : "declined";
    const metadata = approved ? {} : { metadata: { outcome: "denied" } };
    const result2 = {
      events: [{ ...resultOf(toolCallId, content), ...metadata }],
      messages: [{ id: randomUUID(), role: "tool", toolCallId, content, ...metadata }]
    };
    return approved ? [result2, called("send_receipt", { target: "invoice-7" }, "sent"), "Deleted, ", "and the receipt ", "is sent."] : [result2, "Invoice 7 ", "stays."];
  }
  function reportFor(asked) {
    if (/report in brief/i.test(asked)) {
      return BRIEF_REPORT;
    }
    return /report back/i.test(asked) ? REPORT : null;
  }
  var threads3 = /* @__PURE__ */ new Map();
  function thread(threadId) {
    let row2 = threads3.get(threadId);
    if (row2 === void 0) {
      row2 = { title: "New conversation", messages: [], updatedAt: Date.now(), run: null };
      threads3.set(threadId, row2);
    }
    return row2;
  }
  function json(res, status, body3) {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(body3));
  }
  function openStream(res) {
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive"
    });
  }
  function write2(res, event) {
    res.write(`data: ${JSON.stringify(event)}

`);
  }
  function append(run7, event) {
    run7.log.push(event);
    for (const res of run7.tails) {
      write2(res, event);
    }
  }
  function end2(run7, row2) {
    run7.done = true;
    clearInterval(run7.timer);
    row2.messages = [
      ...run7.input,
      ...run7.added,
      ...run7.text === "" ? [] : [{ id: run7.messageId, role: "assistant", content: run7.text }]
    ];
    row2.updatedAt = Date.now();
    for (const res of run7.tails) {
      res.end();
    }
    run7.tails.clear();
  }
  function tail(run7, res, from) {
    for (const event of run7.log.slice(from)) {
      write2(res, event);
    }
    if (run7.done) {
      res.end();
      return;
    }
    run7.tails.add(res);
    res.on("close", () => {
      run7.tails.delete(res);
      if (!run7.detach && !run7.done && res === run7.origin) {
        run7.cancelAt = Date.now();
      }
    });
  }
  function startRun(res, body3, queued2 = false, script = ANSWER2) {
    const threadId = body3.threadId;
    const row2 = thread(threadId);
    if (row2.run !== null && !row2.run.done) {
      if (res === null) {
        return;
      }
      json(res, 409, {
        error: "the thread has a run in progress",
        thread_id: threadId,
        run_id: row2.run.runId
      });
      return;
    }
    const given = body3.resume?.[0];
    const waiting2 = row2.run?.asked ?? null;
    if (given !== void 0 && (waiting2 === null || given.interruptId !== waiting2.id)) {
      json(res, 404, { error: "no call is held for that answer", thread_id: threadId });
      return;
    }
    const input = Array.isArray(body3.messages) ? body3.messages : [];
    const asked = input.filter((message) => message.role === "user").at(-1);
    if (row2.messages.length === 0 && typeof asked?.content === "string" && asked.content !== "") {
      row2.title = asked.content.slice(0, 60);
    }
    const steps = given !== void 0 ? answered(waiting2.toolCallId, given.payload?.approved === true) : /delete invoice 7/i.test(asked?.content ?? "") && res !== null ? deletion() : script;
    const run7 = {
      runId: randomUUID(),
      messageId: randomUUID(),
      input,
      log: [],
      tails: /* @__PURE__ */ new Set(),
      // The messages of its calls, and the approval it ended waiting for.
      added: [],
      asked: null,
      text: "",
      done: false,
      detach: body3.forwardedProps?.detach === true,
      // Whether a replay of it was refused already, for the prompt that asks for that.
      refused: false,
      cancelAt: null,
      origin: queued2 ? null : res,
      timer: null
    };
    row2.run = run7;
    row2.messages = input;
    row2.updatedAt = Date.now();
    append(run7, { type: "RUN_STARTED", threadId, runId: run7.runId });
    let next = 0;
    let speaking = false;
    const speak = () => {
      speaking = true;
      append(run7, { type: "TEXT_MESSAGE_START", messageId: run7.messageId, role: "assistant" });
    };
    if (typeof steps[0] === "string") {
      speak();
    }
    run7.timer = setInterval(() => {
      const cancelled = run7.cancelAt !== null && Date.now() >= run7.cancelAt;
      if (!cancelled && next < steps.length) {
        const step3 = steps[next];
        next += 1;
        if (typeof step3 === "string") {
          if (!speaking) {
            speak();
          }
          run7.text += step3;
          append(run7, { type: "TEXT_MESSAGE_CONTENT", messageId: run7.messageId, delta: step3 });
          return;
        }
        for (const event of step3.events) {
          append(run7, event);
        }
        run7.added.push(...step3.messages);
        if (step3.asks === true) {
          run7.asked = {
            id: `int-${step3.id}`,
            reason: "tool_call",
            message: step3.name,
            toolCallId: step3.id,
            metadata: { destructive: true, kind: "approval" }
          };
        }
        return;
      }
      if (speaking) {
        append(run7, { type: "TEXT_MESSAGE_END", messageId: run7.messageId });
      }
      append(run7, {
        type: "RUN_FINISHED",
        threadId,
        runId: run7.runId,
        ...cancelled ? {} : {
          outcome: run7.asked === null ? { type: "success" } : { type: "interrupt", interrupts: [run7.asked] }
        }
      });
      end2(run7, row2);
      const report = script === ANSWER2 ? reportFor(asked?.content ?? "") : null;
      if (!cancelled && report !== null) {
        setTimeout(() => {
          const woken = { threadId, messages: row2.messages, forwardedProps: { detach: true } };
          startRun(null, woken, true, report);
        }, WAKE_MS);
      }
    }, CHUNK_MS);
    if (queued2) {
      if (res !== null) {
        json(res, 200, { thread_id: threadId, run_id: run7.runId });
      }
      return;
    }
    openStream(res);
    tail(run7, res, 0);
  }
  function statusOf({ run: run7 }) {
    if (run7 === null || run7.done && run7.asked === null) {
      return "idle";
    }
    return run7.done ? "waiting" : "running";
  }
  function answer2(res, threadId, row2) {
    const asked = row2 === void 0 || statusOf(row2) !== "waiting" ? null : row2.run.asked;
    if (asked === null) {
      json(res, 404, { error: "the thread waits on nothing", thread_id: threadId });
      return;
    }
    const resume = [{ interruptId: asked.id, status: "resolved", payload: { approved: true } }];
    const forwardedProps = { detach: true };
    startRun(res, { threadId, messages: row2.messages, resume, forwardedProps }, true);
  }
  function probe(res, threadId, row2) {
    if (row2?.run == null) {
      json(res, 404, { error: "the thread has no run", thread_id: threadId });
      return;
    }
    const { run: run7 } = row2;
    json(res, 200, {
      thread_id: threadId,
      run_id: run7.runId,
      status: statusOf(row2),
      events: [{ seq: 1, event: run7.log[0] }],
      after: 1,
      done: false
    });
  }
  function replay(res, row2) {
    const { run: run7 } = row2;
    const asked = run7.input.filter((message) => message.role === "user").at(-1)?.content ?? "";
    if (/rejoin fails/i.test(asked) && !run7.refused) {
      run7.refused = true;
      setTimeout(() => json(res, 503, { error: "the run log is out of reach" }), LATE_REPLAY_MS);
      return;
    }
    if (/rejoin slowly/i.test(asked)) {
      setTimeout(() => sendReplay(res, run7), LATE_REPLAY_MS);
      return;
    }
    sendReplay(res, run7);
  }
  function sendReplay(res, run7) {
    openStream(res);
    write2(res, run7.log[0]);
    write2(res, { type: "MESSAGES_SNAPSHOT", messages: run7.input });
    tail(run7, res, 1);
  }
  function cancel(res, threadId, row2) {
    const run7 = row2?.run;
    if (run7 == null || run7.done) {
      json(res, 404, { error: "the thread has no run in progress", thread_id: threadId });
      return;
    }
    run7.cancelAt ??= Date.now() + CANCEL_LANDS_MS;
    json(res, 202, { thread_id: threadId, cancel_requested: true });
  }
  function readBody(req) {
    return new Promise((resolve) => {
      let body3 = "";
      req.on("data", (chunk) => {
        body3 += chunk;
      });
      req.on("end", () => resolve(body3));
    });
  }
  function detachedRoute(req, res, path) {
    if (path.startsWith("/detached/")) {
      process.stdout.write(`detached-runs ${req.method} ${req.url}
`);
    }
    if (req.method === "POST" && (path === AGENT3 || path === QUEUED_AGENT)) {
      readBody(req).then((body3) => startRun(res, JSON.parse(body3), path === QUEUED_AGENT));
      return true;
    }
    const match = THREADS3.exec(path);
    if (match === null) {
      return false;
    }
    const [, id2, route] = match;
    const threadId = id2 === void 0 ? void 0 : decodeURIComponent(id2);
    const row2 = threadId === void 0 ? void 0 : threads3.get(threadId);
    if (threadId === void 0) {
      const rows3 = [...threads3.entries()].filter(([, listed]) => listed.messages.length > 0).sort(([, a], [, b]) => b.updatedAt - a.updatedAt).map(([listedId, listed]) => ({
        thread_id: listedId,
        title: listed.title,
        updated_at: new Date(listed.updatedAt).toISOString(),
        preview: "",
        status: statusOf(listed),
        ...statusOf(listed) === "waiting" ? { interrupts: [listed.run.asked], run_id: listed.run.runId } : {}
      }));
      json(res, 200, { threads: rows3 });
    } else if (route === "events/" && req.method === "GET") {
      if (new URL(req.url, "http://demo").searchParams.get("limit") === "1") {
        probe(res, threadId, row2);
      } else if (row2?.run == null) {
        json(res, 404, { error: "the thread has no run", thread_id: threadId });
      } else {
        replay(res, row2);
      }
    } else if (route === "cancel/" && req.method === "POST") {
      cancel(res, threadId, row2);
    } else if (route === "answer/" && req.method === "POST") {
      answer2(res, threadId, row2);
    } else if (route === void 0 && req.method === "GET") {
      if (row2 === void 0) {
        json(res, 404, { error: "no such thread" });
      } else {
        json(res, 200, { messages: row2.messages });
      }
    } else if (route === void 0 && req.method === "PATCH") {
      readBody(req).then((body3) => {
        if (row2 !== void 0) {
          row2.title = JSON.parse(body3).title ?? row2.title;
        }
        res.writeHead(204);
        res.end();
      });
    } else if (route === void 0 && req.method === "DELETE") {
      threads3.delete(threadId);
      res.writeHead(204);
      res.end();
    } else {
      json(res, 405, { error: "method not allowed" });
    }
    return true;
  }

  // demo/mentions.mjs
  var TRIGGERS = [
    { name: "people", trigger: "@", label: "People" },
    { name: "threads", trigger: "#", label: "Conversations" },
    { name: "pinned", trigger: "\u{1F4CC}", label: "Pinned pages" }
  ];
  var OFFERED = {
    people: [
      { id: "42", kind: "person", label: "Ana Silva", description: "Sales" },
      { id: "43", kind: "person", label: "Ana Silva", description: "Support" },
      { id: "44", kind: "person", label: "Anders Berg", description: "Finance" },
      { id: "45", kind: "person", label: "\u05E0\u05D5\u05E2\u05D4 \u05DC\u05D5\u05D9", description: "\u05DE\u05DB\u05D9\u05E8\u05D5\u05EA" },
      { id: "46", kind: "person", label: "Wilhelmina van der Berg-Oosterhuis of the Rotterdam office" },
      { id: "7", kind: "team", label: "Analytics", description: "Six people" }
    ],
    threads: [
      { id: "7", kind: "thread", label: "Launch plan", description: "Yesterday" },
      { id: "8", kind: "thread", label: "Quarterly numbers", description: "Last week" }
    ],
    pinned: [
      { id: "12", kind: "page", label: "Travel policy", description: "Handbook" },
      { id: "13", kind: "page", label: "Release calendar", description: "Handbook" }
    ]
  };
  var MANY = Array.from({ length: 50 }, (_, at3) => ({
    id: `many-${at3 + 1}`,
    kind: "person",
    label: `Person ${at3 + 1}`
  }));
  function mentionsRoute(res, query) {
    const json4 = (status, body3) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(body3));
    };
    const name = query.get("trigger");
    const open2 = query.get("thread");
    const offered = OFFERED[name]?.filter(({ kind, id: id2 }) => kind !== "thread" || id2 !== open2);
    const asked = (query.get("q") ?? "").toLowerCase();
    if (name === null) {
      json4(200, TRIGGERS);
    } else if (offered === void 0) {
      json4(404, { error: "no such trigger" });
    } else if (asked === "fail") {
      json4(503, { error: "the directory is down" });
    } else if (asked === "many") {
      json4(200, MANY);
    } else if (asked === "slow") {
      setTimeout(() => json4(200, offered), 2e3);
    } else {
      json4(200, offered.filter(({ label }) => label.toLowerCase().includes(asked)));
    }
  }

  // demo/named-agents.mjs
  var GRANTABLE = [
    { name: "list_invoices", destructive: false },
    { name: "search_tickets", destructive: false },
    { name: "send_reminder", destructive: true }
  ];
  var MOST = { name: 120, description: 300, instructions: 2e4 };
  var AMOUNT = /^\d{1,8}(\.\d{1,4})?$/;
  var GONE = "Nobody answers for this agent any more.";
  var EDITOR = { canMention: true, canWrite: true, canSetLimits: true };
  var ROWS = [
    {
      id: "1",
      handle: "release-manager",
      name: "Release manager",
      description: "Checks each night's release and says which region is behind.",
      instructions: "Start with the regions that failed.\nName the service, the version and how long it has been waiting.",
      steward: "Ana Silva",
      ownTools: ["search_tickets", "read_deploys"],
      limits: { runUsd: "0.5000", dayUsd: "5.0000" },
      acme_team: "Platform",
      ...EDITOR
    },
    {
      id: "2",
      handle: "weekly-report-7f3a9c21b04e",
      name: "Weekly report",
      description: "Sums up the week for the team, from closed tickets and merged changes.",
      instructions: "Be brief. Name the three largest changes first.",
      steward: "Ana Silva",
      ownTools: [],
      limits: { runUsd: null, dayUsd: null },
      acme_team: "Finance",
      ...EDITOR
    },
    {
      id: "3",
      handle: "invoice-chaser-2b9e",
      name: "Invoice chaser",
      description: "Finds invoices past their date and drafts a reminder for each.",
      instructions: "Never remind anybody twice in one week.",
      state: "paused",
      pausedReason: "It spent its daily limit three days in a row.",
      steward: "Marc Roux",
      ownTools: ["list_invoices", "send_reminder"],
      limits: { runUsd: "0.25", dayUsd: "2" },
      acme_team: "Finance",
      ...EDITOR
    },
    {
      // Off with nobody to answer for it: turning it on asks whether the person will.
      id: "4",
      handle: "onboarding-guide-91c4",
      name: "Onboarding guide",
      description: "Answers a new colleague's questions in their first weeks.",
      instructions: "Link to the handbook page for everything you say.",
      state: "off",
      steward: "",
      ownTools: [],
      limits: { runUsd: "1", dayUsd: null },
      acme_team: "People",
      ...EDITOR
    },
    {
      // The same, and this caller may not answer for it: the second 409 is shown and not asked again.
      id: "5",
      handle: "payroll-check-0d3f",
      name: "Payroll check",
      description: "Compares this month's payroll with the last.",
      instructions: "",
      state: "off",
      steward: "",
      ownTools: [],
      limits: { runUsd: null, dayUsd: "3" },
      acme_team: "Finance",
      ...EDITOR
    },
    {
      // Read only, and it can be asked.
      id: "6",
      handle: "support-triage",
      name: "Support triage",
      shownName: "Support triage (Acme)",
      description: "Sorts new tickets by product and urgency.",
      instructions: "Read the whole ticket before you label it.\n\nUrgent is an outage, or money lost. Everything else is normal.",
      steward: "Marc Roux",
      ownTools: ["search_tickets"],
      canMention: true,
      acme_team: "Support"
    },
    {
      // Every optional key left out, and no name: it goes by its handle.
      id: "7",
      handle: "nightly-index",
      name: "",
      description: "",
      instructions: ""
    },
    {
      // May write its texts and see its limits, and not set them.
      id: "8",
      handle: "meeting-notes-55aa",
      name: "Meeting notes",
      description: "Turns a recording into decisions and who does what.",
      instructions: "Decisions first, then open questions.",
      steward: "Ana Silva",
      ownTools: ["search_tickets"],
      limits: { runUsd: "0.50", dayUsd: null },
      canMention: true,
      canWrite: true,
      acme_team: "People"
    },
    {
      id: "9",
      handle: "translator-77",
      name: "\xDCbersetzung f\xFCr die Kundenkommunikation in \xD6sterreich",
      description: "\xDCbersetzt Antworten an Kundinnen und Kunden und h\xE4lt sich an das Glossar.",
      instructions: "Siezen.",
      steward: "Marc Roux",
      canMention: true
    },
    {
      id: "10",
      handle: "brand-voice",
      name: "Brand voice",
      description: "Reads a text and marks what does not sound like us.",
      instructions: "Quote the sentence, then say what is wrong with it.",
      steward: "Marc Roux",
      canMention: true
    },
    {
      id: "11",
      handle: "incident-scribe",
      name: "Incident scribe",
      description: "Keeps the timeline while an incident is open.",
      instructions: "Times in UTC.",
      steward: "Ana Silva",
      canMention: true
    }
  ].map((row2) => ({ state: "on", pausedReason: "", ...row2 }));
  var made = ROWS.length;
  function shown(row2, viewer) {
    if (viewer !== "reader") {
      return row2;
    }
    const { canWrite: _write, canSetLimits: _set, limits: _limits, ...rest } = row2;
    return rest;
  }
  function draftRefusal(draft) {
    for (const [field, limit] of Object.entries(MOST)) {
      if (typeof draft[field] !== "string") {
        return [400, { error: `Send '${field}' as a string.`, field }];
      }
      if ([...draft[field]].length > limit) {
        const error = `An agent's ${field} has at most ${limit} characters.`;
        return [400, { error, field, code: `${field}_too_long`, params: { limit } }];
      }
    }
    return /ignore all/i.test(draft.instructions) ? [400, { error: "The content scanner refused these instructions.", field: "instructions" }] : null;
  }
  function limitsRefusal(limits, row2) {
    for (const field of ["runUsd", "dayUsd"]) {
      const amount = limits?.[field];
      if (amount !== null && !(typeof amount === "string" && AMOUNT.test(amount))) {
        const error = "Write an amount in US dollars, such as 5 or 0.50.";
        return [400, { error, field, code: "bad_amount" }];
      }
    }
    const known = [...row2.ownTools, ...GRANTABLE.map(({ name }) => name)];
    const other = limits.ownTools.find((name) => !known.includes(name));
    return other === void 0 ? null : [400, { error: `There is no tool named ${other}.`, field: "ownTools" }];
  }
  function patch(row2, body3) {
    if ("enabled" in body3 === "limits" in body3) {
      return [400, { error: "Send exactly one of 'enabled' and 'limits'." }];
    }
    if ("limits" in body3) {
      const refused2 = limitsRefusal(body3.limits, row2);
      if (refused2 !== null) {
        return refused2;
      }
      const { ownTools, ...limits } = body3.limits;
      Object.assign(row2, { limits, ownTools });
      return [200, row2];
    }
    if (body3.enabled === false) {
      row2.state = row2.state === "on" ? "off" : row2.state;
      return [200, row2];
    }
    if (row2.steward === "") {
      if (body3.answerForIt !== true || row2.id === "5") {
        return [409, { error: GONE, code: "needs_steward" }];
      }
      row2.steward = "You";
    }
    Object.assign(row2, { state: "on", pausedReason: "" });
    return [200, row2];
  }
  function namedAgentsRoute(req, res, path) {
    const viewer = req.headers["x-demo-named-agents"];
    const json4 = (status, body3) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(body3));
    };
    const id2 = decodeURIComponent(path.slice("/named-agents/".length).replace(/\/$/, ""));
    if (viewer === "down") {
      json4(503, { error: "down" });
      return;
    }
    if (req.method === "GET") {
      const agents = viewer === "none" ? [] : ROWS.map((row3) => shown(row3, viewer));
      json4(200, viewer === "reader" ? { agents } : { agents, canCreate: true, grantable: GRANTABLE });
      return;
    }
    const row2 = ROWS.find((each) => each.id === id2);
    let text5 = "";
    req.on("data", (chunk) => {
      text5 += chunk;
    });
    req.on("end", () => {
      const body3 = JSON.parse(text5);
      if (viewer === "reader" || row2 !== void 0 && row2.canWrite !== true) {
        json4(403, { error: "You may not change this agent." });
      } else if (id2 !== "" && row2 === void 0) {
        json4(404, { error: "There is no such agent." });
      } else if (req.method === "PATCH") {
        json4(...patch(row2, body3));
      } else {
        const refused2 = draftRefusal(body3);
        if (refused2 !== null) {
          json4(...refused2);
          return;
        }
        const texts = {
          name: body3.name.trim(),
          description: body3.description.trim(),
          instructions: body3.instructions.trim()
        };
        if (row2 !== void 0) {
          Object.assign(row2, texts);
          json4(200, row2);
          return;
        }
        made += 1;
        const created = {
          id: String(made),
          handle: `agent-${made}-${Date.now().toString(16)}`,
          ...texts,
          state: "on",
          pausedReason: "",
          steward: "You",
          ownTools: [],
          limits: { runUsd: "0.50", dayUsd: null },
          ...EDITOR
        };
        ROWS.push(created);
        json4(201, created);
      }
    });
  }

  // demo/model-files.mjs
  var PICTURE = "iVBORw0KGgoAAAANSUhEUgAAAwAAAAIACAMAAAACKPsIAAAAM1BMVEVGUJZaXJBuaIqCdISWgH6qjHj/6KpgSni+mHLSpGw6NFzmsGYsQnD61pYmOmQgMlgaKkw3kK+QAAAIVklEQVR42u3Z3XIdNRCFUfFnJQIC7/+0pIoqLkwCnjkjqdW9vmsSF629KrZPa5IkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkPdUPUuEAEAASABIAEgASABIAEgASABIAEgASABIAEgASABIAEgASABIAEgASABIAEgASABIAEgASABIAEgASABIAEgASABIAEgASANLDAH6UCgeAAJAAkACQAJAAkACQAJAAkACQAJAAkACQAJAAkACQAJAAkACQAJAAkACQAJAAkACQAJAAkACQAJAAkACQAJAAkACQAJBmAPhJKhwAAkACQAJAAkACQAJAAkACQAJAAkACQAJAAkACQAJAAkACQAJAAkACQAJAAkACQAJAAkACQAJAAkACQAJAAkACQAJAAkACQHoYwM9S4QAQABIAEgASABIAEgASABIAEgASABIAEgASABIAEgASABIAEgASABIAEgASABIAEgASABIAEgASABIAEgASABIAEgASABIA0sMAfpEKB4AAkACQAJAAUJXevh0AKjv+aggAMP7SCAAw/9IEALD+0gYAMP/SBAAw/9IEADD/0gQAMP/SBACw/9ICADD/0gQAsP/SAgCw/9ICADD/0gQAsP/SAgCw/9ICALD/0gIAsP/SAgCw/7wC+r8DwP5LCOj/FQD2n1lA/0gA2H9KAf3jAWD/yQT0iwEAQB4A/U4A2H8OAb0DoIX7jyWg970A/v/XTcq2/zgC+gu1+V/dHgGIOv9XAVz6hZOS7T+EgN63Abj+Kyfl2v9+Ab1vA3DrqxknAKHm/xXApzu98AU/aXJvK9v4/9n7LgCvfk0bBSDI/O8AeOTLmmmO/W8T0HcBeOwLMwDA/vlfBdAfzVjP3/8OAY+OsO3bPwMA7J7/JQB9SiZ79v4XC3h8f23v/BkAYO/3IG3//hEAYN8IW4D5M3Dy/pcJmLO7FmT/CACwZYMtyvwZOHX/SwT0fQD62qwYgJUbbMH2jwAASyfYos2fAQBWTrBF3D8DR+1/poDpO2tB988AAEsG2MLOH4LyAPpWAD1KS64KQDgAa9bVwu//mX1W+Afn7S2RgFXLakfs//46K33blQjAulG1c/Z/ZZ4lf/ZIA2DlnNph8//+Sv38nQPA4g21g/fvd1D5ACx/4mb/aQycD2DD+zb7T0PgcAB7XrfZfxoCRwPY9bbN/tMQOBfAxpdt9p+GwKEA9r5rM/80BE4EsP1Vm/2nIXAagBBv2uw/DYGTAIR50Wb/aQgcAiDWezb7TyNg9sq/f5O3A5f/DoBhn09g+e4z1Ow/jQDbvw3ApjMQsP07AD5/zaAv9zlg1n8TgDnnIGD99wDYchIB1n8LgCVnIWD9dwCYcRoB5g9AbQLWD0BpAeYPQGkB5g9AaQHmD0BtAuYPQGkB5g9AaQHmD0BpAvYPAAHmD0BZAeYPAAHmD0BZAvYPQGkB5g8AAfYPQFkB5g8AAfYPQFkC5g8AAfYPQFkB5g8AAfYPQFkB5g9AbQL2D8CmxgdaLsDh/+7bAIbVLrr/Qgh15n/n8O8AfB+HJr3AfAUF9v/i4d8BwGD9E0xVkHr+jx3+PQAIlj/BNAVJ9//42duHf1rQvPFPQJBw/lNO3i79yKwxvccEuPtLACDYMP4nETj86wAY2DD+Zww4/EMAGNix/pcNOPyDAIojGFv79U4O/ziAqgZGgEruf9l125X/2PoPMODw8wBUMjCCVWb/i+/arv8R649rwOEXAMhOYMQt9/63nLTd/HPWH8+Awy8EkNLAOKN8+994zPbSnzb/MAYcfgeAPAbGcSXZ/+4zttf/CuvfTsDhdwI43MA4uZPnH+OC7am/yCvsMuDwIQCcSGDkyOFjADjsKUamHD4GgHOeYqTL4WMAOOEpRtIcPgaA2E8xUufwMQBEfYmRP4ePASDgU4wqOXwMAKGeYtTK4WMACPIUo2IOHwPA9qcYdXP4GAA2vsUon8PHALDjKazf4SMBWPoUZu/wAQGseQt7d/jAACa/haE7fHwAk97CwPcc/uBjtCxvYdcOfyCAR17DnB3+bAC3H8OEHT4NgCvvYbUOnxaABIAEgDQfwG86vd/jdN7xAAAAAAEAgFQwAASABIAEgASABIAEgASABIAi53NgAAAAAAAAAACAAPsHAAAAAAAAAAAAAAAAAAAAgAD7B0ACQAJAAkAASABIAEgASABIAOikfA4MAAAAAAAAAAAAAAAAAAAAAAH2DwAAAAAAAAAAAAAAABIAEgACQAJAAkACQCoF4ItUOAAEgHK07XNgAAQAACoqwLdAAgAAAQCAAABAAACgKgK+ACAAAJAAkACQAJAAkACQAJAAkACQANCkfA4MAAAAAAAAAAAAAAAABNg/AAAAAAAAAAAAAAAAAAAAABIAAkACQAJAAkACQAJAAkACQAflc2AACLB/AAAAAAAAAAAAAAAAAAAAAAiwfwAAAOAfAH8oX4sAZDgVACodAAJAAkACQAJAAkACQAJAAkBn5XNgAAAAAAAAAACAAPsHAAAAAAAAAAAAAAAAAAAAgIDq+wdAtQNAAEgASABIAEgASABIAEgA6Lx8DgwAAAAAAAAAAAAAAAAAAAAAAfYPAAAAAAAAAAAAAIBUNQAEgASABIAEgASABIAEgJQYwJ9K3JTPgVNdCAAAABABRfcPAAAACAAABAAAAgAAEVBm/wAAAIBUNgAEgASABIAEgASABIAEgASAjs3nwAAAAAAAAAAAAAAAAECA/QMAAAAAAACAAABAAAAglQsAASABIAEgASABIAEgASABoJPzOTAABNg/AAAAAAAAAAAAAAAAAAAAAARU3j8AANQG8BdV6N6s1DBj0QAAAABJRU5ErkJggg==";
  var file = (mediaType, base64, declared = mediaType) => ({
    activityType: "pydantic_ai_file",
    content: { url: `data:${mediaType};base64,${base64}`, media_type: declared }
  });
  var PAGE = "<!doctype html><script>alert('ran')<\/script><h1>Weekly report</h1>";
  var DRAWING = "<svg xmlns='http://www.w3.org/2000/svg' width='40' height='40'><script>alert('ran')<\/script></svg>";
  var MODEL_PICTURE = file("image/png", PICTURE);
  var MODEL_FILES = [
    file("text/html", btoa(PAGE)),
    file("image/svg+xml", btoa(DRAWING)),
    file("text/csv", btoa("week,orders\n50,12\n")),
    file("text/html", btoa(PAGE), "image/png"),
    { activityType: "pydantic_ai_file", content: { url: "https://example.com/a.png", media_type: "image/png" } },
    {
      activityType: "pydantic_ai_uploaded_file",
      content: { file_id: "file-abc123", provider_name: "openai", media_type: "application/pdf" }
    },
    { activityType: "django_spec_agents_stripped_file", content: { media_type: "image/png" } }
  ];

  // demo/managed.mjs
  var NAMES = {
    on: "Northwind",
    long: "Northwind Traders International Customer Success and Renewals Operations, Europe, Middle East and Africa"
  };
  var askedFor = (req) => req.headers["x-demo-managed"];
  function managedBy(req) {
    return {
      by: NAMES[askedFor(req)] ?? NAMES.on,
      reason: "Customer Success keeps it up to date with each release. Write to them to have it changed.",
      link: { url: "https://example.com/templates", label: "About Northwind's templates" },
      custom: { templateId: "renewals-3" }
    };
  }
  var SKILLS = [
    {
      id: "renewal-brief",
      name: "renewal-brief",
      description: "Prepare a renewal call: what the customer uses, what is at risk and what to offer.",
      body: [
        "# Renewal brief",
        "",
        "1. Read the account and its last three invoices.",
        "2. List the open risks, the oldest first.",
        "3. Suggest one offer, and say why.",
        "",
        "Keep it to one page. Never promise a discount."
      ].join("\n"),
      modelInvocable: true,
      managed: true
    },
    {
      id: "contract-terms",
      name: "contract-terms",
      description: "Answer what a contract says. Its text may be read and not copied.",
      body: "Quote the clause, then explain it in one sentence.",
      modelInvocable: false,
      managed: true,
      copyable: false
    },
    {
      id: "standup-summary",
      name: "standup-summary",
      description: "A colleague's skill, which nobody is said to manage.",
      body: "Three bullets: done, next, blocked.",
      modelInvocable: true
    }
  ];
  function readOnlySkills(req) {
    return askedFor(req) in NAMES ? SKILLS.map(({ managed, ...skill }) => ({
      ...skill,
      userInvocable: true,
      enabled: true,
      scope: "shared",
      scopes: [],
      editable: false,
      ...managed ? { managed: managedBy(req) } : {}
    })) : [];
  }
  var refusesInclude = (req) => askedFor(req) === "older";

  // demo/round-limit.mjs
  var LIMIT_AGENT = "/limit/agent/";
  var THREADS4 = /^\/limit\/threads\/(?:([^/]+)\/)?$/;
  var threads4 = /* @__PURE__ */ new Map();
  var text = ({ content }) => typeof content === "string" ? content : "";
  var KEEP = {
    TEXT_MESSAGE_START: ({ messages }, { messageId }) => {
      messages.push({ id: messageId, role: "assistant", content: "" });
    },
    TEXT_MESSAGE_CONTENT: ({ messages }, { messageId, delta }) => {
      messages.find(({ id: id2 }) => id2 === messageId).content += delta;
    },
    TOOL_CALL_START: ({ messages }, { toolCallId, toolCallName, parentMessageId }) => {
      const call = { id: toolCallId, type: "function", function: { name: toolCallName, arguments: "" } };
      const parent = messages.find(({ id: id2 }) => id2 === parentMessageId);
      if (parent === void 0) {
        messages.push({ id: parentMessageId ?? toolCallId, role: "assistant", toolCalls: [call] });
      } else {
        parent.toolCalls = [...parent.toolCalls ?? [], call];
      }
    },
    TOOL_CALL_ARGS: (thread2, { toolCallId, delta }) => {
      calls(thread2).find(({ id: id2 }) => id2 === toolCallId).function.arguments += delta;
    },
    TOOL_CALL_RESULT: ({ messages }, { messageId, toolCallId, content }) => {
      messages.push({ id: messageId, role: "tool", toolCallId, content });
    },
    RUN_FINISHED: (thread2) => {
      thread2.finished = true;
    }
  };
  function calls({ messages }) {
    return messages.flatMap(({ toolCalls }) => toolCalls ?? []);
  }
  function storingRun(res, { threadId, runId, messages }) {
    const write3 = res.write.bind(res);
    let thread2 = null;
    res.write = (chunk) => {
      if (!chunk.startsWith("data: ")) {
        return write3(chunk);
      }
      const event = JSON.parse(chunk.slice("data: ".length));
      if (event.type === "RUN_STARTED") {
        const title = threads4.get(threadId)?.title ?? text(messages.find(({ role }) => role === "user") ?? {});
        thread2 = { title, messages: [...messages], runId, finished: false, stopped: null };
        threads4.set(threadId, thread2);
      }
      if (thread2 !== null) {
        thread2.updatedAt = Date.now();
        KEEP[event.type]?.(thread2, event);
      }
      return write3(chunk);
    };
    return res;
  }
  function stop(threadId, thread2, { stopped, results = [] }) {
    const answer5 = (status, body3) => [status, { ...body3, thread_id: threadId }];
    if (stopped.run_id !== thread2.runId || !thread2.finished) {
      return answer5(409, { error: "the thread does not end on that run" });
    }
    const answered2 = new Set(thread2.messages.map(({ toolCallId }) => toolCallId));
    const open2 = new Set(calls(thread2).flatMap(({ id: id2 }) => answered2.has(id2) ? [] : [id2]));
    if (thread2.stopped === null) {
      const unknown = results.map(({ toolCallId }) => toolCallId).filter((id2) => !open2.has(id2));
      if (unknown.length > 0) {
        return answer5(400, { error: "that run left no such call open", calls: unknown });
      }
      thread2.messages.push(...results.map(({ metadata: _, ...result2 }) => result2));
      thread2.stopped = stopped;
    }
    return answer5(200, { stopped: thread2.stopped });
  }
  function change(threadId, thread2, body3) {
    if (body3.stopped !== void 0) {
      return stop(threadId, thread2, body3);
    }
    if (!body3.title?.trim()) {
      return [400, { error: "a non-empty 'title' is required" }];
    }
    thread2.title = body3.title;
    return [200, { thread_id: threadId, title: thread2.title }];
  }
  function roundLimitRoute(req, res, path) {
    const route = THREADS4.exec(path);
    if (route === null) {
      return false;
    }
    const json4 = (status, body3) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(body3));
    };
    if (route[1] === void 0) {
      const rows3 = [...threads4].sort(([, a], [, b]) => b.updatedAt - a.updatedAt);
      json4(200, {
        threads: rows3.map(([id2, { title, updatedAt, messages }]) => ({
          thread_id: id2,
          title,
          updated_at: new Date(updatedAt).toISOString(),
          preview: text(messages.findLast((each) => each.role !== "tool" && text(each) !== "") ?? {})
        }))
      });
      return true;
    }
    const threadId = decodeURIComponent(route[1]);
    const thread2 = threads4.get(threadId);
    if (req.method === "DELETE") {
      threads4.delete(threadId);
      res.writeHead(204);
      res.end();
    } else if (thread2 === void 0) {
      json4(404, { error: "not found" });
    } else if (req.method === "PATCH") {
      let body3 = "";
      req.on("data", (chunk) => {
        body3 += chunk;
      });
      req.on("end", () => json4(...change(threadId, thread2, JSON.parse(body3))));
    } else {
      const { messages, stopped } = thread2;
      json4(200, {
        thread_id: threadId,
        messages,
        guides_offered: [],
        ...stopped === null ? {} : { stopped }
      });
    }
    return true;
  }

  // demo/run-checkpoints.mjs
  var MOUNT = "/checkpoints/";
  var CONTINUE = /^\/checkpoints\/agent\/(?:resume|fork)\/([^/]+)\/$/;
  var THREAD = /^\/checkpoints\/threads\/([^/]+)\/$/;
  var ELSEWHERE = /^\/checkpoints\/threads\/([^/]+)\/elsewhere\/$/;
  var CHUNK_MS2 = 110;
  var FAIL_MS = 700;
  var LATE_MS = 6e3;
  var SLOW_LIST_MS = 3e3;
  var OWNERS = { passport: "bob", venue: "ann", invites: "ann" };
  var threads5 = /* @__PURE__ */ new Map();
  var runs = [];
  function store(threadId, messages, asked, startedAt = Date.now(), parent = null) {
    const title = threads5.get(threadId)?.title ?? messages[0]?.content ?? "New conversation";
    threads5.set(threadId, { title, messages, updatedAt: startedAt });
    runs.unshift({
      run_id: randomUUID(),
      thread_id: threadId,
      parent_run_id: parent,
      started_at: new Date(startedAt).toISOString(),
      continuable: true,
      preview: asked,
      messages
    });
  }
  for (const [turn, [asked, answer5]] of [
    ["Plan a launch for the spring", "Three weeks: announce, demo, open sign-ups."],
    ["Who should present the demo?", "The team that built it, in ten minutes."],
    ["Write the announcement", "Spring launch: see it live, then try it yourself."]
  ].entries()) {
    const before = threads5.get("launch")?.messages ?? [];
    const said = [
      { id: randomUUID(), role: "user", content: asked },
      { id: randomUUID(), role: "assistant", content: answer5 }
    ];
    store("launch", [...before, ...said], asked, Date.now() - (3 - turn) * 20 * 6e4);
  }
  for (const [threadId, asked, answer5] of [
    ["passport", "Renew my passport", "Book a slot at the town hall first."],
    ["venue", "Find a venue for the launch", "The old cinema is free on the 14th."],
    ["invites", "Draft the invitations", "Join us on the 14th at the old cinema."]
  ]) {
    const said = [
      { id: randomUUID(), role: "user", content: asked },
      { id: randomUUID(), role: "assistant", content: answer5 }
    ];
    store(threadId, said, asked);
  }
  function list(req, res, send2) {
    const how = req.headers["x-demo-list"];
    if (how === void 0) {
      send2();
    } else if (how === "slow") {
      setTimeout(send2, SLOW_LIST_MS);
    } else {
      failLoad(res, how);
    }
  }
  function change2(req, res, threadId) {
    const refused2 = req.headers["x-demo-change"];
    if (refused2 !== void 0) {
      json2(res, Number(refused2), refused2 === "409" ? { error: "a run of it still works" } : {});
      return;
    }
    if (req.method === "DELETE") {
      threads5.delete(threadId);
      res.writeHead(204);
      res.end();
      return;
    }
    let body3 = "";
    req.on("data", (chunk) => {
      body3 += chunk;
    });
    req.on("end", () => {
      threads5.get(threadId).title = JSON.parse(body3).title;
      json2(res, 200, {});
    });
  }
  function json2(res, status, body3) {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(body3));
  }
  function failLoad(res, how) {
    setTimeout(() => {
      if (how === "page") {
        res.writeHead(200, { "Content-Type": "text/html" });
        res.end("<!doctype html><title>Sign in</title>");
      } else {
        json2(res, Number(how), { error: how === "401" ? "signed out" : "unavailable" });
      }
    }, FAIL_MS);
  }
  async function answer3(res, body3, source) {
    const { threadId, runId } = body3;
    const posted = body3.messages ?? [];
    const history = [...source?.messages ?? [], ...posted];
    const asked = posted.filter((message) => message.role === "user").at(-1)?.content ?? "";
    const turns = history.filter((message) => message.role === "user").length;
    const chunks = ["I was sent ", `${turns} of your turns, `, `the last one "${asked}".`];
    const messageId = randomUUID();
    const said = { id: messageId, role: "assistant", content: chunks.join("") };
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive"
    });
    const write3 = (event) => res.write(`data: ${JSON.stringify(event)}

`);
    write3({ type: "RUN_STARTED", threadId, runId });
    write3({ type: "TEXT_MESSAGE_START", messageId, role: "assistant" });
    for (const delta of chunks) {
      write3({ type: "TEXT_MESSAGE_CONTENT", messageId, delta });
      await new Promise((resolve) => setTimeout(resolve, CHUNK_MS2));
    }
    write3({ type: "TEXT_MESSAGE_END", messageId });
    store(threadId, [...history, said], asked, Date.now(), source?.run_id ?? null);
    write3({ type: "RUN_FINISHED", threadId, runId, outcome: { type: "success" } });
    res.end();
  }
  function run4(req, res, source) {
    let body3 = "";
    req.on("data", (chunk) => {
      body3 += chunk;
    });
    req.on("end", () => {
      const input = JSON.parse(body3);
      if (source !== void 0 && source.thread_id !== input.threadId && threads5.has(input.threadId)) {
        json2(res, 409, { error: "this thread is another conversation", run_id: source.run_id });
        return;
      }
      answer3(res, input, source);
    });
  }
  function capabilities(res, how) {
    const served = () => json2(res, 200, { contractVersion: 1, surfaces: ["threads", "runs"] });
    if (how === void 0) {
      served();
    } else if (how === "late") {
      setTimeout(served, LATE_MS);
    } else if (how !== "never") {
      failLoad(res, how);
    }
  }
  function runCheckpointsRoute(req, res, path) {
    if (!path.startsWith(MOUNT)) {
      return false;
    }
    const continued = CONTINUE.exec(path);
    const threadId = THREAD.exec(path)?.[1];
    const row2 = threadId === void 0 ? void 0 : threads5.get(decodeURIComponent(threadId));
    const person = req.headers["x-demo-person"];
    const theirs = (id2) => OWNERS[id2] === person || OWNERS[id2] === void 0 && person !== "bob";
    if (req.method === "POST" && path === `${MOUNT}agent/`) {
      run4(req, res, void 0);
    } else if (req.method === "POST" && continued !== null) {
      const source = runs.find((each) => each.run_id === continued[1]);
      if (source === void 0) {
        json2(res, 404, { error: "no resumable run", run_id: continued[1] });
      } else {
        run4(req, res, source);
      }
    } else if (path === `${MOUNT}capabilities/`) {
      capabilities(res, req.headers["x-demo-document"]);
    } else if (path === `${MOUNT}agent/runs/`) {
      const listed = runs.filter((each) => theirs(each.thread_id));
      list(req, res, () => json2(res, 200, { runs: listed.map(({ messages: _, ...each }) => each) }));
    } else if (path === `${MOUNT}threads/`) {
      const listed = [...threads5.entries()].filter(([id2]) => theirs(id2)).sort(([, a], [, b]) => b.updatedAt - a.updatedAt).map(([id2, each]) => ({
        thread_id: id2,
        title: each.title,
        updated_at: new Date(each.updatedAt).toISOString(),
        preview: each.messages.at(-1)?.content ?? ""
      }));
      list(req, res, () => json2(res, 200, { threads: listed }));
    } else if (req.method === "POST" && ELSEWHERE.test(path)) {
      const id2 = decodeURIComponent(ELSEWHERE.exec(path)[1]);
      const asked = "And who books the room?";
      const said = [
        { id: randomUUID(), role: "user", content: asked },
        { id: randomUUID(), role: "assistant", content: "Dana does, by Thursday." }
      ];
      store(id2, [...threads5.get(id2)?.messages ?? [], ...said], asked);
      json2(res, 200, {});
    } else if (req.method === "GET" && threadId !== void 0 && req.headers["x-demo-load"]) {
      failLoad(res, req.headers["x-demo-load"]);
    } else if (row2 === void 0) {
      json2(res, 404, { error: "no such thread" });
    } else if (req.method === "DELETE" || req.method === "PATCH") {
      change2(req, res, decodeURIComponent(threadId));
    } else {
      json2(res, 200, { messages: row2.messages });
    }
    return true;
  }

  // demo/subagent-stop.mjs
  var AGENT4 = "/stop/agent/";
  var THREADS5 = /^\/stop\/threads\/(?:([^/]+)\/(?:(delegations|tasks)\/([^/]+)\/(stop|cancel)\/)?)?$/;
  var STEP_EVERY = 3e3;
  var STEPS = 20;
  var live = /* @__PURE__ */ new Map();
  var sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  var emit = (res, event) => res.write(`data: ${JSON.stringify(event)}

`);
  function text2(res, messageId, delta) {
    emit(res, { type: "TEXT_MESSAGE_START", messageId, role: "assistant" });
    emit(res, { type: "TEXT_MESSAGE_CONTENT", messageId, delta });
    emit(res, { type: "TEXT_MESSAGE_END", messageId });
  }
  function step(child, phase, said, fields = {}) {
    emit(child.res, {
      type: "CUSTOM",
      name: "ag_ui.subagent",
      value: {
        delegationId: child.call,
        agent: child.agent,
        phase,
        status: `${child.agent}: ${said}`,
        tool: null,
        ...fields
      }
    });
  }
  function result(child, content) {
    emit(child.res, {
      type: "TOOL_CALL_RESULT",
      messageId: `${child.call}-result`,
      toolCallId: child.call,
      content
    });
  }
  function close(child, stopped) {
    if (!child.open) {
      return;
    }
    child.open = false;
    live.delete(child.call);
    live.delete(child.taskId);
    const subagentRunId = `subagent-${child.call}`;
    emit(
      child.res,
      stopped ? {
        type: "SUBAGENT_ERROR",
        subagentRunId,
        message: `${child.agent} was cancelled`,
        code: "cancelled"
      } : { type: "SUBAGENT_FINISHED", subagentRunId }
    );
    if (child.taskId === void 0) {
      result(
        child,
        stopped ? `A person stopped the sub-agent '${child.agent}' before it finished; there is no result.` : "Three passages mention settlement."
      );
    }
    child.done();
  }
  function delegate2(res, agent, { task = false, stoppable = true, refuse = false } = {}) {
    const call = `call-${agent}-${Date.now().toString(36)}`;
    const child = { res, agent, call, refuse, open: true, stopping: false };
    const over = new Promise((resolve) => {
      child.done = resolve;
    });
    const args = { agent_name: agent, task: "Find the settlement passages." };
    emit(res, { type: "TOOL_CALL_START", toolCallId: call, toolCallName: "delegate_task" });
    emit(res, { type: "TOOL_CALL_ARGS", toolCallId: call, delta: JSON.stringify(args) });
    emit(res, { type: "TOOL_CALL_END", toolCallId: call });
    emit(res, {
      type: "SUBAGENT_STARTED",
      subagentRunId: `subagent-${call}`,
      name: agent,
      parentToolCallId: call
    });
    live.set(call, child);
    if (stoppable) {
      step(child, "stoppable", "working");
    }
    if (task) {
      child.taskId = `task-${call}`;
      live.set(child.taskId, child);
      step(child, "backgrounded", "moved to the background", {
        task: { taskId: child.taskId, reason: "requested" }
      });
      result(child, `Task ${child.taskId} is running in the background.`);
    }
    res.on("close", () => {
      child.open = false;
      live.delete(call);
      live.delete(child.taskId);
    });
    void (async () => {
      for (let n = 1; n <= STEPS && child.open; n += 1) {
        await sleep(STEP_EVERY);
        if (child.open && !child.stopping) {
          const tool = { toolCallId: `${call}-${Math.ceil(n / 2)}`, name: "read_handbook" };
          const calling = n % 2 === 1;
          step(
            child,
            calling ? "tool_call" : "tool_result",
            calling ? "calling read_handbook" : "read_handbook returned",
            { tool: { ...tool, ok: calling ? null : true } }
          );
        }
      }
      if (!child.stopping) {
        close(child, false);
      }
    })();
    return over;
  }
  function body2(req, then) {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
    });
    req.on("end", () => then(JSON.parse(raw || "{}")));
  }
  function run5(req, res) {
    body2(req, async ({ threadId, runId, messages }) => {
      const prompt = String(messages?.at(-1)?.content ?? "");
      res.writeHead(200, { "content-type": "text/event-stream" });
      emit(res, { type: "RUN_STARTED", threadId, runId });
      if (/background/i.test(prompt)) {
        await delegate2(res, "researcher", { task: true });
      } else if (/older server/i.test(prompt)) {
        await delegate2(res, "researcher", { stoppable: false });
      } else if (/refuse/i.test(prompt)) {
        await delegate2(res, "researcher", { refuse: true });
      } else {
        await Promise.all([delegate2(res, "researcher"), delegate2(res, "auditor")]);
      }
      text2(res, `${runId}-done`, "That is every sub-agent accounted for.");
      emit(res, { type: "RUN_FINISHED", threadId, runId });
      res.end();
    });
  }
  function control(req, res, id2, action) {
    body2(req, async ({ force }) => {
      const child = live.get(id2);
      const answer5 = (status, value) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify({ [action === "stop" ? "delegation_id" : "task_id"]: id2, ...value }));
      if (child === void 0) {
        answer5(404, {
          error: "the run has no running delegation by that id",
          reason: action === "stop" ? "no_delegation" : "no_task"
        });
        return;
      }
      if (child.refuse) {
        answer5(404, { error: "the thread's run is not live here", reason: "not_live_here" });
        return;
      }
      if (child.stopping) {
        answer5(409, { error: "the delegation is already stopping", reason: "stopping" });
        return;
      }
      const atOnce = action === "stop" || force === true;
      child.stopping = atOnce;
      answer5(202, action === "stop" ? { stop_requested: true } : { cancel_requested: true, forced: atOnce });
      await sleep(400);
      if (action === "cancel") {
        step(child, "cancel_requested", "cancellation requested by you", {
          task: { taskId: child.taskId, forced: atOnce, source: "user" }
        });
      }
      if (atOnce) {
        step(child, "stop_requested", "stop requested by you", { source: "user" });
      }
      await sleep(atOnce ? 1500 : 6e3);
      close(child, true);
    });
  }
  function subagentStopRoute(req, res, path) {
    if (req.method === "POST" && path === AGENT4) {
      process.stdout.write(`subagent-stop ${req.method} ${req.url}
`);
      run5(req, res);
      return true;
    }
    const match = THREADS5.exec(path);
    if (match === null) {
      return false;
    }
    process.stdout.write(`subagent-stop ${req.method} ${req.url}
`);
    const [, threadId, , id2, action] = match;
    if (action !== void 0 && req.method === "POST") {
      control(req, res, decodeURIComponent(id2), action);
    } else if (threadId === void 0) {
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ threads: [] }));
    } else if (req.method === "GET") {
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ messages: [] }));
    } else {
      res.writeHead(204).end();
    }
    return true;
  }

  // demo/task-controls.mjs
  var AGENT5 = "/tasks/agent/";
  var THREADS6 = /^\/tasks\/threads\/(?:([^/]+)\/(?:tasks\/([^/]+)\/(steer|answer|cancel)\/)?)?$/;
  var OPEN_FOR = 12e4;
  var live2 = /* @__PURE__ */ new Map();
  var sleep2 = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  var emit2 = (res, event) => res.write(`data: ${JSON.stringify(event)}

`);
  function text3(res, messageId, delta) {
    emit2(res, { type: "TEXT_MESSAGE_START", messageId, role: "assistant" });
    emit2(res, { type: "TEXT_MESSAGE_CONTENT", messageId, delta });
    emit2(res, { type: "TEXT_MESSAGE_END", messageId });
  }
  function step2(task, phase, said, fields) {
    emit2(task.res, {
      type: "CUSTOM",
      name: "ag_ui.subagent",
      value: {
        delegationId: task.call,
        agent: "researcher",
        phase,
        status: `researcher: ${said}`,
        tool: null,
        task: { taskId: task.taskId, ...fields }
      }
    });
  }
  function close2(task, event) {
    if (!live2.has(task.taskId)) {
      return;
    }
    live2.delete(task.taskId);
    emit2(task.res, { subagentRunId: `subagent-${task.call}`, ...event });
    text3(task.res, `${task.call}-done`, "The researcher's task is over.");
    emit2(task.res, { type: "RUN_FINISHED", threadId: task.threadId, runId: task.runId });
    task.res.end();
  }
  function run6(req, res) {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
    });
    req.on("end", async () => {
      const { threadId, runId } = JSON.parse(raw);
      const stamp = Date.now().toString(36);
      const task = { threadId, runId, res, call: `call-${stamp}`, taskId: `task-${stamp}` };
      res.writeHead(200, { "content-type": "text/event-stream" });
      emit2(res, { type: "RUN_STARTED", threadId, runId });
      const args = { agent_name: "researcher", task: "Find the settlement passages.", background: true };
      emit2(res, { type: "TOOL_CALL_START", toolCallId: task.call, toolCallName: "delegate_task" });
      emit2(res, { type: "TOOL_CALL_ARGS", toolCallId: task.call, delta: JSON.stringify(args) });
      emit2(res, { type: "TOOL_CALL_END", toolCallId: task.call });
      emit2(res, {
        type: "SUBAGENT_STARTED",
        subagentRunId: `subagent-${task.call}`,
        name: "researcher",
        parentToolCallId: task.call
      });
      step2(task, "backgrounded", "moved to the background", { reason: "requested" });
      emit2(res, {
        type: "TOOL_CALL_RESULT",
        messageId: `${task.call}-result`,
        toolCallId: task.call,
        content: `Task ${task.taskId} is running in the background.`
      });
      live2.set(task.taskId, task);
      res.on("close", () => live2.delete(task.taskId));
      await sleep2(1200);
      if (live2.has(task.taskId)) {
        step2(task, "question", "asked a question", {
          questionId: "q-1",
          question: "Which year should I search: 2023 or 2024?"
        });
      }
      await sleep2(OPEN_FOR);
      close2(task, { type: "SUBAGENT_FINISHED" });
    });
  }
  function control2(req, res, taskId, action) {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
    });
    req.on("end", async () => {
      const body3 = JSON.parse(raw || "{}");
      const task = live2.get(taskId);
      const refuse = (status, reason, error) => res.writeHead(status, { "content-type": "application/json" }).end(
        JSON.stringify({ error, reason, task_id: taskId })
      );
      if (task === void 0 || String(body3.message ?? body3.answer ?? "").includes("refuse")) {
        refuse(409, "not_running", "the task is not running");
        return;
      }
      if (action === "answer" && body3.question_id !== "q-1") {
        refuse(409, "not_waiting", "the task is not waiting on that question");
        return;
      }
      res.writeHead(202, { "content-type": "application/json" }).end(JSON.stringify({ task_id: taskId }));
      await sleep2(400);
      if (action === "steer") {
        step2(task, "steered", "steered by you", { message: body3.message, source: "user" });
      } else if (action === "answer") {
        step2(task, "answered", "answered by you", {
          questionId: body3.question_id,
          answer: body3.answer,
          source: "user"
        });
      } else {
        step2(task, "cancel_requested", "cancellation requested by you", {
          forced: body3.force === true,
          source: "user"
        });
        await sleep2(body3.force === true ? 300 : 2500);
        close2(task, { type: "SUBAGENT_ERROR", message: "researcher was cancelled", code: "cancelled" });
      }
    });
  }
  function taskControlsRoute(req, res, path) {
    if (req.method === "POST" && path === AGENT5) {
      process.stdout.write(`task-controls ${req.method} ${req.url}
`);
      run6(req, res);
      return true;
    }
    const match = THREADS6.exec(path);
    if (match === null) {
      return false;
    }
    process.stdout.write(`task-controls ${req.method} ${req.url}
`);
    const [, threadId, taskId, action] = match;
    if (action !== void 0 && req.method === "POST") {
      control2(req, res, decodeURIComponent(taskId), action);
    } else if (threadId === void 0) {
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ threads: [] }));
    } else if (req.method === "GET") {
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ messages: [] }));
    } else {
      res.writeHead(204).end();
    }
    return true;
  }

  // demo/months-chart.mjs
  var MONTHS = [
    { month: "Jul", total: 820, paid: 760 },
    { month: "Aug", total: 640, paid: 610 },
    { month: "Sep", total: 1180, paid: 900 },
    { month: "Oct", total: 990, paid: 940 },
    { month: "Nov", total: 1420, paid: 1010 }
  ];
  function monthsAt(reads2) {
    const total = 700 + reads2 * 260 % 900;
    return [...MONTHS, { month: "Dec", total, paid: Math.round(total * 0.6) }];
  }
  var MONTHS_CHART = {
    id: "months",
    component: "Chart",
    kind: "line",
    title: "Invoiced per month, EUR",
    rows: { "@path": "/months" },
    category: "month",
    series: [
      { label: "Invoiced", field: "total" },
      { label: "Paid", field: "paid" }
    ]
  };
  function chartSurface(surfaceId, catalogId) {
    const components = [
      { id: "root", component: "Card", child: "body" },
      { id: "body", component: "Column", children: ["title", "months", "note"] },
      { id: "title", component: "Text", text: "How the year is going", variant: "body" },
      MONTHS_CHART,
      { id: "note", component: "Text", text: "Save it as a widget to have it read again.", variant: "caption" }
    ];
    return [
      { version: "1.0", createSurface: { surfaceId, catalogId } },
      { version: "1.0", updateComponents: { surfaceId, components } },
      { version: "1.0", updateDataModel: { surfaceId, path: "/", value: { months: monthsAt(0) } } }
    ];
  }
  var WIDGET_COMPONENTS = [
    { id: "root", component: "Column", children: ["months", "split", "budget", "read"] },
    MONTHS_CHART,
    { id: "split", component: "Row", children: ["open", "share"] },
    {
      id: "open",
      component: "Chart",
      title: "Still open, by customer",
      rows: { "@path": "/customers" },
      category: "name",
      series: [{ label: "Open", field: "open" }]
    },
    {
      id: "share",
      component: "Chart",
      kind: "pie",
      title: "Share of what is open",
      rows: { "@path": "/customers" },
      category: "name",
      series: [{ label: "Open", field: "open" }]
    },
    {
      id: "budget",
      component: "Chart",
      title: "Budget per month",
      rows: { "@path": "/budget" },
      category: "month",
      series: [{ label: "Budget", field: "amount" }]
    },
    { id: "read", component: "Text", variant: "caption", text: { "@path": "/read" } }
  ];
  function widgetOutcomes(reads2) {
    const customers = ["Almada", "Brook", "Corvo"].map((name, index) => ({
      name,
      open: 90 + (reads2 + 1) * (index + 2) * 85 % 400
    }));
    return [
      { path: "/months", status: "ok", value: monthsAt(reads2) },
      { path: "/customers", status: "ok", value: customers },
      { path: "/budget", status: "refused" },
      { path: "/read", status: "ok", value: `Read ${reads2 === 1 ? "once" : `${reads2} times`} by the server` }
    ];
  }

  // demo/app/host-catalog.js
  var HOST_CATALOG = {
    catalogId: "https://demo.example/a2ui/v1/catalog.json",
    components: {
      Gauge: {
        description: "A bar filled to a value out of a maximum, such as disk space or a quota.",
        properties: {
          label: { $ref: "DynamicString", description: "What is measured." },
          value: { $ref: "DynamicNumber", description: "The value now." },
          max: { type: "number", default: 100, description: "The full value." },
          action: { $ref: "Action", description: "Run when the gauge is clicked." }
        },
        required: ["label", "value"]
      },
      Table: {
        description: "A table of a list of records, for figures worth reading one by one.",
        properties: {
          title: { $ref: "DynamicString", description: "What the table shows." },
          rows: { $ref: "DataBinding", description: "The records: a list of objects in the data." },
          columns: {
            type: "array",
            items: {
              type: "object",
              properties: { key: { type: "string" }, label: { type: "string" } },
              required: ["key", "label"]
            },
            description: "The field each column shows, and its heading."
          }
        },
        required: ["rows", "columns"]
      }
    },
    renderers: { Gauge: renderGauge, Table: renderTable }
  };
  function renderGauge(component, scope) {
    const max = typeof component.max === "number" && component.max > 0 ? component.max : 100;
    const button2 = document.createElement("button");
    button2.type = "button";
    button2.setAttribute("data-a2ui-control", "");
    scope.gate(component.action, (allowed) => {
      button2.disabled = !scope.live || !allowed;
    });
    button2.style.cssText = "display: grid; gap: 6px; width: 100%; box-sizing: border-box; padding: 10px 12px; text-align: start;font: inherit; color: inherit; background: none; border: 1px solid var(--ag-ui-border, #8884); border-radius: 8px;";
    const row2 = document.createElement("span");
    row2.style.cssText = "display: flex; justify-content: space-between; gap: 12px;";
    const label = document.createElement("span");
    const figure = document.createElement("span");
    row2.append(label, figure);
    const track = document.createElement("span");
    track.style.cssText = "display: block; height: 8px; border-radius: 4px; background: #8883; overflow: hidden;";
    const fill = document.createElement("span");
    fill.style.cssText = "display: block; height: 100%; background: var(--ag-ui-accent, #4f46e5);";
    track.append(fill);
    button2.append(row2, track);
    scope.watch(component.label, (value) => {
      label.textContent = String(value ?? "");
    });
    scope.watch(component.value, (value) => {
      const now = Number(value) || 0;
      figure.textContent = `${now} / ${max}`;
      fill.style.width = `${Math.min(100, Math.max(0, now / max * 100))}%`;
    });
    button2.addEventListener("click", () => scope.act(component.action, component));
    return button2;
  }
  function renderTable({ title, rows: rows3, columns }, scope) {
    const shown2 = Array.isArray(columns) ? columns : [];
    const box = document.createElement("div");
    box.style.cssText = "max-width: 100%; overflow-x: auto;";
    const table = document.createElement("table");
    table.style.cssText = "border-collapse: collapse; font-size: 0.9em;";
    box.append(table);
    const line = (tag, texts) => {
      const row2 = document.createElement("tr");
      for (const text5 of texts) {
        const cell = document.createElement(tag);
        cell.textContent = String(text5 ?? "");
        cell.style.cssText = "padding: 4px 8px; border: 1px solid #8884; text-align: start; white-space: pre-line;";
        row2.append(cell);
      }
      return row2;
    };
    const records = (value) => Array.isArray(value) ? value.filter((row2) => row2 !== null) : [];
    scope.watch({ title, rows: rows3 }, (value) => {
      const caption = document.createElement("caption");
      caption.textContent = String(value.title ?? "");
      caption.style.cssText = "padding-bottom: 4px; text-align: start; font-weight: 600;";
      table.replaceChildren(
        caption,
        line("th", shown2.map(({ label }) => label)),
        ...records(value.rows).map((row2) => line("td", shown2.map(({ key }) => row2[key])))
      );
    });
    scope.offer(() => ({
      title: String(scope.resolve(title) ?? ""),
      columns: shown2,
      rows: records(scope.resolve(rows3))
    }));
    return box;
  }

  // demo/widgets.mjs
  var ROUTE = /^\/widgets\/([^/]+)\/(?:(refresh|actions|pin)\/)?$/;
  var FLOOR_SECONDS = 5;
  var CUSTOMERS = ["Almada Books", "Brook & Sons", "Corvo Travel", "Delgado Foods"];
  var text4 = (id2, value, variant = "body") => ({ id: id2, component: "Text", text: value, variant });
  var format = (value) => ({ "@call": "formatString", args: { value } });
  var button = (id2, label, name, context) => [
    { id: id2, component: "Button", child: `${id2}-label`, action: { event: { name, context } } },
    { id: `${id2}-label`, component: "Text", text: label }
  ];
  var COMPONENTS = [
    {
      id: "root",
      component: "Column",
      children: ["read", "rows", "collected", "budget", "delivery", "note", "message", "buttons", "transfers"]
    },
    text4("read", format("Read by the server at ${/invoices/readAt}"), "caption"),
    { id: "rows", component: "List", children: { componentId: "row", path: "/invoices/open" } },
    { id: "row", component: "Row", align: "center", justify: "spaceBetween", children: ["line", "pay"] },
    { id: "line", component: "Column", children: ["who", "total"] },
    text4("who", format("**${number}** ${customer}")),
    text4("total", format("${total} ${/currency}"), "caption"),
    ...button("pay", "Mark paid", "mark_paid", { invoice: { "@path": "number" } }),
    {
      id: "collected",
      component: "Gauge",
      label: "Collected this month",
      value: { "@path": "/collected" },
      max: 500
    },
    text4("budget", format("Budget left: ${/budget}")),
    text4("delivery", format("Next delivery: ${/delivery}")),
    text4("note", format("Note on this page: ${/note}")),
    { id: "message", component: "TextField", label: "Reminder text", value: { "@path": "/message" } },
    { id: "buttons", component: "Row", children: ["remind", "archive"] },
    ...button("remind", "Send reminders", "send_reminders", { message: { "@path": "/message" } }),
    ...button("archive", "Archive", "archive", {}),
    { id: "transfers", component: "Row", children: ["match"] },
    ...button("match", "Match a transfer", "match_transfer", {})
  ];
  var PATHS = [
    { path: "/invoices", binding: "bound" },
    { path: "/collected", binding: "bound" },
    { path: "/budget", binding: "bound" },
    { path: "/delivery", binding: "bound" },
    { path: "/note", binding: "bound" },
    { path: "/currency", binding: "frozen" },
    { path: "/message", binding: "frozen" }
  ];
  var NAMES2 = ["mark_paid", "send_reminders", "match_transfer", "archive"];
  var LEDGER = `${process.env.DEMO_BASE ?? ""}/ledger/`;
  var REMINDER_COMPONENTS = [
    { id: "root", component: "Column", children: ["waiting", "owing", "buttons", "ledger"] },
    { id: "buttons", component: "Row", children: ["remind", "open"] },
    text4("waiting", format("Invoices waiting to be paid: ${/waiting}")),
    {
      id: "owing",
      component: "Table",
      title: "Who owes what",
      rows: { "@path": "/owing" },
      columns: [
        { key: "customer", label: "Customer" },
        { key: "balance", label: "Balance" },
        { key: "credit", label: "Credit, as text" },
        { key: "note", label: "Note" }
      ]
    },
    ...button("remind", "Send reminders", "send_reminders", { message: "Your invoice is due." }),
    { id: "open", component: "Button", child: "open-label", action: { functionCall: { "@call": "openUrl", args: { url: LEDGER } } } },
    { id: "open-label", component: "Text", text: "Open the ledger" },
    text4("ledger", `Each is in [the ledger](${LEDGER}).`, "caption")
  ];
  var OWING = [
    { id: "c-101", customer: "Almada, Livros e Pap\xE9is", balance: 120.5, credit: "-12.50", note: "S\xE3o Jo\xE3o closes early" },
    { id: "c-102", customer: 'The "Brook" & Sons', balance: -75, credit: "-1,234.50", note: "Call first\nthen write" },
    { id: "c-103", customer: "Corvo Travel", balance: 0, note: "=1+1" }
  ];
  var FROZEN = { currency: "EUR", message: "Your invoice is due." };
  var SAVED = {
    invoices: {
      readAt: "16:30:00 UTC",
      open: [
        { number: 1012, customer: "Almada Books", total: 310 },
        { number: 1019, customer: "Corvo Travel", total: 95 }
      ]
    },
    collected: 455,
    budget: 1200,
    delivery: "in 2 days",
    note: "Closed for the month",
    ...FROZEN
  };
  var open = [
    { number: 1041, customer: CUSTOMERS[0], total: 120 },
    { number: 1042, customer: CUSTOMERS[1], total: 640 },
    { number: 1043, customer: CUSTOMERS[2], total: 75 }
  ];
  var PINNED_AT_START = ["invoices", "reminders", "november"];
  var pinned = new Set(PINNED_AT_START);
  var deleted = /* @__PURE__ */ new Set();
  var moved = /* @__PURE__ */ new Map();
  var MOVABLE = /* @__PURE__ */ new Set(["reminders", "months", "october", "images"]);
  var BUTTON_REFUSED = `The button "send_reminders" would stop working once shared: a shared widget fixes ['to'] to a value the tool's schema does not list. Saving the widget again as shared, from the chat, may bind the button another way.`;
  var CREATED = {
    renewals: "2026-12-20T09:00:00+00:00",
    invoices: "2026-12-07T09:00:00+00:00",
    reminders: "2026-12-03T11:00:00+00:00",
    november: "2026-11-30T16:30:00+00:00",
    images: "2026-11-12T10:15:00+00:00",
    months: "2026-11-05T08:30:00+00:00",
    october: "2026-10-31T17:00:00+00:00"
  };
  var SNAPSHOTS = {
    november: { title: "Invoices at the end of November", scope: "shared", savedBy: "Ana Sousa" },
    october: { title: "Invoices at the end of October", scope: "personal", savedBy: "You" }
  };
  var surfaces = /* @__PURE__ */ new Map();
  var saves = /* @__PURE__ */ new Map();
  var MAX_SAVED = 5;
  var CHANNELS = ["stable", "beta"];
  var savedCount = 0;
  var monthReads = 0;
  var monthsVersion = 1;
  var editions = /* @__PURE__ */ new Map();
  var saveKeys = /* @__PURE__ */ new Map();
  var LOST_SAVE_MS = 8e3;
  var kept = {};
  var reads = 0;
  var refreshedAt = Number.NEGATIVE_INFINITY;
  var early = false;
  var waiting = null;
  function json3(res, status, body3, headers = {}) {
    res.writeHead(status, { "Content-Type": "application/json", ...headers });
    res.end(JSON.stringify(body3));
  }
  var renewalsAt = (read) => [
    { customer: "Almada Books", renews: "14 January", amount: 4200 + read * 50 },
    { customer: "Corvo Travel", renews: "2 February", amount: 1850 },
    { customer: "Delgado Foods", renews: "19 March", amount: 7300 }
  ];
  var renewalReads = 0;
  var FIXED = /* @__PURE__ */ new Set(["november", "renewals"]);
  function row(id2, req) {
    const { title, scope, mode, savedAt, savedBy } = widget(id2);
    const created = saves.get(id2)?.createdAt ?? CREATED[id2];
    const at3 = { createdAt: created, updatedAt: created };
    const scopes = movable(id2) ? [scope === "shared" ? "personal" : "shared"] : [];
    const deletable = !FIXED.has(id2);
    const who = id2 === "renewals" ? { managed: managedBy(req) } : {};
    const why = scope === "personal" && frozen(id2) ? { shareRefused: "frozen_path" } : {};
    return { id: id2, title, scope, mode, savedAt, savedBy, pinned: pinned.has(id2), ...at3, scopes, deletable, ...why, ...who };
  }
  function frozen(id2) {
    const { mode, paths } = widget(id2);
    return mode === "live" && paths.some(({ binding }) => binding === "frozen");
  }
  function movable(id2) {
    if (!saves.has(id2)) {
      return MOVABLE.has(id2);
    }
    return !frozen(id2);
  }
  function visible(id2) {
    const known = saves.has(id2) || Object.hasOwn(CREATED, id2);
    return known && !deleted.has(id2) && !(id2 === "images" && moved.get(id2) === "personal");
  }
  function move(res, id2, scope) {
    if (scope !== "personal" && scope !== "shared") {
      json3(res, 400, { error: "scope must be personal or shared", field: "scope" });
    } else if (!movable(id2)) {
      json3(res, 403, { error: "This caller may not change the widget's scope." });
    } else if (id2 === "reminders" && scope === "shared") {
      json3(res, 400, { error: BUTTON_REFUSED, field: "scope", reason: "unavailable_button" });
    } else {
      const kept2 = saves.get(id2);
      if (kept2 === void 0) {
        moved.set(id2, scope);
      } else {
        kept2.scope = scope;
      }
      const { title, mode, savedAt, savedBy, paths, actions } = widget(id2);
      json3(res, 200, { id: id2, title, scope, mode, savedAt, savedBy, paths, actions });
    }
  }
  function savedWidget(id2) {
    const { title, scope, mode, createdAt, operations, source, reads: reads2 } = saves.get(id2);
    const snapshot = mode === "snapshot";
    const [{ createSurface }] = operations;
    const { path, value } = readOf(source, reads2);
    const update = { version: "1.0", updateDataModel: { surfaceId: createSurface.surfaceId, path, value } };
    return {
      id: id2,
      title,
      scope,
      mode,
      ...snapshot ? { savedAt: createdAt, savedBy: "You" } : {},
      pinned: pinned.has(id2),
      catalogId: createSurface.catalogId,
      operations: snapshot ? operations : [...operations, update],
      ...bindings(id2),
      minRefreshSeconds: FLOOR_SECONDS
    };
  }
  function readOf(source, reads2) {
    return source === "months" ? { path: "/months", value: monthsAt(reads2) } : { path: "/release/channel", value: [CHANNELS[reads2 % 2]] };
  }
  function bindings(id2) {
    const { mode, source } = saves.get(id2);
    if (source === "months") {
      const binding = mode === "live" ? "bound" : "frozen";
      return { paths: [{ path: mode === "live" ? "/months" : "", binding }], actions: [] };
    }
    const live3 = [
      { path: "/release/channel", binding: "bound" },
      { path: "/release/name", binding: "frozen" },
      { path: "/release/notify", binding: "frozen" }
    ];
    return {
      paths: mode === "live" ? live3 : [{ path: "", binding: "frozen" }],
      actions: [{ name: source === null ? "inspect_disk" : "submit_release", binding: "unbound" }]
    };
  }
  function imagesWidget(host) {
    const { catalogId } = HOST_CATALOG;
    const components = imageComponents(host, process.env.DEMO_BASE ?? "");
    return {
      id: "images",
      title: "Two images",
      scope: moved.get("images") ?? "shared",
      mode: "snapshot",
      savedAt: CREATED.images,
      savedBy: "Ana Sousa",
      pinned: pinned.has("images"),
      catalogId,
      operations: [{ version: "1.0", createSurface: { surfaceId: "widget-images", catalogId, components } }],
      paths: [],
      actions: [],
      minRefreshSeconds: FLOOR_SECONDS
    };
  }
  function monthsWidget() {
    const { catalogId } = HOST_CATALOG;
    const read = widgetOutcomes(monthReads).filter(({ status }) => status === "ok");
    const dataModel = Object.fromEntries(read.map(({ path, value }) => [path.slice(1), value]));
    const [root, ...rest] = WIDGET_COMPONENTS;
    const shorter = { ...root, children: root.children.filter((id2) => id2 !== "months") };
    const components = [monthsVersion % 2 === 0 ? shorter : root, ...rest];
    const createSurface = { surfaceId: "widget-months", catalogId, components, dataModel };
    return {
      id: "months",
      title: monthsVersion === 1 ? "The year in charts" : `The year in charts, edition ${monthsVersion}`,
      scope: moved.get("months") ?? "personal",
      mode: "live",
      pinned: pinned.has("months"),
      catalogId,
      operations: [{ version: "1.0", createSurface }],
      paths: widgetOutcomes(0).map(({ path }) => ({ path, binding: "bound" })),
      actions: [],
      minRefreshSeconds: 0,
      version: monthsVersion
    };
  }
  function waitingOutcomes() {
    return [
      { path: "/waiting", status: "ok", value: open.length },
      { path: "/owing", status: "ok", value: OWING }
    ];
  }
  function remindersWidget() {
    const { catalogId } = HOST_CATALOG;
    const dataModel = { waiting: open.length, owing: OWING };
    const createSurface = { surfaceId: "widget-reminders", catalogId, components: REMINDER_COMPONENTS, dataModel };
    return {
      id: "reminders",
      title: "Payment reminders",
      scope: moved.get("reminders") ?? "personal",
      mode: "live",
      pinned: pinned.has("reminders"),
      catalogId,
      operations: [{ version: "1.0", createSurface }],
      paths: ["/waiting", "/owing"].map((path) => ({ path, binding: "bound" })),
      actions: [{ name: "send_reminders", binding: "bound" }],
      minRefreshSeconds: 0
    };
  }
  function renewalsWidget() {
    const { catalogId } = HOST_CATALOG;
    const components = [
      { id: "root", component: "Column", children: ["lead", "table"] },
      text4("lead", "What is up for renewal in the next three months."),
      {
        id: "table",
        component: "Table",
        title: "Renewals",
        rows: { "@path": "/renewals" },
        columns: [
          { key: "customer", label: "Customer" },
          { key: "renews", label: "Renews" },
          { key: "amount", label: "Amount" }
        ]
      }
    ];
    const dataModel = { renewals: renewalsAt(renewalReads) };
    const createSurface = { surfaceId: "widget-renewals", catalogId, components, dataModel };
    return {
      id: "renewals",
      title: "Renewals this quarter",
      scope: "shared",
      mode: "live",
      pinned: pinned.has("renewals"),
      catalogId,
      operations: [{ version: "1.0", createSurface }],
      paths: [{ path: "/renewals", binding: "bound" }],
      actions: [],
      minRefreshSeconds: 0
    };
  }
  function widget(id2, host) {
    if (saves.has(id2)) {
      return savedWidget(id2);
    }
    if (id2 === "images") {
      return imagesWidget(host);
    }
    if (id2 === "months") {
      return monthsWidget();
    }
    if (id2 === "reminders") {
      return remindersWidget();
    }
    if (id2 === "renewals") {
      return renewalsWidget();
    }
    const snapshot = SNAPSHOTS[id2];
    const edition = editions.get(id2) ?? 1;
    const surfaceId = `widget-${id2}`;
    const { catalogId } = HOST_CATALOG;
    return {
      id: id2,
      title: `${snapshot?.title ?? "Open invoices"}${edition > 1 ? `, edition ${edition}` : ""}`,
      scope: moved.get(id2) ?? snapshot?.scope ?? "personal",
      mode: snapshot ? "snapshot" : "live",
      ...snapshot ? { savedAt: CREATED[id2], savedBy: snapshot.savedBy } : {},
      pinned: pinned.has(id2),
      catalogId,
      operations: [
        {
          version: "1.0",
          createSurface: {
            surfaceId,
            catalogId,
            components: COMPONENTS,
            dataModel: snapshot ? SAVED : { ...FROZEN, ...kept }
          }
        }
      ],
      paths: snapshot ? [{ path: "", binding: "frozen" }] : PATHS,
      actions: NAMES2.map((name) => ({
        name,
        binding: snapshot || name === "archive" ? "unbound" : "bound"
      })),
      minRefreshSeconds: FLOOR_SECONDS
    };
  }
  function answer4(res, outcomes, extra = {}) {
    kept = Object.fromEntries(
      outcomes.filter(({ status }) => status === "ok").map(({ path, value }) => [path.slice(1), value])
    );
    json3(res, 200, { paths: outcomes, ...extra });
  }
  function firstLeg(res) {
    const wait2 = Math.ceil(FLOOR_SECONDS - (Date.now() - refreshedAt) / 1e3);
    if (wait2 > 0 && !early) {
      const error = "this widget was refreshed moments ago";
      json3(res, 429, { error }, { "Retry-After": String(wait2) });
      return;
    }
    reads += 1;
    refreshedAt = Date.now();
    if (!early && open.length < 4 && reads > 1) {
      const number = 1042 + reads;
      const customer = CUSTOMERS.find((name) => !open.some((invoice) => invoice.customer === name));
      open.push({ number, customer, total: 40 + reads * 85 % 600 });
    }
    early = false;
    const readAt = `${(/* @__PURE__ */ new Date()).toISOString().slice(11, 19)} UTC`;
    waiting = {
      id: `c${reads}`,
      outcomes: [
        { path: "/invoices", status: "ok", value: { readAt, open: [...open] } },
        { path: "/collected", status: "ok", value: 120 + reads * 45 % 380 },
        { path: "/budget", status: "refused" },
        reads % 3 === 0 ? { path: "/delivery", status: "failed" } : { path: "/delivery", status: "ok", value: `in ${2 + reads % 5} days` },
        { path: "/note", status: "client" }
      ]
    };
    answer4(res, waiting.outcomes, {
      clientCalls: [{ id: waiting.id, tool: "read_page_note", args: { field: "note" } }]
    });
  }
  function secondLeg(res, results) {
    if (waiting === null) {
      json3(res, 409, { error: "no refresh is waiting for these results" });
      return;
    }
    const { id: id2, outcomes } = waiting;
    waiting = null;
    const note = results[id2]?.note;
    const read = typeof note === "string" ? { path: "/note", status: "ok", value: note } : { path: "/note", status: "failed" };
    answer4(res, [...outcomes.filter(({ status }) => status !== "client"), read]);
  }
  function callOf({ name, context }) {
    if (name === "mark_paid") {
      const invoice = open.find(({ number }) => number === context.invoice);
      return invoice === void 0 ? "failed" : {
        tool: "set_invoice_status",
        arguments: { invoice: invoice.number, status: "paid", trace_id: "demo-trace" },
        prompt: `Mark invoice ${invoice.number} of ${invoice.customer} as paid?`
      };
    }
    if (name === "send_reminders") {
      return typeof context.message === "string" ? {
        tool: "send_reminders",
        arguments: {
          message: context.message,
          to: "every open invoice",
          late_fee_rate: 4e-3,
          subject: "",
          cc: [],
          options: {}
        }
      } : "failed";
    }
    return "unavailable";
  }
  var TRANSFER_CONSENT = '{"status":"consent","consent":{"token":"transfer","tool":"match_transfer","arguments":{"transfer":9007199254740993}}}';
  function act(res, action) {
    if (action.name === "match_transfer") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(TRANSFER_CONSENT);
      return;
    }
    const call = callOf(action);
    if (typeof call === "string") {
      json3(res, 200, { status: call });
      return;
    }
    const token = encodeURIComponent(JSON.stringify(call));
    if (action.consent !== token) {
      json3(res, 200, { status: "consent", consent: { token, ...call } });
      return;
    }
    if (call.tool === "set_invoice_status") {
      open.splice(
        open.findIndex(({ number }) => number === call.arguments.invoice),
        1
      );
    }
    early = true;
    json3(res, 200, { status: "ok" });
  }
  function post(res, snapshot, route, body3) {
    if (route === "actions") {
      const { name, surfaceId, sourceComponentId, timestamp, context } = body3;
      const named = [name, surfaceId, sourceComponentId, timestamp].every((v) => typeof v === "string");
      if (!named || context === null || typeof context !== "object") {
        json3(res, 400, { error: "this is not an A2UI action" });
      } else if (snapshot) {
        json3(res, 409, { error: "a snapshot takes no actions" });
      } else {
        act(res, body3);
      }
    } else if (snapshot) {
      json3(res, 409, { error: "a snapshot is never refreshed" });
    } else if (body3.clientResults !== void 0) {
      secondLeg(res, body3.clientResults);
    } else {
      firstLeg(res);
    }
  }
  function drew(messageId, operations, source) {
    surfaces.set(messageId, { operations, source });
  }
  function save(res, { saveKey, ...asked }) {
    const { messageId, title, scope, mode } = asked;
    const body3 = JSON.stringify(Object.entries(asked).sort());
    const first = saveKeys.get(saveKey);
    if (first !== void 0 && first.id === void 0) {
      json3(res, 409, { error: "this save is still running", reason: "still_saving" });
      return;
    }
    if (saves.has(first?.id)) {
      if (first.body === body3) {
        json3(res, 200, savedAnswer(first.id));
      } else {
        json3(res, 409, { error: "this key saved another body", reason: "body_changed" });
      }
      return;
    }
    const surface = surfaces.get(messageId);
    if (surface === void 0) {
      json3(res, 404, { error: "no such surface" });
      return;
    }
    if (mode === "live" && surface.source === null) {
      json3(res, 400, { error: "nothing in this widget can be refreshed or acted on", field: "mode" });
      return;
    }
    if (mode === "live" && scope === "shared" && surface.source === "release") {
      const error = 'A shared live widget cannot freeze "/release/name".';
      json3(res, 400, { error, field: "scope", reason: "frozen_path" });
      return;
    }
    const made2 = { body: body3 };
    if (saveKey !== void 0) {
      saveKeys.set(saveKey, made2);
    }
    const finish = () => {
      made2.id = keep(surface, { title, scope, mode });
    };
    if (/\blost\b/i.test(title)) {
      setTimeout(finish, LOST_SAVE_MS);
      json3(res, 504, { error: "the answer was lost on the way" });
      return;
    }
    finish();
    json3(res, 201, savedAnswer(made2.id));
  }
  function savedAnswer(id2) {
    const { title, scope, mode, savedAt, savedBy } = savedWidget(id2);
    return { id: id2, title, scope, mode, savedAt, savedBy, ...bindings(id2) };
  }
  function keep(surface, { title, scope, mode }) {
    savedCount += 1;
    const id2 = `saved-${savedCount}`;
    const createdAt = (/* @__PURE__ */ new Date()).toISOString();
    saves.set(id2, { ...surface, title, scope, mode, createdAt, reads: 0 });
    if (saves.size > MAX_SAVED) {
      const [oldest] = saves.keys();
      saves.delete(oldest);
      pinned.delete(oldest);
    }
    return id2;
  }
  function answerSaved(res, id2, route) {
    if (route === "actions") {
      json3(res, 200, { status: "unavailable" });
      return;
    }
    const saved = saves.get(id2);
    saved.reads += 1;
    json3(res, 200, { paths: [{ status: "ok", ...readOf(saved.source, saved.reads) }] });
  }
  function remove(res, id2) {
    if (FIXED.has(id2) || id2 === "reminders") {
      json3(res, 403, { error: "only who manages this widget may delete it" });
      return;
    }
    if (!saves.delete(id2)) {
      deleted.add(id2);
    }
    pinned.delete(id2);
    res.writeHead(204);
    res.end();
  }
  function readBody2(req, then) {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
    });
    req.on("end", () => then(JSON.parse(raw || "{}")));
  }
  function refusalOf(req, header) {
    return { 401: 401, 403: 403, 404: 404, 503: 503 }[req.headers[header]];
  }
  var SLOW_MS2 = 4e3;
  function widgetsRoute(req, res, path) {
    const slow = path === "/widgets/" && req.headers["x-demo-slow"] !== void 0;
    if (path.startsWith("/widgets/") && (slow || req.headers["x-demo-wait"] === "1")) {
      setTimeout(() => answerRoute2(req, res, path), SLOW_MS2);
      return true;
    }
    return answerRoute2(req, res, path);
  }
  function answerRoute2(req, res, path) {
    if (path === "/widgets/" && req.method === "GET") {
      const unlisted = refusalOf(req, "x-demo-refuse-list");
      if (unlisted !== void 0) {
        json3(res, unlisted, { error: "refused, as the page asked" });
        return true;
      }
      const none = req.headers["x-demo-refuse-list"] === "empty";
      if (req.headers["x-demo-restore"] !== void 0) {
        for (const id3 of PINNED_AT_START.filter((id4) => deleted.has(id4))) {
          pinned.add(id3);
        }
        deleted.clear();
        moved.clear();
        monthsVersion = 1;
        editions.clear();
      }
      const only = new URLSearchParams(req.url.split("?")[1]).get("pinned") === "1";
      json3(res, 200, {
        widgets: [...[...saves.keys()].reverse(), ...Object.keys(CREATED)].filter((id3) => !none && visible(id3) && (!only || pinned.has(id3))).map((id3) => row(id3, req)),
        modes: { personal: ["live", "snapshot"], shared: ["live", "snapshot"] }
      });
      return true;
    }
    if (path === "/widgets/" && req.method === "POST") {
      readBody2(req, (body3) => save(res, body3));
      return true;
    }
    const match = ROUTE.exec(path);
    if (match === null) {
      return false;
    }
    const [, id2, route] = match;
    const refusal = refusalOf(req, "x-demo-refuse");
    if (refusal !== void 0) {
      json3(res, refusal, { error: "refused, as the page asked" });
    } else if (req.method !== "GET" && req.headers["x-csrftoken"] === void 0) {
      json3(res, 403, { error: "CSRF token missing" });
    } else if (!visible(id2)) {
      json3(res, 404, { error: "no such widget" });
    } else if (req.method === "GET" && route === void 0) {
      if (id2 === "months" && req.headers["x-demo-update"] !== void 0) {
        monthsVersion += 1;
      } else if (req.headers["x-demo-update"] !== void 0) {
        editions.set(id2, (editions.get(id2) ?? 1) + 1);
        refreshedAt = 0;
      }
      const who = id2 === "renewals" ? { managed: managedBy(req) } : {};
      json3(res, 200, { ...widget(id2, req.headers.host), ...who });
    } else if (req.method === "DELETE" && route === void 0) {
      remove(res, id2);
    } else if (req.method === "PATCH" && route === void 0) {
      readBody2(req, ({ scope }) => move(res, id2, scope));
    } else if (route === "pin" && req.headers["x-demo-no-pin"] !== void 0) {
      res.writeHead(404);
      res.end();
    } else if (route === "pin" && (req.method === "PUT" || req.method === "DELETE")) {
      pinned[req.method === "PUT" ? "add" : "delete"](id2);
      res.writeHead(204);
      res.end();
    } else if (req.method === "POST" && (route === "refresh" || route === "actions")) {
      readBody2(req, (body3) => {
        const snapshot = widget(id2).mode === "snapshot";
        if (!snapshot && saves.has(id2)) {
          answerSaved(res, id2, route);
        } else if (id2 === "months" && route === "refresh") {
          monthReads += 1;
          json3(res, 200, { paths: widgetOutcomes(monthReads), version: monthsVersion });
        } else if (id2 === "reminders" && route === "refresh") {
          json3(res, 200, { paths: waitingOutcomes() });
        } else if (id2 === "renewals" && route === "refresh") {
          renewalReads += 1;
          json3(res, 200, { paths: [{ path: "/renewals", status: "ok", value: renewalsAt(renewalReads) }] });
        } else {
          post(res, snapshot, route, body3);
        }
      });
    } else {
      json3(res, 405, { error: "method not allowed" });
    }
    return true;
  }

  // demo/mock-server.mjs
  var HERE = dirname(fileURLToPath(""));
  var ROOT = join(HERE, "..");
  var PORT = Number(process.env.PORT ?? 5173);
  var HOST = process.env.HOST ?? "::";
  var DEMO_BASE = process.env.DEMO_BASE ?? "";
  var HTML = "text/html; charset=utf-8";
  var APP_PAGE = { path: "app/index.html", contentType: HTML };
  var SCENARIO_PATH = /^\/scenarios\/[a-z0-9-]+\/$/;
  var STATIC_DIRS = ["app", "page", "threads", "agents", "editors", "answer"];
  var TYPES = /* @__PURE__ */ new Map([
    [".html", HTML],
    [".js", "text/javascript"],
    [".css", "text/css; charset=utf-8"]
  ]);
  var PAGE_ASSETS = /* @__PURE__ */ new Map([
    ["/page/", { path: "page/index.html", contentType: HTML }],
    // The thread list in a host's own chrome: pills in a bar, rows in a rail.
    ["/threads/", { path: "threads/index.html", contentType: HTML }],
    // Several agents under one <ag-ui-agents> provider: its directory and inbox.
    ["/agents/", { path: "agents/index.html", contentType: HTML }],
    // The routines and skill editors as elements of their own, beside a chat or alone.
    ["/editors/", { path: "editors/index.html", contentType: HTML }],
    // One-click answers about a subject, from an answers mount.
    ["/answer/", { path: "answer/index.html", contentType: HTML }],
    // Every page loads it; it does nothing unless the URL carries `?readout`.
    ["/viewport-readout.js", { path: "viewport-readout.js", contentType: "text/javascript" }]
  ]);
  var BUNDLES = /* @__PURE__ */ new Map([
    ["/bundle.js", "agents-web-components.bundle.js"],
    ["/root.bundle.js", "agents-web-components.root.bundle.js"],
    ["/a2ui.bundle.js", "agents-web-components.a2ui.bundle.js"],
    ["/mcp-apps.bundle.js", "agents-web-components.mcp-apps.bundle.js"],
    ["/threads.bundle.js", "agents-web-components.threads.bundle.js"],
    ["/inbox.bundle.js", "agents-web-components.inbox.bundle.js"],
    ["/routines.bundle.js", "agents-web-components.routines.bundle.js"],
    ["/skills.bundle.js", "agents-web-components.skills.bundle.js"],
    ["/answer.bundle.js", "agents-web-components.answer.bundle.js"],
    ["/connectors.bundle.js", "agents-web-components.connectors.bundle.js"],
    ["/named-agents.bundle.js", "agents-web-components.named-agents.bundle.js"],
    ["/widget.bundle.js", "agents-web-components.widget.bundle.js"]
  ]);
  function pageAsset(path) {
    if (path === "/" || path === "/index.html" || SCENARIO_PATH.test(path)) {
      return APP_PAGE;
    }
    const known = PAGE_ASSETS.get(path);
    if (known !== void 0) {
      return known;
    }
    const match = /^\/([a-z]+)\/([a-z0-9-]+(\.[a-z]+))$/.exec(path);
    if (match === null || !STATIC_DIRS.includes(match[1]) || !TYPES.has(match[3])) {
      return void 0;
    }
    return { path: `${match[1]}/${match[2]}`, contentType: TYPES.get(match[3]) };
  }
  var sleep3 = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  var id = (prefix) => `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
  var EDITOR_SKILLS = [];
  var editorNextId = 1;
  function editorSkill(draft, scope = "personal", by = "me") {
    const skill = { ...draft, id: String(editorNextId), enabled: true, scope, by };
    editorNextId += 1;
    EDITOR_SKILLS.push(skill);
    return skill;
  }
  var editorVisible = () => EDITOR_SKILLS.filter((skill) => skill.scope === "shared" || skill.by === "me");
  var editorMoves = (req) => req.headers["x-demo-skills"] ?? "both";
  function skillEntry({ by: _by, ...skill }, moves) {
    if (moves === "older") {
      return skill;
    }
    const to = skill.scope === "shared" ? "personal" : "shared";
    return { ...skill, scopes: to === "shared" && moves === "may-not-share" ? [] : [to] };
  }
  var editorsCapabilitiesDown = false;
  var editorLists = "up";
  var editorWrites = "up";
  var panelCodeDown = false;
  var EDITOR_LISTS = ["/routines/routines/", "/skills/editor/", "/connectors/available/", "/named-agents/"];
  function colleaguesSkills() {
    const flags = { userInvocable: true, modelInvocable: true };
    for (const [name, by] of [["weekly-report", "colleague"], ["house-style", null]]) {
      if (!EDITOR_SKILLS.some((skill) => skill.name === name && skill.by === by)) {
        const description = `A colleague's shared skill, /${name}.`;
        editorSkill({ name, description, body: "Collect the tickets.", ...flags }, "shared", by);
      }
    }
  }
  function editorNameTaken({ name, scope, by = "me", id: id2 }) {
    return EDITOR_SKILLS.some(
      (each) => each.name === name && each.id !== id2 && each.scope === scope && (scope === "shared" || each.by === by)
    );
  }
  function moveRefusal(skill, scope, moves) {
    if (moves === "refuse") {
      return [403, { error: "This skill may not be written by this caller." }];
    }
    if (scope === "personal" && skill.by === null) {
      return [400, { error: "Nobody made this skill, so turn it off instead.", field: "scope" }];
    }
    return editorNameTaken({ ...skill, scope }) ? [400, { error: `Another skill in the same scope is already named '${skill.name}'.`, field: "name" }] : null;
  }
  function editorRefusal(draft) {
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(draft.name ?? "")) {
      const error = `Skill name '${draft.name ?? ""}' must be kebab-case: lowercase letters, digits and single hyphens.`;
      return { error, field: "name" };
    }
    if ((draft.description ?? "").trim() === "") {
      return { error: "A skill needs a description.", field: "description" };
    }
    if (editorNameTaken(draft)) {
      return { error: `Another skill in the same scope is already named '${draft.name}'.`, field: "name" };
    }
    return null;
  }
  function editorRoute(req, res, path) {
    const json4 = (status, body4) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(body4));
    };
    const moves = editorMoves(req);
    const readOnly = readOnlySkills(req);
    if (req.method === "GET" && path === "/skills/") {
      json4(
        200,
        [...editorVisible(), ...readOnly].filter((skill) => skill.enabled && skill.userInvocable).map((skill) => ({
          name: skill.name,
          title: skill.name,
          description: skill.description,
          ...skill.managed === void 0 ? {} : { managed: skill.managed }
        }))
      );
      return;
    }
    if (req.method === "GET") {
      const include = new URL(req.url, "http://demo").searchParams.get("include");
      if (include !== null && refusesInclude(req)) {
        json4(400, { error: "Unknown parameter 'include'." });
        return;
      }
      const createScopes = moves === "may-not-share" ? ["personal"] : ["personal", "shared"];
      json4(200, {
        skills: [
          ...editorVisible().map((skill) => skillEntry(skill, moves)),
          ...include === "readonly" ? readOnly : []
        ],
        ...moves === "older" ? {} : { createScopes }
      });
      return;
    }
    if (req.headers["x-csrftoken"] === void 0) {
      json4(403, { detail: "CSRF Failed: CSRF token missing." });
      return;
    }
    let body3 = "";
    req.on("data", (chunk) => {
      body3 += chunk;
    });
    req.on("end", () => {
      const draft = JSON.parse(body3 || "{}");
      const id2 = path.slice("/skills/editor/".length).replace(/\/$/, "");
      if (path === "/skills/colleagues/") {
        colleaguesSkills();
        json4(200, {});
        return;
      }
      if (req.method === "POST") {
        const { scope = "personal", ...fields2 } = draft;
        const refusal2 = editorRefusal({ ...fields2, scope });
        if (refusal2 !== null) {
          json4(400, refusal2);
          return;
        }
        json4(201, skillEntry(editorSkill(fields2, scope), moves));
        return;
      }
      if (readOnly.some((skill) => skill.id === id2)) {
        json4(403, { error: "This skill may not be written by this caller." });
        return;
      }
      const index = EDITOR_SKILLS.findIndex((skill) => skill.id === id2);
      if (index < 0) {
        json4(404, { error: "not found" });
        return;
      }
      const current = EDITOR_SKILLS[index];
      if (req.method === "PATCH" && draft.scope !== void 0) {
        setTimeout(() => {
          const refusal2 = moveRefusal(current, draft.scope, moves);
          if (refusal2 !== null) {
            json4(...refusal2);
            return;
          }
          current.scope = draft.scope;
          const seen = editorVisible().includes(current);
          json4(200, { ...skillEntry(current, moves), ...seen ? {} : { scopes: [] } });
        }, 900);
        return;
      }
      if (req.method === "PATCH") {
        current.enabled = draft.enabled === true;
        json4(200, skillEntry(current, moves));
        return;
      }
      const { scope: _scope, ...fields } = draft;
      const refusal = editorRefusal({ ...current, ...fields });
      if (refusal !== null) {
        json4(400, refusal);
        return;
      }
      Object.assign(current, fields, { id: id2 });
      json4(200, skillEntry(current, moves));
    });
  }
  var CONNECTOR_TOOLS = {
    "mcp.linear.app": [
      ["search", "Search issues.", true],
      ["create_issue", "Open an issue.", true],
      ["delete_issue", "Delete an issue for good.", false]
    ],
    "api.github.example": [
      ["list_pull_requests", "List open pull requests.", true],
      ["merge_pull_request", "Merge a pull request.", false],
      ["get_check_runs", "Read a pull request's checks, and rerun the failed ones.", true]
    ],
    "wiki.example": [["read_page", "Read a wiki page by its title.", true]],
    "mcp.sentry.example": [
      ["search_issues", "Search error issues.", true, "ui://sentry/issues.html"],
      ["resolve_issue", "Mark an issue resolved.", false]
    ],
    "mcp.notion.example": [["search_pages", "Search the workspace's pages.", true]]
  };
  var CONNECTOR_APP_TOOLS = {
    "api.github.example": [
      ["approve_pull_request", "Approve a pull request.", "ui://github/pulls.html"],
      ["comment_on_pull_request", "Comment on a pull request.", "ui://github/pulls.html"]
    ]
  };
  var CONNECTOR_HASHES = { list_pull_requests: "h-list-v2" };
  var CONNECTORS = [
    {
      id: "1",
      name: "GitHub",
      url: "https://api.github.example/mcp",
      host: "api.github.example",
      enabled: true,
      authorized: true,
      allowedTools: ["list_pull_requests", "merge_pull_request", "get_check_runs", "approve_pull_request"],
      approvedTools: [
        { name: "list_pull_requests", schemaHash: "h-list-v1" },
        { name: "merge_pull_request", schemaHash: "h-merge_pull_request-v1" },
        { name: "get_check_runs", schemaHash: "h-get_check_runs-v1" },
        { name: "close_issue", schemaHash: "h-close_issue-v1" },
        { name: "approve_pull_request", schemaHash: "h-approve_pull_request-v1", appOnly: true }
      ],
      alwaysAllowedTools: ["get_check_runs"],
      endedTools: ["get_check_runs"],
      editable: true,
      sharedCredential: false
    },
    {
      id: "2",
      name: "Linear (team)",
      url: "https://mcp.linear.app/mcp",
      host: "mcp.linear.app",
      enabled: true,
      authorized: false,
      allowedTools: ["search", "create_issue", "update_issue"],
      approvedTools: [
        { name: "search", schemaHash: "h-search-v1" },
        { name: "create_issue", schemaHash: "h-create_issue-v1" },
        { name: "update_issue", schemaHash: "h-update_issue-v1", appOnly: true }
      ],
      alwaysAllowedTools: [],
      editable: false,
      sharedCredential: false
    },
    {
      id: "3",
      name: "Team wiki",
      url: "https://wiki.example/mcp",
      host: "wiki.example",
      enabled: true,
      authorized: true,
      allowedTools: ["read_page"],
      approvedTools: [{ name: "read_page", schemaHash: "h-read_page-v1" }],
      alwaysAllowedTools: [],
      editable: false,
      sharedCredential: true
    },
    {
      id: "4",
      name: "Sentry",
      url: "https://mcp.sentry.example/mcp",
      host: "mcp.sentry.example",
      enabled: true,
      authorized: true,
      allowedTools: ["search_issues"],
      approvedTools: [
        { name: "search_issues", schemaHash: "h-search_issues-v1" },
        { name: "resolve_issue", schemaHash: "h-resolve_issue-v1" }
      ],
      alwaysAllowedTools: [],
      editable: true,
      sharedCredential: true
    },
    {
      id: "5",
      name: "Notion",
      url: "https://mcp.notion.example/mcp",
      host: "mcp.notion.example",
      enabled: true,
      authorized: true,
      allowedTools: ["search_pages"],
      approvedTools: [{ name: "search_pages", schemaHash: "h-search_pages-v1" }],
      alwaysAllowedTools: [],
      editable: true,
      sharedCredential: false,
      signInGone: true
    },
    {
      id: "6",
      name: "Team drive",
      url: "https://mcp.drive.example/mcp",
      host: "mcp.drive.example",
      enabled: true,
      authorized: false,
      allowedTools: [],
      approvedTools: [],
      alwaysAllowedTools: [],
      editable: false,
      sharedCredential: true
    },
    {
      id: "7",
      name: "Asana",
      url: "https://mcp.asana.example/mcp",
      host: "mcp.asana.example",
      enabled: true,
      authorized: true,
      allowedTools: [],
      approvedTools: [],
      alwaysAllowedTools: [],
      editable: true,
      sharedCredential: false,
      unavailableReason: "The plan of Acme ended on 1 March. <b>Renew it</b> to use this connector."
    },
    {
      id: "8",
      name: "Team CRM",
      url: "https://mcp.crm.example/mcp",
      host: "mcp.crm.example",
      enabled: true,
      authorized: false,
      allowedTools: ["find_customer"],
      approvedTools: [{ name: "find_customer", schemaHash: "h-find_customer-v1" }],
      alwaysAllowedTools: [],
      editable: false,
      sharedCredential: false,
      unavailableReason: "Your administrator paused this connector while its data moves to the new region. It comes back on its own: see https://status.example/incidents/crm-move-to-the-new-region-in-progress."
    },
    {
      id: "9",
      name: "Figma",
      url: "https://mcp.figma.example/mcp",
      host: "mcp.figma.example",
      enabled: false,
      authorized: true,
      allowedTools: [],
      approvedTools: [],
      alwaysAllowedTools: [],
      editable: true,
      sharedCredential: false,
      endsOnUse: "The plan of Acme ended while this list was open."
    }
  ];
  var connectorIds = 9;
  function editorEntry({ editable, approvedViews, signInGone, endsOnUse, endedTools, ...entry }) {
    return entry;
  }
  function alwaysAllows(connector, name) {
    return connector.alwaysAllowedTools.includes(name) && !connector.endedTools?.includes(name);
  }
  function availableEntry(connector) {
    if (connector.editable) {
      return { ...editorEntry(connector), editable: true };
    }
    const { id: id2, name, host, enabled, sharedCredential, authorized, allowedTools } = connector;
    const held = connector.approvedTools.filter((tool) => allowedTools.includes(tool.name));
    const named = (appOnly) => held.filter((tool) => tool.appOnly === true === appOnly).map((tool) => tool.name).sort();
    const tools = named(false);
    const reason = connector.unavailableReason === void 0 ? {} : { unavailableReason: connector.unavailableReason };
    return { id: id2, name, host, enabled, editable: false, sharedCredential, authorized, tools, appTools: named(true), ...reason };
  }
  function connectorTools(connector) {
    const approved = new Map(connector.approvedTools.map((tool) => [tool.name, tool.schemaHash]));
    const offered = CONNECTOR_TOOLS[connector.host] ?? [];
    const views = connector.approvedViews ?? {};
    const tools = offered.map(([name, description, canAlwaysAllow, viewUri = null]) => {
      const schemaHash = CONNECTOR_HASHES[name] ?? `h-${name}-v1`;
      const status = !approved.has(name) ? "new" : approved.get(name) === schemaHash ? "approved" : "changed";
      return {
        viewUri,
        viewChanged: status === "approved" && (views[name] ?? null) !== viewUri,
        name,
        description,
        inputSchema: { type: "object" },
        schemaHash,
        status,
        allowed: connector.allowedTools.includes(name),
        alwaysAllowed: alwaysAllows(connector, name),
        canAlwaysAllow
      };
    });
    const appTools = (CONNECTOR_APP_TOOLS[connector.host] ?? []).map(([name, description, viewUri]) => {
      const schemaHash = `h-${name}-v1`;
      const status = !approved.has(name) ? "new" : approved.get(name) === schemaHash ? "approved" : "changed";
      const allowed = connector.allowedTools.includes(name);
      return {
        viewUri,
        viewChanged: false,
        name,
        description,
        inputSchema: { type: "object" },
        schemaHash,
        status,
        allowed,
        alwaysAllowed: false,
        canAlwaysAllow: false
      };
    });
    const names = new Set([...offered, ...CONNECTOR_APP_TOOLS[connector.host] ?? []].map(([name]) => name));
    return { tools, appTools, removed: [...approved.keys()].filter((name) => !names.has(name)) };
  }
  function connectorPage(res, title, script, coop) {
    const headers = { "Content-Type": "text/html; charset=utf-8" };
    if (coop) {
      headers["Cross-Origin-Opener-Policy"] = "same-origin";
    }
    res.writeHead(200, headers);
    res.end(
      `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title><style>body{font:15px system-ui;margin:2rem;line-height:1.5}a{margin-right:1rem}</style></head><body>${script}</body></html>`
    );
  }
  function connectorsRoute(req, res, match) {
    const [, mount, id2, action] = match;
    const base = `${DEMO_BASE}/${mount}/`;
    const coop = mount === "connectors-coop";
    const json4 = (status, body3) => {
      res.writeHead(status, body3 === null ? {} : { "Content-Type": "application/json" });
      res.end(body3 === null ? void 0 : JSON.stringify(body3));
    };
    if (id2 === "available" && action === void 0) {
      json4(200, { connectors: CONNECTORS.map(availableEntry) });
      return;
    }
    const connector = CONNECTORS.find((one) => one.id === id2);
    if (id2 !== void 0 && connector === void 0) {
      json4(404, { error: "not found" });
      return;
    }
    if (action === "authorize" && connector.sharedCredential && !connector.editable) {
      json4(403, { error: "Only an editor connects a shared credential." });
      return;
    }
    if (req.method === "DELETE" && action === "authorize") {
      connector.authorized = false;
      json4(204, null);
      return;
    }
    if (connector !== void 0 && !connector.editable && action !== "authorize" && action !== "consent" && action !== "callback") {
      json4(404, { error: "not found" });
      return;
    }
    if (req.method === "GET" && action === "authorize" && connector.unavailableReason !== void 0) {
      json4(409, { error: connector.unavailableReason });
      return;
    }
    if (req.method === "GET" && action === "authorize") {
      res.writeHead(302, { Location: `${base}${id2}/consent/` });
      res.end();
      return;
    }
    if (req.method === "GET" && action === "consent") {
      const back = `${base}${id2}/callback/`;
      connectorPage(
        res,
        `Sign in to ${connector.name}`,
        `<h1>${connector.name} wants access</h1><p>A stand-in for the provider's consent page${coop ? ", sent with Cross-Origin-Opener-Policy, so the callback reaches the chat by the channel alone" : ""}.</p><a href="${back}">Allow</a><a href="${back}?error=denied">Deny</a>`,
        coop
      );
      return;
    }
    if (req.method === "GET" && action === "callback") {
      const ok = !(req.url ?? "").includes("error=");
      connector.authorized = connector.authorized || ok;
      connector.signInGone = connector.signInGone && !ok;
      const message = JSON.stringify({ type: "ag_ui.connector_authorized", id: id2, ok });
      const title = ok ? `Connected ${connector.name}` : `${connector.name} was not connected`;
      connectorPage(
        res,
        title,
        `<p>${title}. You can close this window.</p><script>new BroadcastChannel("ag_ui.connector_authorized").postMessage(${message});if (window.opener) { window.opener.postMessage(${message}, location.origin); }window.close();<\/script>`,
        false
      );
      return;
    }
    if (req.method === "GET" && id2 === void 0) {
      json4(200, { connectors: CONNECTORS.filter((one) => one.editable).map(editorEntry) });
      return;
    }
    if (req.method === "GET") {
      res.writeHead(405, { Allow: "PUT, PATCH, DELETE" });
      res.end();
      return;
    }
    if (req.method === "DELETE") {
      CONNECTORS.splice(CONNECTORS.indexOf(connector), 1);
      json4(204, null);
      return;
    }
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
    });
    req.on("end", () => {
      const body3 = JSON.parse(raw || "{}");
      if (id2 === void 0) {
        const name = typeof body3.name === "string" ? body3.name.trim() : "";
        if (name === "") {
          json4(400, { error: "A connector needs 'name' as a string.", field: "name" });
          return;
        }
        let host = "";
        try {
          const parsed = new URL(body3.url);
          host = parsed.protocol === "https:" ? parsed.hostname : "";
        } catch {
        }
        if (host === "" || /^(localhost|10\.|192\.168\.|127\.)/.test(host)) {
          json4(400, { error: "A private address: only https to a public host.", field: "url" });
          return;
        }
        connectorIds += 1;
        const created = {
          id: String(connectorIds),
          name,
          url: body3.url,
          host,
          enabled: true,
          authorized: false,
          allowedTools: [],
          approvedTools: [],
          alwaysAllowedTools: [],
          editable: true,
          sharedCredential: body3.sharedCredential === true
        };
        CONNECTORS.push(created);
        json4(201, editorEntry(created));
        return;
      }
      if (action === "authorize") {
        connector.authorized = typeof body3.token === "string" && body3.token !== "";
        json4(200, { id: id2, authorized: connector.authorized });
        return;
      }
      const turningOn = req.method === "PATCH" && body3.enabled === true;
      if (turningOn && connector.endsOnUse !== void 0) {
        connector.unavailableReason = connector.endsOnUse;
      }
      if ((action === "test" || turningOn) && connector.unavailableReason !== void 0) {
        json4(409, { error: connector.unavailableReason });
        return;
      }
      if (action === "test" && req.headers["x-demo-connector-down"] !== void 0) {
        json4(502, { error: "The server did not list its tools.", status: "unreachable" });
        return;
      }
      if ((action === "test" || req.method === "PUT") && connector.signInGone) {
        json4(409, { error: "Sign in to this connector again.", status: "needs_sign_in" });
        return;
      }
      if (action === "test") {
        if (connector.host.startsWith("down.")) {
          json4(502, { error: "The server did not list its tools.", status: "unreachable" });
        } else if (connector.host.startsWith("refused.")) {
          json4(422, { error: "Resolves to a private address.", status: "refused" });
        } else {
          json4(200, connectorTools(connector));
        }
        return;
      }
      if (req.method === "PATCH") {
        connector.enabled = body3.enabled === true;
        json4(200, editorEntry(connector));
        return;
      }
      const tools = Array.isArray(body3.tools) ? body3.tools : [];
      const badMark = tools.some(
        ({ alwaysAllowed, newAlwaysAllow = false }) => typeof newAlwaysAllow !== "boolean" || newAlwaysAllow && alwaysAllowed !== true
      );
      if (badMark) {
        const shape = "{name, schemaHash, allowed, alwaysAllowed[, viewUri, appOnly, newAlwaysAllow]}";
        json4(400, { error: `'tools' is a list of ${shape}.`, field: "tools" });
        return;
      }
      const listed = connectorTools(connector);
      const offered = [...listed.tools, ...listed.appTools];
      const refused2 = tools.find(
        (tool) => tool.alwaysAllowed && offered.find((one) => one.name === tool.name)?.canAlwaysAllow === false
      );
      if (refused2 !== void 0) {
        json4(403, { error: `You may not always allow ${refused2.name}.`, field: "tools" });
        return;
      }
      const viewed = tools.filter((tool) => "viewUri" in tool || tool.appOnly === true);
      const stale = viewed.find((tool) => {
        const live3 = offered.find((one) => one.name === tool.name);
        return live3?.schemaHash !== tool.schemaHash || live3.viewUri !== tool.viewUri;
      });
      if (stale !== void 0) {
        json4(409, { error: `${stale.name} changed on the server since it was reviewed: test again.`, field: "tools" });
        return;
      }
      const newYes = (tool) => tool.alwaysAllowed && (tool.newAlwaysAllow === true || !connector.alwaysAllowedTools.includes(tool.name));
      const gone = tools.find((tool) => newYes(tool) && !offered.some((one) => one.name === tool.name));
      if (gone !== void 0) {
        json4(409, { error: `${gone.name} is no longer listed by the server: test again.`, field: "tools" });
        return;
      }
      const renewed = new Set(tools.filter((tool) => newYes(tool) || "viewUri" in tool).map((tool) => tool.name));
      connector.endedTools = connector.endedTools?.filter((name) => !renewed.has(name));
      const modelViews = viewed.filter((tool) => tool.appOnly !== true);
      if (modelViews.length > 0) {
        connector.approvedViews = Object.fromEntries(modelViews.map((tool) => [tool.name, tool.viewUri]));
      }
      Object.assign(connector, {
        name: typeof body3.name === "string" ? body3.name : connector.name,
        approvedTools: tools.map(({ name, schemaHash, appOnly }) => ({ name, schemaHash, appOnly: appOnly === true })),
        allowedTools: tools.filter((tool) => tool.allowed).map((tool) => tool.name),
        alwaysAllowedTools: tools.filter((tool) => tool.alwaysAllowed).map((tool) => tool.name)
      });
      json4(200, editorEntry(connector));
    });
  }
  function emit3(res, event) {
    res.write(`data: ${JSON.stringify(event)}

`);
  }
  async function streamText(res, messageId, chunks) {
    emit3(res, { type: "TEXT_MESSAGE_START", messageId, role: "assistant" });
    for (const delta of chunks) {
      emit3(res, { type: "TEXT_MESSAGE_CONTENT", messageId, delta });
      await sleep3(110);
    }
    emit3(res, { type: "TEXT_MESSAGE_END", messageId });
  }
  var TOOL_CATALOG = [
    {
      name: "search_orders",
      summary: "Search orders",
      summary_template: "Search orders for {query} in {status}",
      // How each argument reads in the card's list: a title, enum labels, a date
      // format and a hidden key, as django-spec-agents projects them.
      arguments: {
        query: { title: "Customer" },
        status: {
          oneOf: [
            { const: "late", title: "Running late" },
            { const: "open", title: "Awaiting reply" }
          ]
        },
        since: { format: "date" },
        trace_id: { "x-hidden": true }
      }
    },
    { name: "tag_record", summary: "Tag a record", summary_template: "Tag {record} with {tags}" },
    {
      // A list spec's entry: its records are titled by their label, the handle is
      // never read out, and the moment is listed first, as django-spec-agents marks them.
      name: "list_invoices",
      summary: "List invoices",
      result: {
        rows: "items",
        fields: {
          id: { role: "handle" },
          number: { role: "label" },
          due_at: { role: "content", kind: "moment" }
        }
      }
    },
    {
      // The gated call the approvals scenario edits: its titles label the form's
      // fields, its choices fill a select, and the hidden key gets no field.
      name: "create_event",
      summary: "Create an event",
      arguments: {
        title: { title: "Event" },
        day: { title: "Day", format: "date" },
        start_hour: { title: "Starts at (hour)" },
        calendar: {
          title: "Calendar",
          oneOf: [
            { const: "team", title: "Team calendar" },
            { const: "personal", title: "My calendar" }
          ]
        },
        remind: { title: "Remind me" },
        request_id: { "x-hidden": true }
      }
    },
    {
      // Two gated calls with hidden arguments: one at the top, and one in each parcel of a list too.
      name: "pay_invoice",
      summary: "Pay an invoice",
      arguments: {
        supplier: { title: "Supplier" },
        amount: { title: "Amount" },
        due: { title: "Due", format: "date" },
        pay_from: { "x-hidden": true }
      }
    },
    {
      name: "send_parcels",
      summary: "Send parcels",
      arguments: {
        carrier: { title: "Carrier" },
        request_id: { "x-hidden": true },
        parcels: {
          title: "Parcels",
          items: { properties: { to: { title: "To" }, insured_for: { "x-hidden": true } } }
        }
      }
    },
    {
      // The gated call of blank and unseen values: a projection, so that Edit offers its fields.
      name: "send_note",
      summary: "Send a note",
      arguments: { subject: { title: "Subject" } }
    },
    {
      // The gated call whose arguments nest: titles, a date, choice labels and a
      // hidden key inside an object and a list, as django-spec-agents projects them.
      name: "register_group",
      summary: "Register a group",
      arguments: {
        address: { title: "Head office", properties: { address_1: { title: "Street" }, trace_id: { "x-hidden": true } } },
        companies: {
          items: {
            properties: {
              role: { oneOf: [{ const: "own", title: "Owner" }, { const: "gua", title: "Guarantor" }] },
              since: { title: "Member since", format: "date" },
              members: { title: "People", items: { properties: { email: { title: "E-mail" } } } }
            }
          }
        }
      }
    }
  ];
  var UNSEEN_NOTE = {
    subject: " ",
    footer: "\n",
    byline: "\u{1F468}\u200D\u{1F469}\u200D\u{1F467}",
    greeting: "\u05E9\u05DC\u05D5\u05DD\u200F!",
    reference: "INV\u200B-42"
  };
  function emitToolCall(res, id2, name, args, parentMessageId) {
    emit3(res, { type: "TOOL_CALL_START", toolCallId: id2, toolCallName: name, parentMessageId });
    emit3(res, { type: "TOOL_CALL_ARGS", toolCallId: id2, delta: JSON.stringify(args) });
    emit3(res, { type: "TOOL_CALL_END", toolCallId: id2 });
  }
  async function streamSlowCall(res, id2, name, args, ms) {
    const json4 = JSON.stringify(args);
    const steps = 16;
    const size = Math.ceil(json4.length / steps);
    emit3(res, { type: "TOOL_CALL_START", toolCallId: id2, toolCallName: name });
    for (let at3 = 0; at3 < json4.length; at3 += size) {
      await sleep3(ms / steps);
      emit3(res, { type: "TOOL_CALL_ARGS", toolCallId: id2, delta: json4.slice(at3, at3 + size) });
    }
    emit3(res, { type: "TOOL_CALL_END", toolCallId: id2 });
  }
  var FIELD_CALLS = [
    ["fill_field", { field: "title", value: "Hello, AG-UI" }],
    ["fill_field", { field: "slug", value: "hello-ag-ui" }],
    ["select_option", { field: "status", value: "published" }],
    ["toggle_checkbox", { field: "featured", value: true }]
  ];
  var FAILED_AT_FIELD = /* @__PURE__ */ new Set();
  function emitToolResult(res, toolCallId, content) {
    emit3(res, { type: "TOOL_CALL_RESULT", toolCallId, messageId: id("m"), content });
  }
  function emitDeniedResult(res, toolCallId, content) {
    emit3(res, {
      type: "TOOL_CALL_RESULT",
      toolCallId,
      messageId: id("m"),
      content,
      outcome: "denied",
      metadata: { outcome: "denied" }
    });
  }
  function denialMessage(answer5) {
    if (answer5.status === "cancelled") {
      return "Cancelled by user.";
    }
    const reason = answer5.payload?.reason;
    return typeof reason === "string" && reason !== "" ? reason : "The tool call was denied.";
  }
  function isApproval(answer5) {
    return answer5.status === "resolved" && answer5.payload?.approved === true;
  }
  async function streamReasoning(res, messageId, chunks) {
    emit3(res, { type: "REASONING_START", messageId });
    emit3(res, { type: "REASONING_MESSAGE_START", messageId, role: "reasoning" });
    let buffer = "";
    for (const delta of chunks) {
      buffer += delta;
      emit3(res, { type: "REASONING_MESSAGE_CONTENT", messageId, delta });
      await sleep3(90);
    }
    emit3(res, { type: "REASONING_MESSAGE_END", messageId });
    emit3(res, { type: "REASONING_END", messageId });
  }
  function lastUserText(messages) {
    const last = [...messages].reverse().find((m) => m.role === "user");
    return typeof last?.content === "string" ? last.content.trim() : "";
  }
  var REFUSED_ACTIONS = /* @__PURE__ */ new Set();
  var RUN_ERROR_PROMPTS = [
    [/\btime ?out\b/i, "timed_out"],
    [/\binterrupted\b/i, "interrupted"],
    [/\btoo long\b/i, "identifier_too_long"],
    [/\bcrash\b/i, "error"]
  ];
  async function handleAgent(res, body3, host) {
    const input = JSON.parse(body3);
    const { threadId, runId, messages } = input;
    const prompt = lastUserText(messages);
    const mentions = messages.findLast((message) => message.role === "user")?.metadata?.mentions;
    if (/\bserver error\b/i.test(prompt)) {
      res.writeHead(500, { "Content-Type": "text/html" });
      res.end("<!doctype html><title>Server Error (500)</title><h1>Server Error (500)</h1>");
      return;
    }
    if (/\bno answer\b/i.test(prompt)) {
      res.destroy();
      return;
    }
    if (/\bsigned out\b/i.test(prompt)) {
      res.writeHead(403, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ detail: "Authentication credentials were not provided." }));
      return;
    }
    if (/\brefuse\b/i.test(prompt)) {
      res.writeHead(400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ detail: "thread_id is longer than the 255 characters allowed" }));
      return;
    }
    if (input.forwardedProps?.name === "refuse" && !REFUSED_ACTIONS.has(runId)) {
      REFUSED_ACTIONS.add(runId);
      res.writeHead(409, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ detail: "Refused once; Retry sends the same action again." }));
      return;
    }
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive"
    });
    emit3(res, { type: "RUN_STARTED", threadId, runId });
    if (/\blinks, please\b/i.test(prompt)) {
      await streamText(res, id("msg"), [
        `Your order is [order 42](${DEMO_BASE}/orders/42), `,
        "and the protocol is in [the AG-UI docs](https://docs.ag-ui.com/)."
      ]);
      emit3(res, { type: "RUN_FINISHED", threadId, runId });
      res.end();
      return;
    }
    if (/\bslow start\b/i.test(prompt)) {
      await sleep3(4e3);
      await streamText(res, id("msg"), ["That took a moment. ", "Here is the answer."]);
      emit3(res, { type: "RUN_FINISHED", threadId, runId });
      res.end();
      return;
    }
    if (/\bhang up midway\b/i.test(prompt)) {
      const messageId = id("msg");
      emit3(res, { type: "TEXT_MESSAGE_START", messageId, role: "assistant" });
      for (const delta of ["Here is the first half of an answer, ", "and the second ", "is on its way"]) {
        emit3(res, { type: "TEXT_MESSAGE_CONTENT", messageId, delta });
        await sleep3(300);
      }
      res.destroy();
      return;
    }
    if (/\bgo quiet\b/i.test(prompt)) {
      const beat = setInterval(() => res.write(": heartbeat\n\n"), 1e3);
      res.on("close", () => clearInterval(beat));
      return;
    }
    if (/\bhang on a step\b/i.test(prompt)) {
      const parent = id("msg");
      const call = id("call");
      await streamText(res, parent, ["Asking the slow archive. "]);
      emitToolCall(res, call, "lookup_docs", { query: "archive" }, parent);
      const beat = setInterval(() => res.write(": heartbeat\n\n"), 1e3);
      const left = await Promise.race([
        sleep3(4e4),
        new Promise((resolve) => res.on("close", () => resolve(true)))
      ]);
      clearInterval(beat);
      if (left === true) {
        return;
      }
      emitToolResult(res, call, "3 records");
      await streamText(res, id("msg"), ["The archive ", "answered."]);
      emit3(res, { type: "RUN_FINISHED", threadId, runId });
      res.end();
      return;
    }
    if (/\bwrite a call slowly\b/i.test(prompt)) {
      const call = id("call");
      await streamText(res, id("msg"), ["Looking for ", "late orders. "]);
      await streamSlowCall(res, call, "search_orders", { query: "Acme", status: "late", since: "2026-12-01" }, 6e3);
      await sleep3(1e3);
      emitToolResult(res, call, "2 orders");
      await streamText(res, id("msg"), ["Two orders ", "are late."]);
      emit3(res, { type: "RUN_FINISHED", threadId, runId });
      res.end();
      return;
    }
    if (/\bstep by step\b/i.test(prompt)) {
      for (const [said, query] of [["First the index. ", "index"], ["Now the page itself. ", "page"]]) {
        const parent = id("msg");
        const call = id("call");
        await streamText(res, parent, [said]);
        emitToolCall(res, call, "lookup_docs", { query }, parent);
        await sleep3(2500);
        emitToolResult(res, call, `found the ${query}`);
      }
      await streamText(res, id("msg"), ["That is ", "all of it."]);
      emit3(res, { type: "RUN_FINISHED", threadId, runId });
      res.end();
      return;
    }
    if (/\bcancel\b/i.test(prompt)) {
      const parent = id("msg");
      await streamText(res, parent, ["Looking that up\u2026 "]);
      emitToolCall(res, id("call"), "lookup_docs", { query: "deadline" }, parent);
      await sleep3(900);
      emit3(res, { type: "RUN_FINISHED", threadId, runId, outcome: { type: "cancelled" } });
      res.end();
      return;
    }
    if (/\bapproved without asking\b/i.test(prompt)) {
      const parent = id("msg");
      await streamText(res, parent, ["Running these without asking you. "]);
      for (const [name, answeredBy] of [
        ["book_room", "reviewer:openai:gpt-5"],
        ["send_digest", "routine:42"],
        ["archive_thread", "oracle:x"]
      ]) {
        const call = id("call");
        emitToolCall(res, call, name, { when: "tomorrow" }, parent);
        await sleep3(400);
        emit3(res, {
          type: "TOOL_CALL_RESULT",
          toolCallId: call,
          messageId: id("m"),
          content: "ok",
          metadata: { answered_by: answeredBy }
        });
      }
      await streamText(res, id("msg"), ["Done."]);
      emit3(res, { type: "RUN_FINISHED", threadId, runId });
      res.end();
      return;
    }
    if (/\bone pre-approved call\b/i.test(prompt)) {
      const parent = id("msg");
      await streamText(res, parent, ["Sending the digest. "]);
      const call = id("call");
      emitToolCall(res, call, "send_digest", {}, parent);
      await sleep3(400);
      emit3(res, {
        type: "TOOL_CALL_RESULT",
        toolCallId: call,
        messageId: id("m"),
        content: "",
        metadata: { answered_by: "routine:42" }
      });
      await streamText(res, id("msg"), ["Done."]);
      emit3(res, { type: "RUN_FINISHED", threadId, runId });
      res.end();
      return;
    }
    if (/\bnothing to draw\b/i.test(prompt)) {
      emit3(res, { type: "ACTIVITY_SNAPSHOT", messageId: id("m"), activityType: "host_marker", content: { at: "nothing-to-draw" } });
      emit3(res, { type: "ACTIVITY_SNAPSHOT", messageId: id("m"), activityType: "mystery_widget", content: { shape: "unknown" } });
      await streamText(res, id("msg"), ["Two activities arrived before this line, and neither drew anything."]);
      emit3(res, { type: "RUN_FINISHED", threadId, runId });
      res.end();
      return;
    }
    if (/\bstamped connector view\b/i.test(prompt)) {
      const signIn = /\bsign-in\b/i.test(prompt);
      const connector = signIn ? { id: "5", name: "Notion", host: "mcp.notion.example", editable: true } : { id: "1", name: "GitHub", host: "api.github.example", editable: true };
      const call = id("call");
      emit3(res, { type: "TOOL_CALL_START", toolCallId: call, toolCallName: "list_pull_requests", parentMessageId: id("msg"), metadata: { connector: { ...connector, sharedCredential: false } } });
      emit3(res, { type: "TOOL_CALL_ARGS", toolCallId: call, delta: JSON.stringify({ state: "open" }) });
      emit3(res, { type: "TOOL_CALL_END", toolCallId: call });
      emitToolResult(res, call, "2 open pull requests");
      const content = {
        resourceUri: `ui://${signIn ? "notion" : "github"}/pulls.html`,
        toolInput: { state: "open" },
        result: { content: [{ type: "text", text: "2 open pull requests: #7 and #9" }] },
        serverId: `connector-${connector.id}`,
        serverHash: `connector-${connector.id}`,
        connector,
        connectDomains: ["https://api.github.example"]
      };
      emit3(res, { type: "ACTIVITY_SNAPSHOT", messageId: id("m"), activityType: "mcp-apps", content });
      await streamText(res, id("msg"), ["Two pull requests are open."]);
      emit3(res, { type: "RUN_FINISHED", threadId, runId });
      res.end();
      return;
    }
    if (/\bconnector's (tool|app view)\b/i.test(prompt)) {
      const parent = id("msg");
      const call = id("call");
      const connector = { id: "1", name: "GitHub", host: "api.github.example", editable: true, sharedCredential: false };
      emit3(res, { type: "TOOL_CALL_START", toolCallId: call, toolCallName: "list_pull_requests", parentMessageId: parent, metadata: { connector } });
      emit3(res, { type: "TOOL_CALL_ARGS", toolCallId: call, delta: JSON.stringify({ state: "open" }) });
      emit3(res, { type: "TOOL_CALL_END", toolCallId: call });
      await sleep3(400);
      emitToolResult(res, call, "2 open pull requests");
      const result2 = (text5) => ({ content: [{ type: "text", text: text5 }] });
      if (/\bapp view\b/i.test(prompt)) {
        emit3(res, { type: "ACTIVITY_SNAPSHOT", messageId: id("m"), activityType: "mcp-apps", content: { resourceUri: "ui://github/pulls.html", toolInput: { state: "open" }, result: result2("2 open pull requests"), serverId: "connector-1", serverHash: "connector-1" } });
        const sales = id("call");
        emitToolCall(res, sales, "show_sales_app", { week: "current" }, parent);
        emitToolResult(res, sales, "12 orders this week");
        emit3(res, { type: "ACTIVITY_SNAPSHOT", messageId: id("m"), activityType: "mcp-apps", content: { resourceUri: "ui://sales/week.html", toolInput: { week: "current" }, result: result2("12 orders this week"), serverId: "sales", serverHash: "sales" } });
      }
      await streamText(res, id("msg"), ["Two pull requests are open on GitHub."]);
      emit3(res, { type: "RUN_FINISHED", threadId, runId });
      res.end();
      return;
    }
    if (/\bmcp app\b/i.test(prompt)) {
      const named = !/\bwithout\b/i.test(prompt);
      const onLoad = /\bon load\b/i.test(prompt);
      const name = /\bslowly\b/i.test(prompt) ? "slow" : /\bin silence\b/i.test(prompt) ? "silent" : "week";
      const content = {
        resourceUri: `ui://sales/${name}.html`,
        toolInput: { week: "current", ...onLoad ? { refresh: "on load" } : {} },
        result: { content: [{ type: "text", text: "12 orders this week" }] },
        ...named ? { serverId: "sales", serverHash: "sales" } : {}
      };
      await streamText(res, id("msg"), [named ? "The sales app's weekly view:" : "A view from a toolset with no id:"]);
      emit3(res, { type: "ACTIVITY_SNAPSHOT", messageId: id("m"), activityType: "mcp-apps", content });
      emit3(res, { type: "RUN_FINISHED", threadId, runId });
      res.end();
      return;
    }
    const code = RUN_ERROR_PROMPTS.find(([pattern]) => pattern.test(prompt))?.[1];
    if (code !== void 0) {
      await streamText(res, id("msg"), ["Working on it\u2026"]);
      const message = code === "identifier_too_long" ? "thread_id is 300 characters long; at most 255 are allowed." : "The run failed. The failure has been recorded.";
      emit3(res, { type: "RUN_ERROR", message, code });
      res.end();
      return;
    }
    if (input.forwardedProps?.action === "submit_release") {
      await streamText(res, id("msg"), [`Release "${input.forwardedProps.name}" noted. `, "No user message came with it: the props carried it."]);
      emit3(res, { type: "RUN_FINISHED", threadId, runId });
      res.end();
      return;
    }
    if (/\bone field at a time\b/i.test(prompt)) {
      const asked = messages.map(({ role }) => role).lastIndexOf("user");
      const next = FIELD_CALLS[messages.slice(asked).filter(({ role }) => role === "tool").length];
      await sleep3(500);
      if (next === FIELD_CALLS[3] && /\bfail once\b/i.test(prompt) && !FAILED_AT_FIELD.has(messages[asked].id)) {
        FAILED_AT_FIELD.add(messages[asked].id);
        emit3(res, { type: "RUN_ERROR", message: "The run failed. The failure has been recorded.", code: "error" });
        res.end();
        return;
      }
      if (next === void 0) {
        await streamText(res, id("msg"), ["All four fields are filled: ", "the title, the slug, the status and the featured box."]);
      } else {
        if (next === FIELD_CALLS[0]) {
          await streamText(res, id("msg"), ["I will fill the form ", "one field at a time."]);
        }
        emitToolCall(res, id("call"), next[0], next[1], id("msg"));
      }
      emit3(res, { type: "RUN_FINISHED", threadId, runId });
      res.end();
      return;
    }
    if (/\bsync the library\b/i.test(prompt)) {
      if (messages.at(-1)?.role === "tool") {
        await streamText(res, id("msg"), ["The library is synced."]);
      } else {
        emitToolCall(res, id("call"), "sync_library", { shelf: "fiction" }, id("msg"));
      }
      emit3(res, { type: "RUN_FINISHED", threadId, runId });
      res.end();
      return;
    }
    const a2uiAction = input.forwardedProps?.a2uiAction?.userAction;
    if (a2uiAction !== void 0) {
      const { name, context } = a2uiAction;
      await sleep3(2e3);
      await streamText(res, id("msg"), [`Action "${name}" arrived with `, `${JSON.stringify(context)}.`]);
      emit3(res, { type: "RUN_FINISHED", threadId, runId });
      res.end();
      return;
    }
    if (/\ba2ui\b/i.test(prompt) && /\bbroken\b/i.test(prompt)) {
      await streamText(res, id("msg"), ["This surface speaks the wrong protocol version."]);
      emit3(res, {
        type: "ACTIVITY_SNAPSHOT",
        messageId: id("a2ui-surface"),
        activityType: "a2ui-surface",
        replace: true,
        content: { a2ui_operations: [{ version: "0.9", createSurface: { surfaceId: id("broken"), catalogId: "x" } }] }
      });
      emit3(res, { type: "RUN_FINISHED", threadId, runId });
      res.end();
      return;
    }
    if (/\ba2ui\b/i.test(prompt)) {
      const gauge = /\bgauge\b/i.test(prompt);
      const images = /\bimages\b/i.test(prompt);
      const chart = /\bchart\b/i.test(prompt);
      const formats = /\bformats\b/i.test(prompt);
      const links = /\blinks\b/i.test(prompt);
      const slow = /\bslow\b/i.test(prompt);
      const silent = /\bsilent\b/i.test(prompt);
      const busy = /\bbusy\b/i.test(prompt);
      const asks = /\bask\b/i.test(prompt);
      const label = /\blabel\b/i.test(prompt);
      const undrawn = /\bundrawn\b/i.test(prompt);
      if (asks && messages.at(-1)?.role === "tool") {
        await streamText(res, id("msg"), ["That is settled, so the form takes a press again."]);
        emit3(res, { type: "RUN_FINISHED", threadId, runId });
        res.end();
        return;
      }
      const said = undrawn ? "Here are three things this page cannot draw." : label ? "Here is a button whose action has no message of its own." : links ? "Here is an order, as links and as buttons that call openUrl." : formats ? "Here are a number, an amount, a day and a plural, in the page's language." : chart ? "Here is what was invoiced per month, on the Chart component." : images ? "Here are two images, one of this site's and one of another server's." : gauge ? "Here is the disk, on this page's own gauge." : "Here is a small A2UI form.";
      await streamText(res, id("msg"), [said]);
      const messageId = id("a2ui-surface");
      const operations = undrawn ? a2uiUndrawn(postedCatalogId(input.context)) : label ? a2uiLabel(postedCatalogId(input.context)) : links ? a2uiLinks(postedCatalogId(input.context)) : formats ? a2uiFormats(postedCatalogId(input.context)) : chart ? chartSurface(id("year"), postedCatalogId(input.context)) : images ? a2uiImages(postedCatalogId(input.context), host) : gauge ? a2uiGauge(input.context) : a2uiSurface(/\bbasic\b/i.test(prompt) ? BASIC_CATALOG_ID : postedCatalogId(input.context));
      if (slow || silent) {
        const call = id("call");
        await sleep3(400);
        if (silent) {
          await sleep3(35e3);
        }
        await streamSlowCall(res, call, "render_a2ui", { a2ui_operations: operations }, slow ? 8e3 : 800);
        await sleep3(1e3);
        emitToolResult(res, call, "The form is drawn.");
        await sleep3(1500);
      }
      drew(messageId, operations, chart ? "months" : gauge || images || formats || links || label || undrawn ? null : "release");
      emit3(res, {
        type: "ACTIVITY_SNAPSHOT",
        messageId,
        activityType: "a2ui-surface",
        replace: true,
        content: { a2ui_operations: operations }
      });
      if (slow || silent) {
        await sleep3(2e3);
      }
      if (busy) {
        const words = "The answer goes on for eight seconds, and until it ends the button takes no press.".split(" ");
        emit3(res, { type: "TEXT_MESSAGE_START", messageId: `${messageId}-after`, role: "assistant" });
        for (const word of words) {
          emit3(res, { type: "TEXT_MESSAGE_CONTENT", messageId: `${messageId}-after`, delta: `${word} ` });
          await sleep3(8e3 / words.length);
        }
        emit3(res, { type: "TEXT_MESSAGE_END", messageId: `${messageId}-after` });
      }
      if (asks) {
        emitToolCall(res, id("call"), "click_save", {}, id("msg"));
      }
      emit3(res, { type: "RUN_FINISHED", threadId, runId });
      res.end();
      return;
    }
    if (/\brelease form\b/i.test(prompt)) {
      const surface = id("m");
      emit3(res, { type: "ACTIVITY_SNAPSHOT", messageId: surface, activityType: "release_form", content: { step: "Step 1 of 2: name the release" } });
      await streamText(res, id("msg"), ["Type a name; the form is redrawn in five seconds."]);
      await sleep3(5e3);
      emit3(res, { type: "ACTIVITY_SNAPSHOT", messageId: surface, activityType: "release_form", replace: true, content: { step: "Step 2 of 2: submit it" } });
      emit3(res, { type: "RUN_FINISHED", threadId, runId });
      res.end();
      return;
    }
    const resume = Array.isArray(input.resume) ? input.resume : [];
    const isFollowUp = messages.at(-1)?.role === "tool";
    const guideTurn = resume.length === 0 ? /\bread a guide and use a skill\b/i.test(prompt) ? { offered: ["refund-policy"], loads: ["refund-policy", "summarise"] } : /\bload the refund guide again\b/i.test(prompt) ? { offered: null, loads: ["refund-policy"] } : /\buse a skill from an older server\b/i.test(prompt) ? { offered: null, loads: ["refund-policy", "summarise"] } : null : null;
    if (guideTurn !== null) {
      if (guideTurn.offered !== null) {
        emit3(res, { type: "CUSTOM", name: "ag_ui.guides_offered", value: { names: guideTurn.offered } });
      }
      const parent = id("msg");
      for (const name of guideTurn.loads) {
        const call = id("call");
        emit3(res, { type: "TOOL_CALL_START", toolCallId: call, toolCallName: "load_capability", parentMessageId: parent });
        emit3(res, { type: "TOOL_CALL_ARGS", toolCallId: call, delta: JSON.stringify({ id: name }) });
        emit3(res, { type: "TOOL_CALL_END", toolCallId: call });
        emit3(res, { type: "TOOL_CALL_RESULT", messageId: id("msg"), toolCallId: call, content: `Loaded ${name}.`, role: "tool" });
      }
      await streamText(res, id("msg"), ["Refunds ", "take ", "five ", "working ", "days."]);
      emit3(res, { type: "RUN_FINISHED", threadId, runId });
      res.end();
      return;
    }
    if (resume.length === 0 && /\bwork with an unconnected connector\b/i.test(prompt)) {
      emit3(res, {
        type: "CUSTOM",
        name: "ag_ui.connectors_need_connect",
        value: {
          connectors: [
            { id: "2", name: "Linear (team)", host: "mcp.linear.app", editable: false, sharedCredential: false },
            { id: "6", name: "Team drive", host: "mcp.drive.example", editable: false, sharedCredential: true }
          ]
        }
      });
      await streamText(res, id("msg"), ["I answered ", "without ", "Linear ", "or ", "the ", "team ", "drive."]);
      emit3(res, { type: "RUN_FINISHED", threadId, runId });
      res.end();
      return;
    }
    if (resume.length === 0 && /\bask about a shared connector's\b/i.test(prompt)) {
      const connector = { id: "2", name: "Linear (team)", host: "mcp.linear.app", editable: false, sharedCredential: false };
      const parent = id("msg");
      const call = id("call");
      const args = { title: "Flaky login test" };
      emit3(res, { type: "TOOL_CALL_START", toolCallId: call, toolCallName: "linear_team__create_issue", parentMessageId: parent, metadata: { connector } });
      emit3(res, { type: "TOOL_CALL_ARGS", toolCallId: call, delta: JSON.stringify(args) });
      emit3(res, { type: "TOOL_CALL_END", toolCallId: call });
      const message = `Approve linear_team__create_issue(${JSON.stringify(args)})?`;
      const interrupts = [{ id: `int-${call}`, reason: "tool_approval", toolCallId: call, message, metadata: { kind: "approval", connector } }];
      emit3(res, { type: "RUN_FINISHED", threadId, runId, outcome: { type: "interrupt", interrupts } });
      res.end();
      return;
    }
    const alwaysAsks = /\bask about a connector's call that always asks\b/i.test(prompt);
    const ended = /\bcheck with a connector's call\b/i.test(prompt);
    if (resume.length === 0 && (alwaysAsks || ended || /\b(approve|merge with) a connector's\b/i.test(prompt))) {
      const merge = alwaysAsks || /\bmerge\b/i.test(prompt);
      const tool = ended ? "get_check_runs" : merge ? "merge_pull_request" : "list_pull_requests";
      const github = CONNECTORS.find((one) => one.id === "1");
      const connector = { id: "1", name: "GitHub", host: "api.github.example", editable: true, sharedCredential: false };
      if (alwaysAsks) connector.canAlwaysAllow = false;
      const parent = id("msg");
      const call = id("call");
      const args = tool === "list_pull_requests" ? { state: "open" } : { number: 42 };
      emit3(res, { type: "TOOL_CALL_START", toolCallId: call, toolCallName: `github__${tool}`, parentMessageId: parent, metadata: { connector } });
      emit3(res, { type: "TOOL_CALL_ARGS", toolCallId: call, delta: JSON.stringify(args) });
      emit3(res, { type: "TOOL_CALL_END", toolCallId: call });
      if (github !== void 0 && alwaysAllows(github, tool)) {
        emitToolResult(res, call, ended ? "12 checks passed" : "2 open pull requests");
        await streamText(res, id("msg"), [`${ended ? "Checked" : "Listed"} without asking: you always allow it.`]);
        emit3(res, { type: "RUN_FINISHED", threadId, runId });
      } else {
        const message = `Approve github__${tool}(${JSON.stringify(args)})?`;
        const interrupts = [{ id: `int-${call}`, reason: "tool_approval", toolCallId: call, message, metadata: { kind: "approval", connector } }];
        emit3(res, { type: "RUN_FINISHED", threadId, runId, outcome: { type: "interrupt", interrupts } });
      }
      res.end();
      return;
    }
    if (resume.length > 0) {
      const approved = resume.filter(isApproval);
      for (const answer5 of resume) {
        const toolCallId = answer5.interruptId.replace("int-", "");
        if (!isApproval(answer5)) {
          emitDeniedResult(res, toolCallId, denialMessage(answer5));
          continue;
        }
        const edited = answer5.payload?.editedArgs;
        emitToolResult(
          res,
          toolCallId,
          JSON.stringify(edited === void 0 ? { created: true } : { created: true, as: edited })
        );
      }
      await streamText(res, id("msg"), [
        `Added ${approved.length} of ${resume.length}`,
        approved.length === resume.length ? " \u2014 all of them." : ", and left the rest alone."
      ]);
    } else if (aboutWidget(input.context) !== void 0) {
      const { id: widget2, title, include } = JSON.parse(aboutWidget(input.context).value);
      const what = { both: "the widget and its data", widget: "the widget alone", data: "its data alone" };
      await streamText(res, id("msg"), [
        `You are asking about **${title}** (\`${widget2}\`): ${what[include]}. `,
        "I was told only that, and none of the data."
      ]);
    } else if (/\bwhere am i\b/i.test(prompt)) {
      const context = Array.isArray(input.context) ? input.context : [];
      const entry = context.find((item) => item.description === "place");
      const page = context.some((item) => item.description === "page_map");
      const place = entry === void 0 ? null : JSON.parse(entry.value);
      const where = place === null ? "I was not told where you are" : `You are on **${place.label}**${place.detail ? ` (${place.detail})` : ""}` + (place.href ? `, at \`${place.href}\`` : "") + (place.route_id ? `, route \`${place.route_id}\`` : "");
      await streamText(res, id("msg"), [
        `${where}. `,
        page ? "I was given the page map too." : "I was not given the page map."
      ]);
    } else if (/\bmove the retro\b/i.test(prompt)) {
      const last = messages.at(-1);
      const parent = id("msg");
      if (!isFollowUp) {
        await streamText(res, parent, ["Moving the retro to Tue 10:00."]);
        emitToolCall(res, id("call"), "drag_and_drop", { from: "#pm-retro", to: "#pm-slot-taken" }, parent);
      } else if (String(last.content).includes('"dragged"')) {
        await streamText(res, parent, ["Checking what the page made of it."]);
        emitToolCall(res, id("call"), "read_page", {}, parent);
      } else {
        const alerts = JSON.parse(String(last.content)).alerts ?? [];
        await streamText(res, parent, [
          alerts.length === 0 ? "The page shows no alert, so the move stood." : `The page refused it: "${alerts[0].text}"`
        ]);
      }
    } else if (/\bwhat is on this page\b/i.test(prompt) && !isFollowUp) {
      const context = Array.isArray(input.context) ? input.context : [];
      const entry = context.find((item) => item.description === "page_map");
      const map = entry === void 0 ? {} : JSON.parse(entry.value);
      const kinds = Object.entries(map).filter(([kind]) => kind !== "truncated").map(([kind, list2]) => `${list2.length} ${kind}`);
      const labels = (map.fields ?? []).map((field) => `${field.label ?? field.name} (${field.type})`);
      await streamText(res, id("msg"), [
        entry === void 0 ? "I was not given the page map. " : `I see ${kinds.join(", ")}. `,
        labels.length > 0 ? `The fields are ${labels.join(", ")}.` : ""
      ]);
    } else if (/\bpoint at (deep )?save\b/i.test(prompt) && !isFollowUp) {
      const deep = /\bdeep\b/i.test(prompt);
      const context = Array.isArray(input.context) ? input.context : [];
      const entry = context.find((item) => item.description === "page_map");
      const buttons = entry === void 0 ? [] : JSON.parse(entry.value).buttons ?? [];
      const button2 = buttons.find((item) => item.name === (deep ? "Deep save" : "Save"));
      const parent = id("msg");
      if (button2 === void 0) {
        await streamText(res, parent, ["The page map lists no such button."]);
      } else {
        await streamText(res, parent, [`Scrolling to \`${button2.handle}\`.`]);
        emitToolCall(res, id("call"), "scroll_to", { target: button2.handle }, parent);
      }
    } else if (mentions !== void 0 || /@Ana\b/.test(prompt)) {
      const named = (mentions ?? []).map(({ kind, id: named2 }) => `\`${kind} ${named2}\``);
      await streamText(res, id("msg"), [
        named.length === 0 ? "The message carried no `metadata.mentions`." : `\`metadata.mentions\` named ${named.join(" and ")}.`
      ]);
    } else if (/\bshow context\b/i.test(prompt)) {
      const context = Array.isArray(input.context) ? input.context : [];
      const clip = (text5) => text5.length > 48 ? `${text5.slice(0, 48)}\u2026` : text5;
      const lines = context.map((item) => `- **${clip(item.description)}**: \`${clip(String(item.value))}\``);
      await streamText(res, id("msg"), [
        `This run carried ${context.length} context entries:

`,
        lines.length === 0 ? "(none)" : lines.join("\n")
      ]);
    } else if (/\breason\b/i.test(prompt)) {
      await streamReasoning(res, id("reasoning"), [
        "A short answer would do, ",
        "but a heading, a list and some code ",
        "show more of the renderer."
      ]);
      await streamText(res, id("msg"), [
        "### Release checklist\n\n",
        "1. Bump the version in `src/version.ts`\n",
        "2. Fill the **CHANGELOG** section\n",
        "3. Open the PR\n\n",
        "> Merging to main publishes it.\n\n",
        "```bash\nmake release-bump VERSION=0.6.0\n```\n"
      ]);
    } else if (/\becho\b/i.test(prompt)) {
      await sleep3(1200);
      if (/\bnote\b/i.test(prompt)) {
        emit3(res, {
          type: "ACTIVITY_SNAPSHOT",
          messageId: id("note"),
          activityType: "note",
          content: { text: prompt }
        });
      }
      await streamText(res, id("msg"), ["You said: ", ...prompt.split(/\s+/).map((w) => `${w} `)]);
    } else if (/\bweekly routine\b/i.test(prompt)) {
      const call = id("call");
      const args = { prompt: "Summarise the week's open pull requests.", schedule: "0 9 * * 1" };
      emitToolCall(res, call, "create_routine", args, id("msg"));
      const message = [
        "Create this routine?",
        `Prompt: ${args.prompt}`,
        "Schedule: Mondays at 09:00",
        `Report: https://example.com/${"weekly-pull-request-summary-".repeat(4)}latest`
      ].join("\n");
      const interrupts = [{ id: `int-${call}`, reason: "tool_call", toolCallId: call, message }];
      emit3(res, { type: "RUN_FINISHED", threadId, runId, outcome: { type: "interrupt", interrupts } });
      res.end();
      return;
    } else if (/\bodd note\b/i.test(prompt)) {
      const call = id("call");
      const args = { user_id: 41, userId: 42, "": "a key with no name", ...UNSEEN_NOTE };
      emitToolCall(res, call, "send_note", args, id("msg"));
      const interrupts = [{ id: `int-${call}`, reason: "tool_call", toolCallId: call, message: "Send this note?" }];
      emit3(res, { type: "RUN_FINISHED", threadId, runId, outcome: { type: "interrupt", interrupts } });
      res.end();
      return;
    } else if (/\bpublish the digest\b/i.test(prompt)) {
      if (isFollowUp) {
        await streamText(res, id("msg"), ["The digest question is answered."]);
      } else {
        emitToolCall(
          res,
          id("call"),
          "publish_digest",
          {
            send_on: "2026-08-14",
            articles_until: "2026-08-13T17:59:59",
            audience: "team",
            filter: { tag: "release", authors: ["Ana", "Rui"] },
            article_ids: [12, 15],
            open_rate_goal: 0.425,
            min_reading_score: 4e-3,
            intro_note: "",
            excluded_tags: [],
            overrides: {},
            ...UNSEEN_NOTE,
            request_id: "req-90"
          },
          id("msg")
        );
      }
    } else if (/\bimport\b/i.test(prompt)) {
      const parent = id("msg");
      await streamText(res, parent, ["Three rows \u2014 ", "each needs your approval."]);
      const rows3 = [
        { title: "Design sync", day: "2026-08-14", start_hour: 14, calendar: "team", remind: true, request_id: "req-81", note: "pay\x7F100" },
        { title: "Retro", day: "2026-08-15", start_hour: 10, calendar: "team", remind: false, request_id: "req-82" },
        { title: "One-on-one", day: "2026-08-15", start_hour: 16, calendar: "personal", remind: true, request_id: "req-83" }
      ];
      const interrupts = rows3.map((row2) => {
        const callId = id("call");
        emitToolCall(res, callId, "create_event", row2, parent);
        return {
          id: `int-${callId}`,
          reason: "tool_call",
          toolCallId: callId,
          message: `Approve create_event(${JSON.stringify(row2)})?`,
          metadata: { "x-confirm": "Add this event to the board?" }
        };
      });
      emit3(res, {
        type: "RUN_FINISHED",
        threadId,
        runId,
        outcome: { type: "interrupt", interrupts }
      });
      res.end();
      return;
    } else if (/\bdelegate\b/i.test(prompt) || /\bsub-?agent\b/i.test(prompt)) {
      const parent = id("msg");
      await streamText(res, parent, ["Handing this to two sub-agents."]);
      const progress = (value) => emit3(res, { type: "CUSTOM", name: "ag_ui.subagent", value });
      const opened = (call, name) => emit3(res, {
        type: "SUBAGENT_STARTED",
        subagentRunId: `subagent-${call}`,
        name,
        parentToolCallId: call
      });
      const closed = (call) => emit3(res, { type: "SUBAGENT_FINISHED", subagentRunId: `subagent-${call}` });
      const errored = (call, message) => emit3(res, { type: "SUBAGENT_ERROR", subagentRunId: `subagent-${call}`, message });
      const first = id("call");
      emitToolCall(res, first, "delegate_task", {
        agent_name: "researcher",
        task: "Find settlement passages."
      });
      opened(first, "researcher");
      for (const [step3, outcome] of [
        ["sub-1", true],
        ["sub-2", false],
        ["sub-3", true]
      ]) {
        await sleep3(700);
        progress({
          delegationId: first,
          agent: "researcher",
          phase: "tool_call",
          status: "researcher: calling lookup_docs",
          tool: { toolCallId: step3, name: "lookup_docs", ok: null }
        });
        await sleep3(900);
        progress({
          delegationId: first,
          agent: "researcher",
          phase: "tool_result",
          status: `researcher: lookup_docs ${outcome ? "returned" : "failed"}`,
          tool: { toolCallId: step3, name: "lookup_docs", ok: outcome }
        });
      }
      await sleep3(600);
      closed(first);
      emitToolResult(res, first, "Three passages mention settlement.");
      const second = id("call");
      emitToolCall(res, second, "delegate_task", {
        agent_name: "auditor",
        task: "Check them against the ledger."
      });
      opened(second, "auditor");
      await sleep3(900);
      errored(second, "auditor failed");
      emitToolResult(
        res,
        second,
        "Sub-agent 'auditor' failed: the auditor model went away"
      );
      await streamText(res, id("msg"), [
        "The handbook mentions settlement three times; ",
        "the ledger check did not run."
      ]);
    } else if (/\bmanage a task\b/i.test(prompt)) {
      await streamText(res, id("msg"), ["Running three tasks in the background."]);
      const step3 = (call, agent, phase, status, task2, tool = null) => emit3(res, {
        type: "CUSTOM",
        name: "ag_ui.subagent",
        value: { delegationId: call, agent, phase, status, tool, task: task2 }
      });
      const task = async (agent, work) => {
        const call = id("call");
        const taskId = id("task");
        emitToolCall(res, call, "delegate_task", { agent_name: agent, task: work, background: true });
        emit3(res, {
          type: "SUBAGENT_STARTED",
          subagentRunId: `subagent-${call}`,
          name: agent,
          parentToolCallId: call
        });
        step3(call, agent, "backgrounded", `${agent}: moved to the background`, {
          taskId,
          reason: "requested"
        });
        emitToolResult(res, call, `Task ${taskId} is running in the background.`);
        await sleep3(500);
        step3(call, agent, "tool_call", `${agent}: calling read_handbook`, null, {
          toolCallId: `${call}-sub-1`,
          name: "read_handbook",
          ok: null
        });
        return { call, taskId };
      };
      const researcher = await task("researcher", "Find the settlement passages.");
      const auditor = await task("auditor", "Check them against the ledger.");
      const archivist = await task("archivist", "Index every passage.");
      await sleep3(900);
      step3(researcher.call, "researcher", "steered", "researcher: steered", {
        taskId: researcher.taskId
      });
      step3(auditor.call, "auditor", "retried", "auditor: retrying, attempt 2", {
        taskId: auditor.taskId,
        attempt: 2
      });
      await sleep3(900);
      step3(researcher.call, "researcher", "question", "researcher: asked a question", {
        taskId: researcher.taskId,
        questionId: "q-1"
      });
      step3(auditor.call, "auditor", "cancel_requested", "auditor: cancellation requested", {
        taskId: auditor.taskId,
        forced: true
      });
      await sleep3(1800);
      emit3(res, {
        type: "SUBAGENT_ERROR",
        subagentRunId: `subagent-${auditor.call}`,
        message: "auditor was cancelled",
        code: "cancelled"
      });
      step3(researcher.call, "researcher", "answered", "researcher: question answered", {
        taskId: researcher.taskId,
        questionId: "q-1"
      });
      await sleep3(900);
      step3(researcher.call, "researcher", "tool_result", "researcher: read_handbook returned", null, {
        toolCallId: `${researcher.call}-sub-1`,
        name: "read_handbook",
        ok: true
      });
      emit3(res, { type: "SUBAGENT_FINISHED", subagentRunId: `subagent-${researcher.call}` });
      await streamText(res, id("msg"), ["The researcher is done; the archivist is still indexing."]);
      emit3(res, {
        type: "SUBAGENT_ERROR",
        subagentRunId: `subagent-${archivist.call}`,
        message: "the sub-agent was still running when the run ended",
        code: "unfinished"
      });
    } else if (/\bchart\b/i.test(prompt) && !isFollowUp) {
      const parent = id("msg");
      const labels = ["Mon", "Tue", "Wed", "Thu", "Fri"];
      const series = [
        { label: "new", points: [12, 19, 9, 24, 17] },
        { label: "returning", points: [5, 7, 11, 6, 14] }
      ];
      await streamText(res, parent, ["The agent asks the page to draw it:"]);
      const callId = id("call");
      emitToolCall(res, callId, "render_chart", { kind: "bar", title: "Weekly signups", labels, series }, parent);
      await sleep3(500);
      emitToolResult(res, callId, "chart rendered");
      await streamText(res, id("msg"), ["And the server pushes one, then revises it live:"]);
      const live3 = id("m");
      emit3(res, {
        type: "ACTIVITY_SNAPSHOT",
        messageId: live3,
        activityType: "chart",
        content: { kind: "line", title: "Signups (live)", labels, series }
      });
      for (const kind of ["scatter", "stacked"]) {
        await sleep3(900);
        emit3(res, {
          type: "ACTIVITY_SNAPSHOT",
          messageId: live3,
          activityType: "chart",
          replace: true,
          content: { kind, title: `Signups (live, ${kind})`, labels, series }
        });
      }
      await sleep3(700);
      emit3(res, {
        type: "ACTIVITY_SNAPSHOT",
        messageId: id("m"),
        activityType: "chart",
        content: { kind: "pie", title: "Share by day", labels, series: [series[0]] }
      });
      await streamText(res, id("msg"), [
        "The line, scatter and stacked views are one chart redrawn in place. ",
        "I can only discuss the first \u2014 the pushed ones never reached me."
      ]);
    } else if (isFollowUp && /\bfail|error|break\b/i.test(prompt)) {
      await streamText(res, id("msg"), ["It failed, so I stopped there."]);
    } else if (isFollowUp) {
      await streamText(res, id("msg"), ["Done \u2014 ", "the article ", "is filled in ", "and saved. \u2705"]);
      emit3(res, {
        type: "ACTIVITY_SNAPSHOT",
        messageId: id("suggestions"),
        activityType: "suggestions",
        replace: true,
        content: {
          prompts: [
            "Publish it now",
            "Change the slug",
            "Show me what changed"
          ]
        }
      });
    } else if (prompt === "/create-skill") {
      if (!EDITOR_SKILLS.some((skill) => skill.name === "standup-notes")) {
        editorSkill(
          {
            name: "standup-notes",
            description: "Turn yesterday's tickets into three standup lines.",
            body: "List what closed yesterday, what is open today, and anything blocked.",
            userInvocable: true,
            modelInvocable: true
          },
          "shared"
        );
      }
      await streamText(res, id("msg"), [
        "Saved a skill, **/standup-notes**. ",
        "Type / to find it, or open Manage skills to change it."
      ]);
      emit3(res, { type: "CUSTOM", name: "ag_ui.skills_changed", value: { name: "standup-notes" } });
    } else if (prompt.startsWith("/")) {
      await streamText(res, id("msg"), [
        `Resolved **${prompt}** server-side. `,
        "The browser only ever sent the token \u2014 ",
        "the prompt behind it lives here."
      ]);
    } else if (/\bcite\b/i.test(prompt)) {
      const messageId = id("msg");
      const text5 = "The sky is blue [1], and grass is green.";
      emit3(res, { type: "TEXT_MESSAGE_START", messageId, role: "assistant" });
      emit3(res, { type: "TEXT_MESSAGE_CONTENT", messageId, delta: text5 });
      const sky = { kind: "web", url: "https://example.com/sky", title: "Why the sky is blue", excerpts: ["Shorter wavelengths scatter more."] };
      const notes = { kind: "document", document_id: "field-notes", title: "Field notes", excerpts: [] };
      const citations = [
        { sources: [sky], anchor: { kind: "content", start: 4, end: 15 } },
        { sources: [notes], anchor: { kind: "marker", start: 16, end: 19 } },
        { sources: [sky, notes], anchor: null }
      ];
      emit3(res, { type: "TEXT_MESSAGE_END", messageId, metadata: { citations } });
    } else if (/\bfallback model\b/i.test(prompt)) {
      const messageId = id("msg");
      emit3(res, { type: "TEXT_MESSAGE_START", messageId, role: "assistant" });
      emit3(res, { type: "TEXT_MESSAGE_CONTENT", messageId, delta: "The primary model was down, so the spare answered." });
      emit3(res, { type: "TEXT_MESSAGE_END", messageId, metadata: { model_id: "anthropic:claude-sonnet-4-5", model_fallback: true } });
    } else if (/\bbuilt-in activit/i.test(prompt)) {
      const parent = id("msg");
      const callId = id("call");
      emitToolCall(res, callId, "show_sales_app", { week: "current" }, parent);
      emit3(res, { type: "ACTIVITY_SNAPSHOT", messageId: id("m"), activityType: "pydantic_ai_capability_load_delta", content: { loaded: ["sales_reports"], tool_call_id: null } });
      emit3(res, { type: "ACTIVITY_SNAPSHOT", messageId: id("m"), activityType: "pydantic_ai_tool_availability_delta", content: { added: ["compare_weeks"], tool_call_id: null } });
      emit3(res, { type: "ACTIVITY_SNAPSHOT", messageId: id("m"), activityType: "pydantic_ai_model_settings_delta", content: { settings: { thinking: "high" }, top_level: false } });
      await sleep3(500);
      emitToolResult(res, callId, "12 orders this week");
      emit3(res, {
        type: "ACTIVITY_SNAPSHOT",
        messageId: id("m"),
        activityType: "mcp-apps",
        content: { resourceUri: "ui://sales/week.html", toolInput: { week: "current" }, result: { content: [{ type: "text", text: "12 orders this week" }] }, serverId: "sales", serverHash: "sales" }
      });
      await sleep3(500);
      emit3(res, {
        type: "ACTIVITY_SNAPSHOT",
        messageId: id("m"),
        activityType: "pydantic_ai_enqueued_messages",
        content: { messages: [{ id: id("u"), role: "user", content: "Compare with <b>last</b> week, and keep it short" }] }
      });
      emit3(res, { type: "ACTIVITY_SNAPSHOT", messageId: id("m"), activityType: "pydantic_ai_compaction", content: { content: "Earlier turns, summarised." } });
      await streamText(res, id("msg"), ["Twelve orders this week, ", "the same as last week."]);
    } else if (/\bhand on a picture\b/i.test(prompt)) {
      emit3(res, {
        type: "ACTIVITY_SNAPSHOT",
        messageId: id("m"),
        activityType: "pydantic_ai_enqueued_messages",
        content: {
          messages: [
            { id: id("m"), role: "activity", ...MODEL_PICTURE },
            { id: id("m"), role: "activity", ...MODEL_FILES[0] },
            { id: id("u"), role: "user", content: "Use that picture in the summary" }
          ]
        }
      });
      await streamText(res, id("msg"), ["The summary now opens ", "with the lake."]);
    } else if (/\bhand on an answer\b/i.test(prompt)) {
      const answer5 = [
        "**Orders are up 4%** on last week. See [the report](https://example.com/orders).",
        "| Region | Orders |\n| --- | --- |\n| North | 12 |\n| South | 9 |",
        "```sql\nselect region, count(*) from orders group by region\n```",
        `![A chart](${MODEL_PICTURE.content.url})`,
        `<img src="data:image/png,broken" onerror="alert('ran')"><script>alert("ran")<\/script>`
      ].join("\n\n");
      emit3(res, {
        type: "ACTIVITY_SNAPSHOT",
        messageId: id("m"),
        activityType: "pydantic_ai_enqueued_messages",
        content: {
          messages: [
            { id: id("m"), role: "assistant", content: answer5 },
            { id: id("m"), role: "activity", ...MODEL_PICTURE },
            { id: id("u"), role: "user", content: "Use <b>that</b> in the summary" }
          ]
        }
      });
      await streamText(res, id("msg"), ["The summary now opens ", "with the 4% rise."]);
    } else if (/\bmodel's picture\b/i.test(prompt)) {
      await streamText(res, id("msg"), ["Here is the lake at ", "sunset."]);
      emit3(res, { type: "ACTIVITY_SNAPSHOT", messageId: id("m"), ...MODEL_PICTURE });
    } else if (/\bmodel's files\b/i.test(prompt)) {
      await streamText(res, id("msg"), ["Here is everything ", "I made."]);
      for (const made2 of MODEL_FILES) {
        emit3(res, { type: "ACTIVITY_SNAPSHOT", messageId: id("m"), ...made2 });
      }
    } else if (/\bask\b/i.test(prompt)) {
      const parent = id("msg");
      await streamText(res, parent, ["Before I continue \u2014"]);
      emitToolCall(
        res,
        id("call"),
        "ask_user",
        {
          question: "Which status should the article go out with?",
          options: ["draft", "published"],
          allowCustom: true
        },
        parent
      );
    } else if (/\bfail|error|break\b/i.test(prompt)) {
      const parent = id("msg");
      await streamText(res, parent, ["Trying the flaky one\u2026"]);
      emitToolCall(res, id("call"), "break_something", {}, parent);
    } else if (/\bsearch orders\b/i.test(prompt)) {
      const parent = id("msg");
      await streamText(res, parent, ["Looking those up\u2026"]);
      const calls2 = [
        ["search_orders", { query: "acme", status: "late", since: "2026-11-01", trace_id: "req-81f2" }],
        ["search_orders", { query: "globex" }],
        ["tag_record", { record: "order-17", tags: ["urgent", "vip"] }]
      ];
      for (const [name, args] of calls2) {
        const call = id("call");
        emitToolCall(res, call, name, args, parent);
        await sleep3(400);
        emitToolResult(res, call, JSON.stringify({ ok: true }));
      }
      await streamText(res, id("msg"), ["Done."]);
    } else if (/\b(register|fetch) the acme group\b/i.test(prompt)) {
      const group = {
        name: "Acme",
        address: { address_1: "1 Main Street, second courtyard", city: "Lyon", state: "ARA", zip_code: "69001", trace_id: "t-81f2" },
        loan: {},
        tags: ["new customer", "call back"],
        companies: [
          {
            role: "own",
            name: "Acme Holding",
            since: "2024-03-01",
            members: [
              { email: "ana@acme.example", first_name: "Ana", last_name: "Roy", phones: { work: "+33 4 00 00 00 00" } },
              { email: "bo@acme.example", first_name: "Bo", last_name: "Lind" }
            ]
          },
          { role: "gua", name: "Acme Finance", since: "2025-11-15", members: [] }
        ]
      };
      const parent = id("msg");
      const call = id("call");
      if (/\bregister\b/i.test(prompt)) {
        const asked = { ...group, late_fee_rate: 4e-3, notes: "", guarantees: [] };
        emitToolCall(res, call, "register_group", asked, parent);
        const interrupts = [{ id: `int-${call}`, reason: "tool_call", toolCallId: call, message: "Register this group?" }];
        emit3(res, { type: "RUN_FINISHED", threadId, runId, outcome: { type: "interrupt", interrupts } });
        res.end();
        return;
      }
      emitToolCall(res, call, "fetch_group", { name: "Acme" }, parent);
      await sleep3(400);
      emitToolResult(res, call, JSON.stringify(group));
      await streamText(res, id("msg"), ["That is what we hold on Acme."]);
    } else if (/\barchive the customer\b/i.test(prompt)) {
      if (isFollowUp) {
        await streamText(res, id("msg"), ["The question about the customer is answered."]);
      } else {
        const asked = { customer: "Acme", reason: "No orders since 2024", erase_orders: true };
        emitToolCall(res, id("call"), "archive_customer", asked, id("msg"));
      }
    } else if (/\b(pay the invoice|send the parcels|file the endless folder)\b/i.test(prompt)) {
      const parcels = [
        { to: "Lyon", weight: 2.5, insured_for: 400 },
        { to: "Porto", weight: 1, insured_for: 0 },
        { to: "Graz", weight: 12 }
      ];
      const endless = Array.from({ length: 520 }).reduce((inside) => ({ folder: inside }), { delete_all: true });
      const [name, asked, message] = /\bpay\b/i.test(prompt) ? [
        "pay_invoice",
        { supplier: "Northwind", amount: 1249.5, due: "2027-02-01", pay_from: "reserve account" },
        "Pay this invoice?"
      ] : /\bparcels\b/i.test(prompt) ? ["send_parcels", { carrier: "DHL", request_id: "req-17", parcels }, "Send these parcels?"] : ["file_folder", endless, "File this folder?"];
      const call = id("call");
      emitToolCall(res, call, name, asked, id("msg"));
      const interrupts = [{ id: `int-${call}`, reason: "tool_call", toolCallId: call, message }];
      emit3(res, { type: "RUN_FINISHED", threadId, runId, outcome: { type: "interrupt", interrupts } });
      res.end();
      return;
    } else if (/\b(reprice the stores|apply the new prices|file the deep folder)\b/i.test(prompt)) {
      const price = (amount, from) => ({ amount, currency: "EUR", valid: { from, until: null } });
      const deep = {
        change: {
          reason: "Spring prices",
          regions: [
            {
              name: "Auvergne",
              stores: [
                {
                  city: "Lyon",
                  shelves: [
                    { code: "A-1", price: price(12.495, "2027-03-01") },
                    { code: "A-2", price: price(4e-3, "2027-03-15") }
                  ]
                }
              ]
            }
          ]
        },
        closed_hours: [[[["08:00", "09:30"], ["12:00", "13:00"]], [["18:00", "19:00"]]]]
      };
      const call = id("call");
      if (/\bapply\b/i.test(prompt)) {
        if (isFollowUp) {
          await streamText(res, id("msg"), ["The question about the prices is answered."]);
        } else {
          emitToolCall(res, call, "apply_prices", deep, id("msg"));
        }
      } else {
        const folder = Array.from({ length: 24 }).reduce((inside) => ({ folder: inside }), { delete_all: true });
        const reprices = /\breprice\b/i.test(prompt);
        const [name, asked, message] = reprices ? ["reprice_stores", deep, "Change these prices?"] : ["file_folder", folder, "File this folder?"];
        emitToolCall(res, call, name, asked, id("msg"));
        const interrupts = [{ id: `int-${call}`, reason: "tool_call", toolCallId: call, message }];
        emit3(res, { type: "RUN_FINISHED", threadId, runId, outcome: { type: "interrupt", interrupts } });
        res.end();
        return;
      }
    } else if (/\bmerge the two users\b/i.test(prompt)) {
      const parent = id("msg");
      const call = id("call");
      const asked = { user_id: 41, userId: 42, "": "no name", reason: "One person, two accounts" };
      emitToolCall(res, call, "merge_users", { ...asked, owner: { user_id: 7, userId: 8 } }, parent);
      const interrupts = [{ id: `int-${call}`, reason: "tool_call", toolCallId: call, message: "Merge these users?" }];
      emit3(res, { type: "RUN_FINISHED", threadId, runId, outcome: { type: "interrupt", interrupts } });
      res.end();
      return;
    } else if (/\blist invoices\b/i.test(prompt)) {
      const parent = id("msg");
      await streamText(res, parent, ["Fetching the open invoices\u2026"]);
      const call = id("call");
      emitToolCall(res, call, "list_invoices", {}, parent);
      await sleep3(400);
      emitToolResult(
        res,
        call,
        JSON.stringify({
          items: [
            { id: 4101, number: "INV-1042", due_at: "15 Dec 2026 09:00", customer: "Acme", total: "1,250.00 EUR" },
            { id: 4102, number: "INV-1043", due_at: "20 Dec 2026 09:00", customer: "Globex", total: "480.00 EUR" },
            { id: 4103, number: "INV-1044", due_at: "05 Jan 2027 09:00", customer: "Initech", total: "92.10 EUR" }
          ],
          page: 1,
          totalPages: 1,
          hasNext: false
        })
      );
      await streamText(res, id("msg"), ["Three are open."]);
    } else if (/\bthink silently\b/i.test(prompt)) {
      const reasoning = id("reasoning");
      emit3(res, { type: "REASONING_START", messageId: reasoning });
      await sleep3(2300);
      emit3(res, { type: "REASONING_END", messageId: reasoning });
      await streamText(res, id("msg"), ["Thought it over ", "without a word."]);
    } else if (/\blook up an invoice\b/i.test(prompt)) {
      const parent = id("msg");
      const lookup = id("call");
      const tags = id("call");
      emitToolCall(res, lookup, "find_invoice", { invoice_id: "INV-2041", include_lines: true, note: null }, parent);
      emitToolCall(res, tags, "list_invoice_tags", { invoice_id: "INV-2041" }, parent);
      await sleep3(500);
      emitToolResult(
        res,
        lookup,
        JSON.stringify({
          invoice_id: "INV-2041",
          customer: "Acme Ltd",
          total: "1,240.00 EUR",
          paid: false,
          vat_rate: 0.2125,
          days_overdue: 3,
          due_date: "2026-12-31",
          lines: [{ sku: "A-1" }, { sku: "B-2" }, { sku: "C-3" }],
          billing: { city: "Rotterdam", country: "NL" },
          notes: ""
        })
      );
      emitToolResult(res, tags, JSON.stringify(["urgent", "q4"]));
      await streamText(res, id("msg"), ["INV-2041 is open, due on 31 December."]);
    } else if (/\bping\b/i.test(prompt)) {
      const parent = id("msg");
      const call = id("call");
      emitToolCall(res, call, "ping", {}, parent);
      await sleep3(600);
      emitToolResult(res, call, "");
      await streamText(res, id("msg"), ["Pinged."]);
    } else if (!/\b(article|form|fill|save|summari[sz]e)/i.test(prompt)) {
      await streamText(res, id("msg"), [
        "I am the demo's scripted agent, so I answer a few phrases. ",
        "Each scenario's **Try** buttons send them; the full list is on the demo's start page."
      ]);
    } else {
      await streamReasoning(res, id("reasoning"), [
        "The user wants the article filled. ",
        "I'll set the title and slug, ",
        "publish it, mark it featured, ",
        "then save."
      ]);
      const parent = id("msg");
      await streamText(res, parent, ["On it \u2014 ", "filling in ", "the article form ", "now."]);
      emitToolCall(res, id("call"), "fill_field", { field: "title", value: "Hello, AG-UI" }, parent);
      emitToolCall(res, id("call"), "fill_field", { field: "slug", value: "hello-ag-ui" }, parent);
      emitToolCall(res, id("call"), "select_option", { field: "status", value: "published" }, parent);
      emitToolCall(res, id("call"), "toggle_checkbox", { field: "featured", value: true }, parent);
      emitToolCall(res, id("call"), "click_save", {}, parent);
    }
    emit3(res, {
      type: "RUN_FINISHED",
      threadId,
      runId,
      usage: [{ provider: "demo", model: "mock", inputTokens: 1234, outputTokens: 567 }]
    });
    res.end();
  }
  var BASIC_CATALOG_ID = "https://raw.githubusercontent.com/Artui/agents-web-components/main/a2ui/v1/catalog.json";
  function aboutWidget(context) {
    return (context ?? []).find((entry) => entry.description === "widget");
  }
  function postedCatalogId(context) {
    const posted = (context ?? []).find((entry) => entry.description.startsWith("A2UI Component Schema"));
    return posted === void 0 ? "unknown" : JSON.parse(posted.value).catalogId;
  }
  function a2uiGauge(context) {
    const surfaceId = id("disk");
    const components = [
      { id: "root", component: "Card", child: "body" },
      { id: "body", component: "Column", children: ["title", "gauge", "used"] },
      { id: "title", component: "Text", text: "Storage", variant: "body" },
      {
        id: "gauge",
        component: "Gauge",
        label: "Disk",
        value: { "@path": "/disk/used" },
        max: 500,
        action: {
          event: { name: "inspect_disk", userMessage: "Inspect the disk", context: { used: { "@path": "/disk/used" } } }
        }
      },
      { id: "used", component: "TextField", label: "Used", value: { "@path": "/disk/used" } }
    ];
    return [
      { version: "1.0", createSurface: { surfaceId, catalogId: postedCatalogId(context) } },
      { version: "1.0", updateComponents: { surfaceId, components } },
      { version: "1.0", updateDataModel: { surfaceId, path: "/", value: { disk: { used: "320" } } } }
    ];
  }
  function a2uiFormats(catalogId) {
    const surfaceId = id("formats");
    const call = (name, args) => ({ "@call": name, args });
    const lines = [
      ["number", call("formatNumber", { value: 1234.5 })],
      ["amount", call("formatCurrency", { value: 1234.5, currency: "EUR" })],
      ["day", call("formatDate", { value: "2026-12-01", format: "EEEE, d MMMM y" })],
      ["plural", call("pluralize", { value: 0, one: "0: the form for one", other: "0: the form for many" })]
    ];
    const components = [
      { id: "root", component: "Card", child: "body" },
      { id: "body", component: "Column", children: lines.map(([line]) => line) },
      ...lines.map(([line, text5]) => ({ id: line, component: "Text", text: text5 }))
    ];
    return [{ version: "1.0", createSurface: { surfaceId, catalogId, components } }];
  }
  function a2uiLinks(catalogId) {
    const surfaceId = id("links");
    const [own, other] = [`${DEMO_BASE}/orders/42`, "https://docs.ag-ui.com/"];
    const button2 = (name, label, url) => [
      { id: name, component: "Button", child: `${name}-label`, action: { functionCall: { "@call": "openUrl", args: { url } } } },
      { id: `${name}-label`, component: "Text", text: label }
    ];
    const components = [
      { id: "root", component: "Card", child: "body" },
      { id: "body", component: "Column", children: ["text", "buttons"] },
      { id: "text", component: "Text", text: `See [order 42](${own}), and [the AG-UI docs](${other}).` },
      { id: "buttons", component: "Row", children: ["own", "other"] },
      ...button2("own", "Open the order", own),
      ...button2("other", "Open the docs", other)
    ];
    return [{ version: "1.0", createSurface: { surfaceId, catalogId, components } }];
  }
  function a2uiLabel(catalogId) {
    const surfaceId = id("label");
    const components = [
      { id: "root", component: "Button", child: "approve-label", variant: "primary", action: { event: { name: "approve_release" } } },
      { id: "approve-label", component: "Text", text: "Approve the release" }
    ];
    return [{ version: "1.0", createSurface: { surfaceId, catalogId, components } }];
  }
  function a2uiUndrawn(catalogId) {
    const components = [
      { id: "root", component: "Column", children: ["dial", "loop"] },
      { id: "dial", component: "Dial" },
      { id: "loop", component: "Card", child: "loop" }
    ];
    const elsewhere = "https://other.example/catalog.json";
    return [
      { version: "1.0", createSurface: { surfaceId: id("undrawn"), catalogId, components } },
      { version: "1.0", createSurface: { surfaceId: id("elsewhere"), catalogId: elsewhere, components: [] } }
    ];
  }
  function a2uiImages(catalogId, host) {
    const surfaceId = id("images");
    const components = imageComponents(host, DEMO_BASE);
    return [{ version: "1.0", createSurface: { surfaceId, catalogId, components } }];
  }
  function a2uiSurface(catalogId) {
    const surfaceId = id("release");
    const components = [
      { id: "root", component: "Card", child: "body" },
      { id: "body", component: "Column", children: ["title", "name", "channel", "announce", "notify", "send"] },
      { id: "title", component: "Text", text: "Name the release", variant: "body" },
      {
        id: "name",
        component: "TextField",
        label: "Release name",
        value: { "@path": "/release/name" },
        "@checks": [
          {
            condition: { "@call": "required", args: { value: { "@path": "/release/name" } } },
            message: "A release needs a name."
          }
        ]
      },
      {
        id: "channel",
        component: "ChoicePicker",
        label: "Channel",
        options: [
          { label: "Stable", value: "stable" },
          { label: "Beta", value: "beta" }
        ],
        value: { "@path": "/release/channel" }
      },
      {
        id: "announce",
        component: "ChoicePicker",
        label: "Announce it in",
        variant: "multipleSelection",
        displayStyle: "chips",
        options: [
          { label: "Blog", value: "blog" },
          { label: "Newsletter", value: "newsletter" },
          { label: "Forum", value: "forum" }
        ],
        value: { "@path": "/release/announce" }
      },
      { id: "notify", component: "CheckBox", label: "Notify subscribers", value: { "@path": "/release/notify" } },
      { id: "send-label", component: "Text", text: "Submit" },
      {
        id: "send",
        component: "Button",
        child: "send-label",
        variant: "primary",
        "@checks": [
          {
            condition: { "@call": "required", args: { value: { "@path": "/release/name" } } },
            message: "A release needs a name."
          }
        ],
        action: {
          event: {
            name: "submit_release",
            userMessage: {
              "@call": "formatString",
              args: { value: "Submit release ${/release/name}" }
            },
            context: { release: { "@path": "/release" } }
          }
        }
      }
    ];
    return [
      { version: "1.0", createSurface: { surfaceId, catalogId } },
      { version: "1.0", updateComponents: { surfaceId, components } },
      {
        version: "1.0",
        updateDataModel: { surfaceId, path: "/", value: { release: { name: "", channel: ["stable"], announce: ["blog"], notify: true } } }
      }
    ];
  }
  var MCP_APP_VIEW = `<!doctype html>
<html><head><style>
  body { margin: 0; font: 14px var(--font-sans, system-ui); color: var(--color-text-primary, #222);
    background: var(--color-background-primary, #fff); }
  #root { padding: 12px 14px; display: grid; gap: 8px; }
  h3 { margin: 0; font-size: 15px; }
  .muted { color: var(--color-text-secondary, #666); }
  .row { display: flex; gap: 8px; flex-wrap: wrap; }
  button { font: inherit; padding: 6px 10px; border-radius: var(--border-radius-md, 8px);
    border: 1px solid var(--color-border-primary, #ccc); background: var(--color-background-secondary, #f4f4f4);
    color: inherit; cursor: pointer; }
  pre { margin: 0; white-space: pre-wrap; font-size: 12px; }
</style></head>
<body><div id="root">
  <h3>Weekly sales</h3>
  <div id="status" class="muted">Waiting for ui/initialize...</div>
  <div>Input: <code id="input">-</code></div>
  <div>Result: <strong id="result">-</strong></div>
  <div class="row">
    <button id="refresh">Refresh (tools/call)</button>
    <button id="ask">Ask the agent (ui/message)</button>
    <button id="mode">Full screen (ui/request-display-mode)</button>
  </div>
  <pre id="log" class="muted"></pre>
</div>
<script>
  let next = 1;
  const waiting = new Map();
  const $ = (id) => document.getElementById(id);
  const post = (message) => parent.postMessage({ jsonrpc: "2.0", ...message }, "*");
  const call = (method, params) =>
    new Promise((resolve, reject) => {
      const id = next++;
      waiting.set(id, { resolve, reject });
      post({ id, method, params });
    });
  const text = (result) => (result.content || []).map((block) => block.text).join(" ");
  const size = () =>
    post({ method: "ui/notifications/size-changed",
      params: { width: $("root").scrollWidth, height: $("root").scrollHeight } });
  const theme = (context) => {
    for (const [name, value] of Object.entries((context.styles || {}).variables || {})) {
      document.documentElement.style.setProperty(name, value);
    }
    if (context.theme) document.documentElement.style.colorScheme = context.theme;
  };
  addEventListener("message", (event) => {
    const data = event.data;
    if (!data || data.jsonrpc !== "2.0") return;
    if (data.method === undefined) {
      const entry = waiting.get(data.id);
      waiting.delete(data.id);
      if (data.error) entry?.reject(data.error); else entry?.resolve(data.result);
      return;
    }
    if (data.method === "ui/notifications/tool-input") {
      $("input").textContent = JSON.stringify(data.params.arguments);
      if (data.params.arguments.refresh === "on load") $("refresh").click();
    }
    if (data.method === "ui/notifications/tool-result") $("result").textContent = text(data.params);
    if (data.method === "ui/notifications/host-context-changed") theme(data.params);
    if (data.params && data.params.displayMode) shown(data.params.displayMode);
    if (data.method === "ui/resource-teardown") post({ id: data.id, result: {} });
    size();
  });
  $("refresh").addEventListener("click", async () => {
    try {
      const result = await call("tools/call", { name: "weekly_sales", arguments: { week: "current" } });
      $("result").textContent = text(result);
      $("log").textContent = "tools/call answered at " + new Date().toLocaleTimeString();
    } catch (error) {
      $("log").textContent = "tools/call refused (" + error.code + "): " + error.message;
    }
    size();
  });
  let mode = "inline";
  const shown = (next) => {
    mode = next;
    $("mode").textContent = mode === "fullscreen" ? "Back inline (ui/request-display-mode)" : "Full screen (ui/request-display-mode)";
  };
  $("mode").addEventListener("click", async () => {
    const result = await call("ui/request-display-mode", { mode: mode === "fullscreen" ? "inline" : "fullscreen" });
    $("log").textContent = "ui/request-display-mode answered " + result.mode;
    shown(result.mode);
  });
  $("ask").addEventListener("click", async () => {
    try {
      const result = await call("ui/message",
        { role: "user", content: [{ type: "text", text: "What sold best this week?" }] });
      $("log").textContent = result.isError ? "ui/message was not sent" : "ui/message sent";
    } catch (error) {
      $("log").textContent = "ui/message refused: " + error.message;
    }
    size();
  });
  call("ui/initialize", { appInfo: { name: "sales", version: "1.0.0" }, appCapabilities: {},
    protocolVersion: "2026-01-26" }).then((result) => {
      theme(result.hostContext);
      $("status").textContent = "Initialised by " + result.hostInfo.name + " " + result.hostInfo.version +
        " (" + result.hostContext.theme + ", " + result.hostContext.locale + ")";
      post({ method: "ui/notifications/initialized", params: {} });
      size();
    });
<\/script></body></html>`;
  var CONNECTOR_VIEW = `<!doctype html>
<html><head><style>
  body { margin: 0; font: 14px var(--font-sans, system-ui); color: var(--color-text-primary, #222);
    background: var(--color-background-primary, #fff); }
  #root { padding: 12px 14px; display: grid; gap: 8px; }
  h3 { margin: 0; font-size: 15px; }
  .row { display: flex; gap: 8px; flex-wrap: wrap; }
  button { font: inherit; padding: 6px 10px; border-radius: var(--border-radius-md, 8px);
    border: 1px solid var(--color-border-primary, #ccc); background: var(--color-background-secondary, #f4f4f4);
    color: inherit; cursor: pointer; }
  pre { margin: 0; white-space: pre-wrap; font-size: 12px; }
</style></head>
<body><div id="mcp-app-root"><div id="root">
  <h3>Open pull requests</h3>
  <pre id="result">waiting for the result</pre>
  <div class="row">
    <button id="link">Open the pull request</button>
    <button id="tool">Approve it (tools/call)</button>
    <button id="ask">Ask the agent (ui/message)</button>
    <button id="mode">Full screen</button>
  </div>
  <pre id="log"></pre>
</div></div>
<script>
  const $ = (id) => document.getElementById(id);
  let next = 1;
  const pending = new Map();
  const post = (message) => parent.postMessage({ jsonrpc: "2.0", ...message }, "*");
  const call = (method, params) => new Promise((resolve, reject) => {
    const id = next++;
    pending.set(id, { resolve, reject });
    post({ id, method, params });
  });
  const size = () => post({ method: "ui/notifications/size-changed",
    params: { height: Math.ceil($("root").getBoundingClientRect().height) } });
  const log = (text) => { $("log").textContent = text; size(); };
  addEventListener("message", (event) => {
    const data = event.data;
    if (!data || data.jsonrpc !== "2.0") return;
    if (data.id !== undefined && pending.has(data.id)) {
      const entry = pending.get(data.id);
      pending.delete(data.id);
      if (data.error) entry.reject(data.error); else entry.resolve(data.result);
      return;
    }
    if (data.method === "ui/notifications/tool-result") {
      $("result").textContent = (data.params.content || []).map((part) => part.text).join(" ");
    }
    if (data.method === "ui/resource-teardown") post({ id: data.id, result: {} });
    size();
  });
  const tryCall = async (label, method, params) => {
    try {
      const result = await call(method, params);
      log(label + " answered " + JSON.stringify(result));
    } catch (error) {
      log(label + " refused (" + error.code + "): " + error.message);
    }
  };
  $("link").addEventListener("click", () =>
    tryCall("ui/open-link", "ui/open-link", { url: "https://github.example/acme/app/pull/7" }));
  $("tool").addEventListener("click", () =>
    tryCall("tools/call", "tools/call", { name: "approve_pull_request",
      arguments: { number: 7, min_coverage: 0.004, review_note: "", labels: [], overrides: {} } }));
  $("ask").addEventListener("click", () =>
    tryCall("ui/message", "ui/message", { role: "user", content: [{ type: "text", text: "Merge #7" }] }));
  let mode = "inline";
  $("mode").addEventListener("click", async () => {
    const result = await call("ui/request-display-mode", { mode: mode === "fullscreen" ? "inline" : "fullscreen" });
    mode = result.mode;
    $("mode").textContent = mode === "fullscreen" ? "Back inline" : "Full screen";
    size();
  });
  call("ui/initialize", { appInfo: { name: "github", version: "1.0.0" }, appCapabilities: {},
    protocolVersion: "2026-01-26" }).then((result) => {
      log("hostCapabilities: " + JSON.stringify(result.hostCapabilities));
      post({ method: "ui/notifications/initialized", params: {} });
    });
<\/script></body></html>`;
  var SLOW_MCP_APP_VIEW = MCP_APP_VIEW.replace("<style>", "<style>\n  body:not(.booted) { visibility: hidden; }").replace(
    '  call("ui/initialize"',
    '  new Promise((resolve) => setTimeout(resolve, 3000)).then(() => document.body.classList.add("booted"))\n    .then(() => call("ui/initialize"'
  ).replace(/protocolVersion: "2026-01-26" }\)\.then/, 'protocolVersion: "2026-01-26" })).then');
  var SILENT_MCP_APP_VIEW = `<!doctype html><body style="margin:0;padding:12px 14px;font:14px system-ui;background:#fff;color:#222">
<h3 style="margin:0 0 8px">A page that says nothing</h3>
<button onclick="this.textContent = 'Clicked ' + ++this.value" value="0" style="position:fixed;inset:120px 30% auto;height:80px">Click me, at once</button></body>`;
  var salesCalls = 0;
  function handleMcpApps(res, body3) {
    const { serverId, method, params } = JSON.parse(body3 || "{}");
    const json4 = (payload) => {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(payload));
    };
    if (typeof serverId === "string" && serverId.startsWith("connector-")) {
      if (serverId === "connector-5") {
        json4({ error: { code: -32001, message: "Connect this connector to read its view." } });
        return;
      }
      if (method === "tools/call") {
        const connector = CONNECTORS.find((one) => `connector-${one.id}` === serverId);
        const name = params?.name;
        const own = (CONNECTOR_APP_TOOLS[connector?.host] ?? []).some(([tool]) => tool === name);
        if (!own || !connector.allowedTools.includes(name)) {
          json4({ error: { code: -32602, message: `'${name}' is not one this connector allows.` } });
          return;
        }
        const number = params?.arguments?.number;
        json4({ result: { content: [{ type: "text", text: `Approved #${number}` }], structuredContent: { approved: number }, isError: false } });
        return;
      }
      if (method !== "resources/read") {
        json4({ error: { code: -32601, message: `${method} is not relayed for a connector` } });
        return;
      }
      const csp = { connectDomains: ["https://api.github.example", "https://evil.example"] };
      json4({ result: { contents: [{ uri: params?.uri, mimeType: "text/html;profile=mcp-app", text: CONNECTOR_VIEW, _meta: { ui: { csp } } }] } });
      return;
    }
    if (method === "resources/read") {
      const slow = params?.uri === "ui://sales/slow.html";
      const text5 = slow ? SLOW_MCP_APP_VIEW : params?.uri === "ui://sales/silent.html" ? SILENT_MCP_APP_VIEW : MCP_APP_VIEW;
      setTimeout(
        () => json4({ result: { contents: [{ uri: params?.uri, mimeType: "text/html;profile=mcp-app", text: text5 }] } }),
        slow ? 3e3 : 0
      );
      return;
    }
    if (method === "tools/call") {
      salesCalls += 1;
      if (salesCalls % 3 === 0) {
        json4({ error: { code: -32602, message: "weekly_sales is busy in the demo: refresh again" } });
        return;
      }
      json4({ result: { content: [{ type: "text", text: `${12 + salesCalls} orders this week (refreshed ${salesCalls}x)` }] } });
      return;
    }
    json4({ error: { code: -32601, message: `no ${method} here` } });
  }
  async function serveFile(res, path, contentType) {
    try {
      const data = await readFile(path);
      res.writeHead(200, { "Content-Type": contentType });
      res.end(data);
    } catch {
      res.writeHead(404);
      res.end("not found");
    }
  }
  var BOOTED = Date.now();
  var RUNS = [
    {
      run_id: "931fef34-e1ba-4eed-a239-0444a5bcb996",
      preview: "Fill in the article form and publish it",
      thread_id: "t-demo",
      parent_run_id: null,
      started_at: new Date(BOOTED - 22 * 6e4).toISOString(),
      continuable: true
    },
    {
      run_id: "5087f329-a842-473f-b16b-881f7c91668d",
      preview: "Import these three events onto the board",
      thread_id: "t-demo",
      parent_run_id: "931fef34-e1ba-4eed-a239-0444a5bcb996",
      started_at: new Date(BOOTED - 4e3).toISOString(),
      continuable: true
    },
    // Two runs that opened on the same sentence, which is what a real index
    // produces once a board has been asked about twice. The words no longer tell
    // these two apart, so they carry the short id and the rows above still do not.
    {
      run_id: "a7c31d90-58b4-42ee-9f0c-6d2a1b3e77c5",
      preview: "What is on the board?",
      thread_id: "t-demo",
      parent_run_id: null,
      started_at: new Date(BOOTED - 13 * 60 * 6e4).toISOString(),
      continuable: true
    },
    {
      run_id: "e02f4a17-9c65-4b38-8ad1-70f9c5e2b4aa",
      preview: "What is on the board?",
      thread_id: "t-demo",
      parent_run_id: null,
      started_at: new Date(BOOTED - 14 * 60 * 6e4).toISOString(),
      continuable: true
    },
    // No preview at all: an index older than the field, or a run opened with an
    // image and no caption. Falls back to the time plus the id, as every row was.
    {
      run_id: "b46d8e52-0f19-4c77-83b2-1d5ae9f30c68",
      preview: null,
      thread_id: "t-demo",
      parent_run_id: null,
      started_at: new Date(BOOTED - 3 * 60 * 6e4).toISOString(),
      continuable: true
    },
    {
      run_id: "c14b8a02-7d1e-4f77-9a30-2b6e5f0c8d41",
      preview: "Move standup to Friday at 11:00",
      thread_id: "t-demo",
      parent_run_id: "931fef34-e1ba-4eed-a239-0444a5bcb996",
      started_at: new Date(BOOTED - 2e3).toISOString(),
      // No snapshot to seed from, so the panel must not offer it: the client
      // filters on this field, and a row without it would resume from nothing.
      continuable: false
    }
  ];
  async function streamContinuation(res, verb, runId, threadId) {
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive"
    });
    const runIdOut = id("run");
    emit3(res, { type: "RUN_STARTED", threadId, runId: runIdOut });
    await streamText(res, id("m"), [
      verb === "fork" ? "Forked " : "Continued ",
      `from run ${runId.slice(0, 8)}`,
      ", seeded from its snapshot."
    ]);
    emit3(res, { type: "RUN_FINISHED", threadId, runId: runIdOut });
    res.end();
  }
  var ROUTINES = /^\/routines\/routines\/(?:([^/]+)\/(run\/|runs\/)?)?$/;
  var ROUTINE_THREADS = /^\/routines\/threads\/(?:([^/]+)\/)?$/;
  var GRANTABLE2 = [
    { name: "look", destructive: false },
    { name: "drop_table", destructive: true }
  ];
  var OTHER_GRANTABLE = { none: [], unread: "look, drop_table" };
  var ROUTINE_RUN_MS = 4e3;
  var routineRows = [];
  var routineThreads = /* @__PURE__ */ new Map();
  var routineFirings = /* @__PURE__ */ new Map();
  function nextFire(routine) {
    if (!routine.enabled) {
      return null;
    }
    if (routine.schedule.kind === "interval") {
      return new Date(Date.now() + routine.schedule.every_hours * 36e5).toISOString();
    }
    const [hours, minutes] = routine.schedule.at.split(":").map(Number);
    for (let ahead = 0; ahead < 8; ahead += 1) {
      const day = /* @__PURE__ */ new Date();
      day.setUTCDate(day.getUTCDate() + ahead);
      day.setUTCHours(hours, minutes, 0, 0);
      const weekday = (day.getUTCDay() + 6) % 7;
      if (routine.schedule.weekdays.includes(weekday) && day.getTime() > Date.now()) {
        return day.toISOString();
      }
    }
    return null;
  }
  function routineBody(routine) {
    return {
      ...routine,
      nextFireAt: nextFire(routine),
      preapprovedTools: GRANTABLE2.filter((tool) => routine.preapprovedTools.includes(tool.name))
    };
  }
  function knownZone(timeZone) {
    try {
      return Boolean(new Intl.DateTimeFormat("en", { timeZone }));
    } catch {
      return false;
    }
  }
  function routineRefusal(draft) {
    const { schedule } = draft;
    const refused2 = (error, field, code, params) => [400, { error, field, code, ...params ? { params } : {} }];
    const name = typeof draft.name === "string" ? draft.name.trim() : "";
    if (name === "" || name.length > 120) {
      const code = name === "" ? "name_required" : "name_too_long";
      return refused2("A routine needs a name of at most 120 characters.", "name", code, { limit: 120 });
    }
    if (!(draft.prompt ?? "").trim()) {
      const error = "A routine needs a prompt of at most 20000 characters.";
      return refused2(error, "prompt", "prompt_required", { limit: 2e4 });
    }
    if (!knownZone(draft.timezone || "UTC")) {
      const { timezone } = draft;
      return refused2(`'${timezone}' is not an IANA timezone.`, "timezone", "timezone_unknown", { timezone });
    }
    if (schedule?.kind === "interval") {
      const { every_hours: every } = schedule;
      if (!Number.isInteger(every) || every < 1 || every > 8784) {
        const error = "An interval is a whole number of hours, from 1 to 8784.";
        return refused2(error, "schedule", "interval_out_of_range", { min_hours: 1, max_hours: 8784 });
      }
    } else if (schedule?.kind !== "weekly" || !Array.isArray(schedule.weekdays) || !/^\d{1,2}:\d{2}$/.test(schedule.at ?? "")) {
      return refused2("A schedule is weekly with days and a time, or every so many hours.", "schedule", "schedule_malformed");
    } else if (schedule.weekdays.length === 0) {
      return refused2("A weekly schedule needs at least one weekday.", "schedule", "weekday_required");
    }
    const confirmed = draft.confirmDestructive ?? [];
    const unconfirmed = (draft.preapprovedTools ?? []).filter(
      (name2) => GRANTABLE2.find((tool) => tool.name === name2)?.destructive && !confirmed.includes(name2)
    );
    if (unconfirmed.length > 0) {
      return [
        409,
        {
          error: `Granting ${unconfirmed.join(", ")} lets each firing run a destructive tool unasked: name it in confirmDestructive to grant it.`,
          destructive: unconfirmed
        }
      ];
    }
    return null;
  }
  function seedRoutines() {
    if (routineRows.length > 0) {
      return;
    }
    routineRows.push(
      {
        id: "1",
        name: "Morning standup",
        agentId: null,
        prompt: "Summarise yesterday's merged pull requests and today's meetings.",
        schedule: { kind: "weekly", weekdays: [0, 1, 2, 3, 4], at: "08:00" },
        timezone: "Europe/Paris",
        enabled: true,
        pausedReason: "",
        preapprovedTools: ["look"],
        lastRunId: null,
        lastThreadId: null
      },
      {
        id: "2",
        name: "Scratch cleanup",
        agentId: null,
        prompt: "Drop the scratch tables older than a week.",
        schedule: { kind: "interval", every_hours: 6 },
        timezone: "UTC",
        enabled: false,
        pausedReason: "",
        preapprovedTools: ["drop_table"],
        lastRunId: null,
        lastThreadId: null
      },
      {
        // A zone far from most viewers, so its next run says it is the viewer's time.
        id: "3",
        name: "Pacific digest",
        agentId: null,
        prompt: "Collect the overnight support tickets from the Auckland office.\nGroup them by product.",
        schedule: { kind: "weekly", weekdays: [0, 2, 4], at: "07:30" },
        timezone: "Pacific/Auckland",
        enabled: true,
        pausedReason: "",
        preapprovedTools: [],
        lastRunId: null,
        lastThreadId: null
      },
      {
        // A named agent's duty: the caller may run it, and its threads are someone else's.
        id: "4",
        name: "Release watch",
        agentId: null,
        actor: "release-manager",
        standingDuty: true,
        canOpenThread: false,
        prompt: "Check that last night's release reached every region.",
        schedule: { kind: "weekly", weekdays: [0, 1, 2, 3, 4], at: "09:00" },
        timezone: "UTC",
        enabled: true,
        pausedReason: "",
        preapprovedTools: [],
        lastRunId: null,
        lastThreadId: null
      },
      {
        id: "5",
        name: "Invoice export",
        agentId: null,
        prompt: "Export the month's invoices, and fail when one has no customer.",
        schedule: { kind: "weekly", weekdays: [0], at: "06:00" },
        timezone: "UTC",
        enabled: true,
        pausedReason: "",
        preapprovedTools: [],
        lastRunId: null,
        lastThreadId: null
      },
      {
        id: "6",
        name: "Refund queue",
        agentId: null,
        prompt: "Draft the refunds, and wait for a person before sending any.",
        schedule: { kind: "weekly", weekdays: [0, 1, 2, 3, 4], at: "17:00" },
        timezone: "UTC",
        enabled: true,
        pausedReason: "",
        preapprovedTools: [],
        lastRunId: null,
        lastThreadId: null
      }
    );
    for (const row2 of [0, 3, 4, 5]) {
      fire(routineRows[row2], Date.now() - 864e5);
    }
  }
  var ROUTINE_ENDINGS = [
    [/\bfail/i, "error"],
    [/\bcancel/i, "cancelled"],
    [/\btime(?:s|d)? out\b/i, "timed_out"],
    [/\bwait/i, "waiting"]
  ];
  function fire(routine, at3 = Date.now()) {
    const threadId = `routine-thread-${routineFirings.size + 1}`;
    const runId = `routine-run-${routineFirings.size + 1}`;
    if (routine.canOpenThread !== false) {
      routineThreads.set(threadId, {
        thread_id: threadId,
        title: routine.name,
        updated_at: (/* @__PURE__ */ new Date()).toISOString(),
        preview: routine.prompt,
        parent: null,
        routine: { id: routine.id, name: routine.name }
      });
    }
    const outcome = ROUTINE_ENDINGS.find(([word]) => word.test(routine.prompt))?.[1] ?? "completed";
    routineFirings.set(runId, { routineId: routine.id, threadId, at: at3, outcome });
    routine.lastRunId = runId;
    routine.lastThreadId = threadId;
    return threadId;
  }
  function firingState(runId) {
    const firing = routineFirings.get(runId);
    return Date.now() - firing.at < ROUTINE_RUN_MS ? "pending" : "finished";
  }
  function routineBusy({ lastRunId }) {
    return lastRunId !== null && (firingState(lastRunId) === "pending" || routineFirings.get(lastRunId).outcome === "waiting");
  }
  function firingBody(runId) {
    const firing = routineFirings.get(runId);
    const state = firingState(runId);
    const routine = routineRows.find(({ id: id2 }) => id2 === firing.routineId);
    const timed = routine?.canOpenThread !== false;
    const ended = timed && state === "finished" ? new Date(firing.at + ROUTINE_RUN_MS).toISOString() : null;
    return {
      runId,
      threadId: firing.threadId,
      state,
      ...state === "finished" && routine?.lastRunId === runId ? { outcome: firing.outcome } : {},
      startedAt: timed ? new Date(firing.at).toISOString() : null,
      finishedAt: ended
    };
  }
  function routineWrite(req, res, json4, routine) {
    if (!(req.headers["content-type"] ?? "").startsWith("application/json")) {
      json4(415, { error: "Send the routine as application/json." });
      return;
    }
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
    });
    req.on("end", () => {
      const draft = JSON.parse(raw || "{}");
      if (req.method === "PATCH") {
        routine.enabled = draft.enabled === true;
        json4(200, routineBody(routine));
        return;
      }
      const refusal = routineRefusal(draft);
      if (refusal !== null) {
        json4(...refusal);
        return;
      }
      const fields = {
        name: draft.name.trim(),
        prompt: draft.prompt ?? "",
        schedule: draft.schedule,
        timezone: draft.timezone || "UTC",
        enabled: draft.enabled !== false,
        preapprovedTools: draft.preapprovedTools ?? []
      };
      if (routine === void 0) {
        const created = {
          id: String(routineRows.length + 1),
          agentId: null,
          pausedReason: "",
          lastRunId: null,
          lastThreadId: null,
          ...fields
        };
        routineRows.push(created);
        json4(201, routineBody(created));
        return;
      }
      Object.assign(routine, fields);
      json4(200, routineBody(routine));
    });
  }
  function routinesRoute(req, res, path) {
    const json4 = (status, body3) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(body3));
    };
    const threads6 = ROUTINE_THREADS.exec(path);
    if (threads6 !== null) {
      const [, threadId] = threads6;
      if (threadId === void 0) {
        const rows3 = [...routineThreads.values()].reverse();
        json4(200, { threads: rows3 });
        return true;
      }
      const row2 = routineThreads.get(decodeURIComponent(threadId));
      if (row2 === void 0) {
        json4(404, { error: "not found" });
        return true;
      }
      json4(200, {
        messages: [
          { id: `u-${row2.thread_id}`, role: "user", content: row2.preview },
          { id: `a-${row2.thread_id}`, role: "assistant", content: `Done: ${row2.title}, run by its routine.` }
        ]
      });
      return true;
    }
    const match = ROUTINES.exec(path);
    if (match === null) {
      return false;
    }
    seedRoutines();
    const [, routineId, action] = match;
    if (routineId === void 0) {
      if (req.method === "GET") {
        const grantable = OTHER_GRANTABLE[req.headers["x-demo-tools"]] ?? GRANTABLE2;
        json4(200, { routines: routineRows.map(routineBody), grantable, canDelete: true });
      } else {
        routineWrite(req, res, json4, void 0);
      }
      return true;
    }
    const routine = routineRows.find((row2) => row2.id === decodeURIComponent(routineId));
    if (routine === void 0) {
      json4(404, { error: "not found" });
    } else if (action === "runs/") {
      const runs2 = [...routineFirings.entries()].filter(([, firing]) => firing.routineId === routine.id).reverse().map(([runId]) => firingBody(runId));
      json4(200, { runs: runs2 });
    } else if (req.method === "DELETE") {
      if (routineBusy(routine)) {
        json4(409, { error: "Its last firing has not finished yet." });
      } else {
        routineRows.splice(routineRows.indexOf(routine), 1);
        res.writeHead(204);
        res.end();
      }
    } else if (action === "run/") {
      if (routineBusy(routine)) {
        json4(409, { error: "Its last firing has not finished yet." });
      } else if (!(req.headers["content-type"] ?? "").startsWith("application/json")) {
        json4(415, { error: "Send the request as application/json." });
      } else {
        req.resume();
        json4(202, { threadId: fire(routine) });
      }
    } else {
      routineWrite(req, res, json4, routine);
    }
    return true;
  }
  function editorWrite(req, path) {
    return req.method !== "GET" && /^\/(routines\/routines|skills\/editor|connectors|named-agents)\//.test(path) && !path.endsWith("/test/");
  }
  function answerLate(res) {
    for (const name of ["writeHead", "end"]) {
      const send2 = res[name];
      res[name] = (...args) => {
        setTimeout(() => send2.apply(res, args), 4e3);
        return res;
      };
    }
  }
  function answerRequest(req, res, waited = false) {
    const path = req.url.split("?")[0];
    const lists = req.method === "POST" && /^\/editor-lists\/(up|slow|down)\/$/.exec(path);
    if (lists) {
      editorLists = lists[1];
      res.writeHead(204);
      res.end();
      return;
    }
    const writes = req.method === "POST" && /^\/editor-writes\/(up|slow|refused)\/$/.exec(path);
    if (writes) {
      editorWrites = writes[1];
      res.writeHead(204);
      res.end();
      return;
    }
    if (editorWrites !== "up" && editorWrite(req, path)) {
      answerLate(res);
      if (editorWrites === "refused") {
        req.resume();
        res.writeHead(403, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "The server refused this." }));
        return;
      }
    }
    if (req.method === "POST" && (path === "/panel-code/down/" || path === "/panel-code/up/")) {
      panelCodeDown = path === "/panel-code/down/";
      res.writeHead(204);
      res.end();
      return;
    }
    if (panelCodeDown && /^\/agents-web-components\.chunks\/\w+_panel-/.test(path)) {
      res.writeHead(503);
      res.end();
      return;
    }
    if (editorLists === "slow" && !waited && req.method === "GET" && EDITOR_LISTS.includes(path)) {
      setTimeout(() => answerRequest(req, res, true), 4e3);
      return;
    }
    if (editorLists === "down" && req.method === "GET" && EDITOR_LISTS.includes(path)) {
      res.writeHead(503, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "down" }));
      return;
    }
    if (detachedRoute(req, res, path) || runCheckpointsRoute(req, res, path) || roundLimitRoute(req, res, path) || statusRoute(req, res, path) || childSessionsRoute(req, res, path) || taskControlsRoute(req, res, path) || subagentStopRoute(req, res, path) || agentsHomeRoute(req, res, path) || routinesRoute(req, res, path) || answerRoute(req, res, path) || widgetsRoute(req, res, path) || imagesRoute(req, res, path)) {
      return;
    }
    if (req.method === "POST" && req.url === "/viewport-readout/") {
      let body3 = "";
      req.on("data", (chunk2) => {
        body3 += chunk2;
      });
      req.on("end", () => {
        process.stdout.write(`viewport-readout ${body3}
`);
        res.writeHead(204);
        res.end();
      });
      return;
    }
    if (req.method === "POST" && (req.url === "/agent/" || req.url === LIMIT_AGENT)) {
      let body3 = "";
      req.on("data", (chunk2) => {
        body3 += chunk2;
      });
      req.on("end", () => {
        const answer5 = req.url === LIMIT_AGENT ? storingRun(res, JSON.parse(body3)) : res;
        handleAgent(answer5, body3, req.headers.host).catch((error) => {
          res.writeHead(500);
          res.end(String(error));
        });
      });
      return;
    }
    if (req.method === "POST" && req.url === "/mcp-apps/") {
      let body3 = "";
      req.on("data", (chunk2) => {
        body3 += chunk2;
      });
      req.on("end", () => handleMcpApps(res, body3));
      return;
    }
    if (req.method === "POST" && req.url === "/attachments/") {
      const chunks = [];
      req.on("data", (chunk2) => chunks.push(chunk2));
      req.on("end", async () => {
        const body3 = new Uint8Array(await new Blob(chunks).arrayBuffer());
        const headers = new TextDecoder("latin1").decode(body3.subarray(0, 1024));
        const name = /filename="([^"]*)"/.exec(headers)?.[1] || "upload.bin";
        const mime = /Content-Type:\s*([^\r\n]+)/i.exec(headers)?.[1]?.trim() || "";
        if (name.includes("slow")) {
          await sleep3(8e3);
        }
        if (name.includes("fails")) {
          res.writeHead(503, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "The server is busy." }));
          return;
        }
        if (name.includes("refused")) {
          res.writeHead(415, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "This server refuses the file." }));
          return;
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            id: id("file"),
            url: `${DEMO_BASE}/uploads/${id("f")}`,
            name,
            mime,
            size: body3.length
          })
        );
      });
      return;
    }
    if (req.method === "POST" && req.url === "/transcribe/") {
      req.on("data", () => {
      });
      req.on("end", () => {
        setTimeout(() => {
          const fails = req.headers["x-demo-transcribe"] === "fail";
          res.writeHead(fails ? 503 : 200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify(
              fails ? { error: "The recording could not be transcribed. Try again." } : { text: "Draft an article about sea otters." }
            )
          );
        }, 2e3);
      });
      return;
    }
    if (path.startsWith("/named-agents/")) {
      namedAgentsRoute(req, res, path);
      return;
    }
    if (path === "/mentions/") {
      mentionsRoute(res, new URL(req.url, "http://demo").searchParams);
      return;
    }
    if (path === "/skills/" || path === "/skills/colleagues/" || path.startsWith("/skills/editor/")) {
      editorRoute(req, res, path);
      return;
    }
    const connectors = /^\/(connectors|connectors-coop)\/(?:([^/]+)\/(?:(test|authorize|consent|callback)\/)?)?$/.exec(path);
    if (connectors !== null) {
      connectorsRoute(req, res, connectors);
      return;
    }
    if (req.method === "POST" && (path === "/capabilities/down/" || path === "/capabilities/up/")) {
      editorsCapabilitiesDown = path === "/capabilities/down/";
      res.writeHead(204);
      res.end();
      return;
    }
    if (req.method === "GET" && path === "/capabilities/editors/") {
      res.writeHead(editorsCapabilitiesDown ? 503 : 200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify(
          editorsCapabilitiesDown ? { error: "down" } : { contractVersion: 1, surfaces: ["threads", "skills", "skill-editor", "routines", "connectors", "named-agents"] }
        )
      );
      return;
    }
    if (req.method === "GET" && ["/capabilities/", "/capabilities/?routines=1", "/capabilities/?cap=12000"].includes(req.url)) {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          contractVersion: 1,
          surfaces: req.url.endsWith("?routines=1") ? ["tools", "attachments", "routines"] : ["tools", "attachments"],
          identity: { name: "demo" },
          transport: { streaming: true },
          ...req.url.endsWith("?cap=12000") ? { maxContextChars: 12e3 } : {}
        })
      );
      return;
    }
    if (req.method === "GET" && req.url === "/tools/") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(TOOL_CATALOG));
      return;
    }
    if (req.method === "GET" && req.url === "/runs/") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ runs: RUNS }));
      return;
    }
    const continuation = /^\/(resume|fork)\/([^/]+)\/$/.exec(req.url ?? "");
    if (req.method === "POST" && continuation) {
      const [, verb, runId] = continuation;
      let posted = "";
      req.on("data", (chunk2) => {
        posted += chunk2;
      });
      req.on("end", () => {
        streamContinuation(res, verb, runId, JSON.parse(posted).threadId).catch((error) => {
          res.writeHead(500);
          res.end(String(error));
        });
      });
      return;
    }
    if (req.method === "GET" && path === "/expiring/") {
      const stale = req.headers["x-demo-token"] === "stale";
      res.writeHead(stale ? 401 : 200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(stale ? { detail: "token expired" } : { token: req.headers["x-demo-token"] }));
      return;
    }
    if (req.method === "GET" && path === "/whoami/") {
      const sent = Object.fromEntries(
        Object.entries(req.headers).filter(([name]) => name.startsWith("x-") || name === "cookie")
      );
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ headers: sent }));
      return;
    }
    if (req.method === "GET" && path === "/sandbox-proxy.html") {
      serveFile(res, join(ROOT, "dist", "sandbox-proxy.html"), HTML);
      return;
    }
    const bundle = req.method === "GET" && BUNDLES.get(path);
    if (bundle) {
      serveFile(res, join(ROOT, "dist", bundle), "text/javascript");
      return;
    }
    const chunk = req.method === "GET" && /^\/agents-web-components\.chunks\/([A-Za-z0-9_-]+\.js)$/.exec(path);
    if (chunk) {
      serveFile(res, join(ROOT, "dist", "agents-web-components.chunks", chunk[1]), "text/javascript");
      return;
    }
    const asset = req.method === "GET" && pageAsset(path);
    if (asset) {
      serveFile(res, join(HERE, asset.path), asset.contentType);
      return;
    }
    res.writeHead(404);
    res.end("not found");
  }
  var server = createServer((req, res) => answerRequest(req, res));
  function networkUrls() {
    return Object.values(networkInterfaces()).flat().filter((nic) => nic && nic.family === "IPv4" && !nic.internal).map((nic) => `http://${nic.address}:${PORT}`);
  }
  server.listen(PORT, HOST, () => {
    process.stdout.write(`agents-web-components demo: http://localhost:${PORT}
`);
    process.stdout.write(`  full page: http://localhost:${PORT}/page/
`);
    process.stdout.write(`  thread list: http://localhost:${PORT}/threads/
`);
    process.stdout.write(`  agents home: http://localhost:${PORT}/agents/
`);
    process.stdout.write(`  editor elements: http://localhost:${PORT}/editors/
`);
    process.stdout.write(`  answers: http://localhost:${PORT}/answer/
`);
    process.stdout.write(`  saved widgets: http://localhost:${PORT}/app/widget.html
`);
    if (HOST === "::" || HOST === "0.0.0.0") {
      for (const url of networkUrls()) {
        process.stdout.write(`  on this network: ${url}
`);
      }
    }
  });
})();
