// The server behind the child-sessions scenario: a thread store shaped like
// django-ag-ui 0.86.0's, whose rows carry `parent`, under /children/ so the
// other demo servers are left alone.
//
// - GET  /children/threads/            the list, with an ETag; If-None-Match a 304
// - GET  /children/threads/<id>/       one thread's messages
// - POST /children/threads/<id>/read/  records the read, 204
// - POST /children/agent/              a run: a prompt starts a child session,
//                                      a resume answers the waiting child
//
// The parent thread's two start_session calls returned receipts, and so did its
// delegate_to call, whose work no worker has started: this server holds nothing for
// that thread, lists no row for it and answers 404, as django-ag-ui does. The person
// mentioned `archivist`, which runs on the `assistant` configuration, so the receipt
// names both. One child is
// parked on an approval and reads "needs you" in the parent. The offsite plan
// is ten days old and its child is from today, which is what keeps the child in
// the parent's date group. The orphan's parent is not listed at all.
//
// The quarter-close thread holds what three children sent back: two long reports,
// a short one and a long question. "Report back" as a prompt sends the same live.
//
// The named-agents thread hands work to agents with names, two of them the same one, as
// django-spec-agents 0.82.0 records it on the receipt and on the report.
import { createHash } from "node:crypto";

const THREADS = /^\/children\/threads\/(?:([^/]+)\/(read\/)?)?$/;
const AGENT = "/children/agent/";
const DAY = 24 * 60 * 60 * 1000;
const started = Date.now();
const at = (offset) => new Date(started + offset).toISOString();

// The tool result django-spec-agents 0.25.0 returns, as pydantic-ai serialises it.
const NOTE =
  "The child session is running in its own thread. This is an acceptance receipt, not a result. Do not claim completion or invent findings. Its report will be delivered after it settles.";
const receipt = (agentId, threadId) =>
  JSON.stringify({ agent_id: agentId, thread_id: threadId, run_id: `run-${threadId}`, note: NOTE });

// What delegate_to returns, as django-spec-agents 0.67.0 does: queued work has no run yet, and
// the handle is the agent the work went to.
const queued = (agentId, threadId, handle) =>
  JSON.stringify({ agent_id: agentId, thread_id: threadId, run_id: null, note: NOTE, handle });

const delegate = (callId, handle, task) => ({
  id: callId,
  type: "function",
  function: { name: "delegate_to", arguments: JSON.stringify({ handle, task }) },
});

const NAMED = [
  ["weekly-report-7f3a", "Weekly report"],
  ["weekly-report-b21c", "Weekly report"],
  ["invoice-filer-2c", "Invoice filer"],
];

const namedThread = () => [
  { id: "n-u1", role: "user", content: "Have both weekly report agents and the invoice filer look at March." },
  {
    id: "n-a1",
    role: "assistant",
    content: "",
    toolCalls: NAMED.map(([handle], i) => delegate(`n-call-${i}`, handle, "Look at March")),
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
      shown_name,
    }),
  })),
  { id: "n-a2", role: "assistant", content: "All three have it." },
  ...NAMED.map(([agentHandle, shownName], i) => ({
    id: `n-report-${i}`,
    role: "user",
    content: `<task_output agent_name="assistant">\nMarch is done.\n</task_output>`,
    metadata: {
      origin: "task_output",
      task: {
        taskId: `children-${agentHandle}`,
        threadId: `children-${agentHandle}`,
        agentName: "assistant",
        agentHandle,
        shownName,
        outcome: "ok",
        body: "March is done.",
      },
    },
  })),
  { id: "n-a3", role: "assistant", content: "All three are back: March is done." },
];

const start = (callId, agent, prompt) => ({
  id: callId,
  type: "function",
  function: { name: "start_session", arguments: JSON.stringify({ agent, prompt }) },
});

const WAITING = [
  {
    id: "int-child-call",
    reason: "tool_call",
    message: "delete_invoice",
    toolCallId: "child-call",
    metadata: { destructive: true, kind: "approval" },
  },
];

// A report as a model writes one: long, with a heading, a table, code and a link
// near its end, and two things the sanitiser has to take out.
const LEDGER_REPORT = `### Ledger check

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

<script>alert("never runs")</script>

[This link does nothing](javascript:alert(1)), and the
[credit note](https://example.com/credit-note) opens in a new tab.`;

const RISK_REPORT = `## Risks

${["Late invoices", "Duplicate suppliers", "Manual journals", "Currency rounding", "Missing approvals", "Expired contracts"]
  .map((risk, i) => `- **${risk}**: ${i + 1} found, none above the threshold the controller set for this quarter.`)
  .join("\n")}

Nothing here blocks the close.`;

const LONG_QUESTION = `Which way should I book the credit note?

- **In March**, against the invoice it corrects. The quarter then closes with no difference, and
  April needs a reversal.
- **In April**, by its own date. March keeps an open difference of 310.00, which the auditors
  will ask about.
- **Split**, half in each. No one has done this before, and the ledger needs a manual journal.

I have changed nothing yet. The close is on Friday, so an answer by Thursday leaves time to
run the check again. If you are not sure, the controller decided the same question last year.`;

const fromChild = (id, origin, agentName, body) => ({
  id,
  role: "user",
  content: `<${origin} agent_name="${agentName}">\n${body}\n</${origin}>`,
  metadata: {
    origin,
    task: {
      taskId: "children-ledger",
      threadId: "children-ledger",
      agentName,
      body,
      ...(origin === "task_output" ? { outcome: "ok" } : {}),
    },
  },
});

const reportsFor = (prefix) => [
  fromChild(`${prefix}-1`, "task_output", "ledger-check", LEDGER_REPORT),
  fromChild(`${prefix}-2`, "task_output", "risk-review", RISK_REPORT),
  fromChild(`${prefix}-3`, "task_output", "supplier-check", "All four suppliers are **registered**."),
  fromChild(`${prefix}-4`, "task_question", "ledger-check", LONG_QUESTION),
];
const REPORTS_ANSWER = "The quarter can close once you decide where the credit note goes.";

const threads = new Map([
  [
    "children-named",
    { title: "Named agents", updated: -150000, parent: null, status: "idle", messages: namedThread() },
  ],
  [
    "children-reports",
    {
      title: "Close the quarter",
      updated: -120000,
      parent: null,
      status: "idle",
      messages: [
        { id: "q-u1", role: "user", content: "Check everything we need to close the quarter." },
        { id: "q-a1", role: "assistant", content: "Three child sessions are on it." },
        ...reportsFor("q-r"),
        { id: "q-a2", role: "assistant", content: REPORTS_ANSWER },
      ],
    },
  ],
  [
    "children-ledger",
    {
      title: "Check the ledger",
      updated: -130000,
      parent: "children-reports",
      status: "idle",
      messages: [
        { id: "l-u1", role: "user", content: "Check the ledger for March" },
        { id: "l-a1", role: "assistant", content: LEDGER_REPORT },
      ],
    },
  ],
  [
    "children-parent",
    {
      title: "Research the March invoices",
      updated: -60000,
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
            delegate("p-call-3", "archivist", "File the March invoices once they are reconciled"),
          ],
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
            task: { taskId: "children-suppliers", threadId: "children-suppliers", agentName: "supplier-check", outcome: "ok", body: "All four suppliers are registered." },
          },
        },
        { id: "p-a3", role: "assistant", content: "The supplier check is back: all four are registered." },
      ],
    },
  ],
  [
    "children-invoices",
    {
      title: "Reconcile the March invoices",
      updated: -30000,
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
              function: { name: "delete_invoice", arguments: '{"target":"invoice-7 (duplicate)"}' },
            },
          ],
        },
      ],
    },
  ],
  [
    "children-suppliers",
    {
      title: "Check the suppliers",
      updated: -45000,
      parent: "children-parent",
      status: "idle",
      messages: [
        { id: "s-u1", role: "user", content: "Check the suppliers on the March invoices" },
        { id: "s-a1", role: "assistant", content: "All four suppliers are registered and in good standing." },
      ],
    },
  ],
  [
    "children-venue",
    {
      title: "Shortlist the venues",
      updated: -20000,
      parent: "children-offsite",
      status: "idle",
      messages: [
        { id: "v-u1", role: "user", content: "Shortlist three venues" },
        { id: "v-a1", role: "assistant", content: "The boathouse, the old mill and the city library." },
      ],
    },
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
          toolCalls: [start("o-call-1", "researcher", "Shortlist three venues")],
        },
        { id: "o-r1", role: "tool", toolCallId: "o-call-1", content: receipt("researcher", "children-venue") },
      ],
    },
  ],
  [
    "children-orphan",
    {
      title: "A child whose parent was deleted",
      updated: -90000,
      parent: "children-gone",
      status: "idle",
      messages: [{ id: "x-u1", role: "user", content: "Summarise the archive" }],
    },
  ],
]);

function rows() {
  return [...threads.entries()]
    .sort(([, a], [, b]) => b.updated - a.updated)
    .map(([id, row]) => ({
      thread_id: id,
      title: row.title,
      updated_at: at(row.updated),
      preview: "",
      parent: row.parent === null ? null : { thread_id: row.parent, scope: "assistant" },
      status: row.status,
      last_read_at: at(row.updated),
      ...(row.status === "waiting" ? { interrupts: WAITING } : {}),
    }));
}

function listing() {
  const body = JSON.stringify({ threads: rows() });
  return { body, etag: `"${createHash("sha1").update(body).digest("hex").slice(0, 16)}"` };
}

const sse = (events) => events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("");

function run(req, res) {
  let raw = "";
  req.on("data", (chunk) => {
    raw += chunk;
  });
  req.on("end", () => {
    const input = JSON.parse(raw);
    const { threadId, runId } = input;
    const events = [{ type: "RUN_STARTED", threadId, runId }];
    if (input.resume !== undefined) {
      // The waiting child's approval, answered in the child's own thread.
      const approved = input.resume[0]?.payload?.approved === true;
      const content = approved ? "deleted invoice-7" : "declined";
      events.push(
        { type: "TOOL_CALL_RESULT", messageId: "child-result", toolCallId: "child-call", content, role: "tool" },
        { type: "TEXT_MESSAGE_START", messageId: "child-answer", role: "assistant" },
        { type: "TEXT_MESSAGE_CONTENT", messageId: "child-answer", delta: approved ? "Deleted." : "Kept." },
        { type: "TEXT_MESSAGE_END", messageId: "child-answer" },
      );
      const row = threads.get(threadId);
      if (row !== undefined) {
        row.status = "idle";
        row.messages.push(
          { id: "child-result", role: "tool", toolCallId: "child-call", content },
          { id: "child-answer", role: "assistant", content: approved ? "Deleted." : "Kept." },
        );
      }
    } else if (/report back/i.test(String(input.messages.at(-1)?.content))) {
      // Children reporting into a run, as the adapter tells a chat: one activity.
      const id = `reports-${Date.now()}`;
      const messages = reportsFor(id);
      events.push(
        {
          type: "ACTIVITY_SNAPSHOT",
          messageId: `${id}-activity`,
          activityType: "pydantic_ai_enqueued_messages",
          content: { messages },
        },
        { type: "TEXT_MESSAGE_START", messageId: `${id}-answer`, role: "assistant" },
        { type: "TEXT_MESSAGE_CONTENT", messageId: `${id}-answer`, delta: REPORTS_ANSWER },
        { type: "TEXT_MESSAGE_END", messageId: `${id}-answer` },
      );
      threads.set(threadId, {
        ...(threads.get(threadId) ?? { title: "Reports, live", parent: null, status: "idle" }),
        updated: Date.now() - started,
        messages: [
          ...input.messages.filter((message) => message.role !== "activity"),
          ...messages,
          { id: `${id}-answer`, role: "assistant", content: REPORTS_ANSWER },
        ],
      });
    } else {
      // A new child session, started live: the receipt is the call's result.
      const child = `children-live-${threads.size}`;
      const call = `live-call-${threads.size}`;
      const now = Date.now() - started;
      // The thread the prompt was sent in is the child's parent, and listed as
      // one, so the drawer nests the child under it and the breadcrumb names it.
      const asked = input.messages.findLast((message) => message.role === "user");
      const parent = threads.get(threadId) ?? {
        title: typeof asked?.content === "string" ? asked.content : "A live parent",
        parent: null,
        status: "idle",
        messages: [],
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
            toolCalls: [start(call, "researcher", "Compare the supplier prices")],
          },
          { id: `${call}-result`, role: "tool", toolCallId: call, content: receipt("researcher", child) },
          { id: `${call}-answer`, role: "assistant", content: "A child session is comparing the prices." },
        ],
      });
      threads.set(child, {
        title: "Supplier price comparison",
        updated: now,
        parent: threadId,
        status: "running",
        messages: [{ id: `${child}-u1`, role: "user", content: "Compare the supplier prices" }],
      });
      events.push(
        { type: "TOOL_CALL_START", toolCallId: call, toolCallName: "start_session" },
        {
          type: "TOOL_CALL_ARGS",
          toolCallId: call,
          delta: JSON.stringify({ agent: "researcher", prompt: "Compare the supplier prices" }),
        },
        { type: "TOOL_CALL_END", toolCallId: call },
        { type: "TOOL_CALL_RESULT", messageId: `${call}-result`, toolCallId: call, content: receipt("researcher", child), role: "tool" },
        { type: "TEXT_MESSAGE_START", messageId: `${call}-answer`, role: "assistant" },
        { type: "TEXT_MESSAGE_CONTENT", messageId: `${call}-answer`, delta: "A child session is comparing the prices." },
        { type: "TEXT_MESSAGE_END", messageId: `${call}-answer` },
      );
    }
    events.push({ type: "RUN_FINISHED", threadId, runId });
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.end(sse(events));
  });
}

/** Answer a /children/ request; false for any other path. */
export function childSessionsRoute(req, res, path) {
  if (req.method === "POST" && path === AGENT) {
    process.stdout.write(`child-sessions ${req.method} ${req.url}\n`);
    run(req, res);
    return true;
  }
  const match = THREADS.exec(path);
  if (match === null) {
    return false;
  }
  process.stdout.write(`child-sessions ${req.method} ${req.url}\n`);
  const [, id, route] = match;
  const row = id === undefined ? undefined : threads.get(decodeURIComponent(id));
  if (id === undefined) {
    const { body, etag } = listing();
    if (req.headers["if-none-match"] === etag) {
      res.writeHead(304, { ETag: etag }).end();
    } else {
      res.writeHead(200, { "content-type": "application/json", ETag: etag }).end(body);
    }
  } else if (row === undefined) {
    res.writeHead(404).end();
  } else if (route === "read/" && req.method === "POST") {
    res.writeHead(204).end();
  } else if (req.method === "GET") {
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ messages: row.messages }));
  } else {
    res.writeHead(204).end();
  }
  return true;
}
