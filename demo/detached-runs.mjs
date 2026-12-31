// The server behind the "Runs that outlive their connection" scenario: a run
// endpoint, a thread store and the two routes django-ag-ui 0.82.0+ serves
// beside each thread for a run that outlives its connection, all under
// /detached/ so the scripted agent in mock-server.mjs is left alone.
//
// - POST /detached/agent/                    starts a run, or answers 409 while
//                                            one holds the thread
// - POST /detached/queued/agent/             the same, as a firing_queue= mount:
//                                            200 {thread_id, run_id}, the run's
//                                            stream left to the run log
// - GET  /detached/threads/                  lists the threads
// - GET  /detached/threads/<id>/             one thread's messages
// - GET  /detached/threads/<id>/events/      the run log: JSON with limit=1 (the
//                                            probe), an SSE replay otherwise
// - POST /detached/threads/<id>/cancel/      records a cancel, 202 or 404
// - POST /detached/threads/<id>/answer/      the demo's own: approves what the
//                                            thread waits on, as another tab would
//
// A run lives in this process, not in its request: each answer is appended to
// the thread's log on a timer, and a request only tails the log. So a client
// that leaves (a thread switch, New chat, a reload) leaves the run going, and
// one that comes back replays the log from its start and follows it to the
// end. A turn that asks to be reported back to is answered, and a few
// seconds after that run ends the server starts another run on the thread by
// itself, as a child's report wakes its parent: the "A run the server starts"
// scenarios join it in the chat already showing the thread. A cancel lands about three seconds after it is asked for, standing in
// for the server's lease renewal, which is what lets Stop and then an
// immediate Send meet the 409 and wait it out.
import { randomUUID } from "node:crypto";

const AGENT = "/detached/agent/";
const QUEUED_AGENT = "/detached/queued/agent/";
const THREADS = /^\/detached\/threads\/(?:([^/]+)\/(events\/|cancel\/|answer\/)?)?$/;
// Slow on purpose: long enough to switch away mid-answer and come back.
const CHUNK_MS = 600;
const CANCEL_LANDS_MS = 3000;
const ANSWER = [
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
  "That is the whole answer.",
];

// How long a replay asked for slowly waits, so the thread can be watched meanwhile.
const LATE_REPLAY_MS = 4000;

const WAKE_MS = 4000;
const REPORT = [
  "A child reported back, ",
  "so the server started this run on the thread by itself, ",
  "and the chat already showing the thread joined it.",
];

// Over in little more than a second, so it starts and ends between two of the chat's checks.
const BRIEF_REPORT = ["A child reported back in brief: this run was over before the chat looked."];

/** A server call as a run's log and its messages hold it, with its result when it ran. */
function called(name, args, result) {
  const id = randomUUID();
  const call = { id, type: "function", function: { name, arguments: JSON.stringify(args) } };
  return {
    id,
    name,
    events: [
      { type: "TOOL_CALL_START", toolCallId: id, toolCallName: name },
      { type: "TOOL_CALL_ARGS", toolCallId: id, delta: call.function.arguments },
      { type: "TOOL_CALL_END", toolCallId: id },
      ...(result === undefined ? [] : [resultOf(id, result)]),
    ],
    messages: [
      { id: randomUUID(), role: "assistant", toolCalls: [call] },
      ...(result === undefined ? [] : [{ id: randomUUID(), role: "tool", toolCallId: id, content: result }]),
    ],
  };
}

function resultOf(toolCallId, content) {
  return { type: "TOOL_CALL_RESULT", messageId: randomUUID(), toolCallId, content, role: "tool" };
}

/** A run that writes a note and then waits for an approval: its log ends on the interrupt. */
function deletion() {
  const asks = called("delete_invoice", { target: "invoice-7" });
  return [called("add_note", { text: "Deleting invoice 7" }, "noted"), { ...asks, asks: true }];
}

/** What the run goes on to do once `toolCallId` was answered: a call more, when it was approved. */
function answered(toolCallId, approved) {
  const content = approved ? "deleted invoice-7" : "declined";
  const metadata = approved ? {} : { metadata: { outcome: "denied" } };
  const result = {
    events: [{ ...resultOf(toolCallId, content), ...metadata }],
    messages: [{ id: randomUUID(), role: "tool", toolCallId, content, ...metadata }],
  };
  return approved
    ? [result, called("send_receipt", { target: "invoice-7" }, "sent"), "Deleted, ", "and the receipt ", "is sent."]
    : [result, "Invoice 7 ", "stays."];
}

/** What the server answers by itself after a turn that asks to be reported back to, else `null`. */
function reportFor(asked) {
  if (/report in brief/i.test(asked)) {
    return BRIEF_REPORT;
  }
  return /report back/i.test(asked) ? REPORT : null;
}

/** Thread id to its title, messages, last update and the run it holds, if any. */
const threads = new Map();

function thread(threadId) {
  let row = threads.get(threadId);
  if (row === undefined) {
    row = { title: "New conversation", messages: [], updatedAt: Date.now(), run: null };
    threads.set(threadId, row);
  }
  return row;
}

function json(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

function openStream(res) {
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  });
}

function write(res, event) {
  res.write(`data: ${JSON.stringify(event)}\n\n`);
}

/** Append `event` to the run's log and hand it to every request following it. */
function append(run, event) {
  run.log.push(event);
  for (const res of run.tails) {
    write(res, event);
  }
}

function end(run, row) {
  run.done = true;
  clearInterval(run.timer);
  row.messages = [
    ...run.input,
    ...run.added,
    ...(run.text === "" ? [] : [{ id: run.messageId, role: "assistant", content: run.text }]),
  ];
  row.updatedAt = Date.now();
  for (const res of run.tails) {
    res.end();
  }
  run.tails.clear();
}

/** Follow the run from `from` in its log: what is logged now, then each event as it comes. */
function tail(run, res, from) {
  for (const event of run.log.slice(from)) {
    write(res, event);
  }
  if (run.done) {
    res.end();
    return;
  }
  run.tails.add(res);
  res.on("close", () => {
    run.tails.delete(res);
    // A run that did not ask to detach is stopped when its client leaves, as
    // a server cancels a run on disconnect.
    if (!run.detach && !run.done && res === run.origin) {
      run.cancelAt = Date.now();
    }
  });
}

/** Start a run; `res` is `null` for one the server starts by itself, which nobody streams. */
function startRun(res, body, queued = false, script = ANSWER) {
  const threadId = body.threadId;
  const row = thread(threadId);
  if (row.run !== null && !row.run.done) {
    if (res === null) {
      return;
    }
    json(res, 409, {
      error: "the thread has a run in progress",
      thread_id: threadId,
      run_id: row.run.runId,
    });
    return;
  }
  const given = body.resume?.[0];
  const waiting = row.run?.asked ?? null;
  if (given !== undefined && (waiting === null || given.interruptId !== waiting.id)) {
    json(res, 404, { error: "no call is held for that answer", thread_id: threadId });
    return;
  }
  const input = Array.isArray(body.messages) ? body.messages : [];
  const asked = input.filter((message) => message.role === "user").at(-1);
  if (row.messages.length === 0 && typeof asked?.content === "string" && asked.content !== "") {
    row.title = asked.content.slice(0, 60);
  }
  const steps =
    given !== undefined
      ? answered(waiting.toolCallId, given.payload?.approved === true)
      : /delete invoice 7/i.test(asked?.content ?? "") && res !== null
        ? deletion()
        : script;
  const run = {
    runId: randomUUID(),
    messageId: randomUUID(),
    input,
    log: [],
    tails: new Set(),
    // The messages of its calls, and the approval it ended waiting for.
    added: [],
    asked: null,
    text: "",
    done: false,
    detach: body.forwardedProps?.detach === true,
    // Whether a replay of it was refused already, for the prompt that asks for that.
    refused: false,
    cancelAt: null,
    origin: queued ? null : res,
    timer: null,
  };
  row.run = run;
  row.messages = input;
  row.updatedAt = Date.now();
  append(run, { type: "RUN_STARTED", threadId, runId: run.runId });
  let next = 0;
  let speaking = false;
  const speak = () => {
    speaking = true;
    append(run, { type: "TEXT_MESSAGE_START", messageId: run.messageId, role: "assistant" });
  };
  if (typeof steps[0] === "string") {
    speak();
  }
  run.timer = setInterval(() => {
    const cancelled = run.cancelAt !== null && Date.now() >= run.cancelAt;
    if (!cancelled && next < steps.length) {
      const step = steps[next];
      next += 1;
      if (typeof step === "string") {
        if (!speaking) {
          speak();
        }
        run.text += step;
        append(run, { type: "TEXT_MESSAGE_CONTENT", messageId: run.messageId, delta: step });
        return;
      }
      for (const event of step.events) {
        append(run, event);
      }
      run.added.push(...step.messages);
      if (step.asks === true) {
        run.asked = {
          id: `int-${step.id}`,
          reason: "tool_call",
          message: step.name,
          toolCallId: step.id,
          metadata: { destructive: true, kind: "approval" },
        };
      }
      return;
    }
    if (speaking) {
      append(run, { type: "TEXT_MESSAGE_END", messageId: run.messageId });
    }
    append(run, {
      type: "RUN_FINISHED",
      threadId,
      runId: run.runId,
      ...(cancelled
        ? {}
        : {
            outcome:
              run.asked === null
                ? { type: "success" }
                : { type: "interrupt", interrupts: [run.asked] },
          }),
    });
    end(run, row);
    const report = script === ANSWER ? reportFor(asked?.content ?? "") : null;
    if (!cancelled && report !== null) {
      setTimeout(() => {
        const woken = { threadId, messages: row.messages, forwardedProps: { detach: true } };
        startRun(null, woken, true, report);
      }, WAKE_MS);
    }
  }, CHUNK_MS);
  if (queued) {
    // A worker has the run now; the element follows it through events/?after=0.
    if (res !== null) {
      json(res, 200, { thread_id: threadId, run_id: run.runId });
    }
    return;
  }
  openStream(res);
  tail(run, res, 0);
}

function statusOf({ run }) {
  if (run === null || (run.done && run.asked === null)) {
    return "idle";
  }
  return run.done ? "waiting" : "running";
}

/** Approve what the thread waits on from somewhere else: the server goes on by itself. */
function answer(res, threadId, row) {
  const asked = row === undefined || statusOf(row) !== "waiting" ? null : row.run.asked;
  if (asked === null) {
    json(res, 404, { error: "the thread waits on nothing", thread_id: threadId });
    return;
  }
  const resume = [{ interruptId: asked.id, status: "resolved", payload: { approved: true } }];
  const forwardedProps = { detach: true };
  startRun(res, { threadId, messages: row.messages, resume, forwardedProps }, true);
}

/** The probe: one JSON page of the log, read by the element for its status. */
function probe(res, threadId, row) {
  if (row?.run == null) {
    json(res, 404, { error: "the thread has no run", thread_id: threadId });
    return;
  }
  const { run } = row;
  json(res, 200, {
    thread_id: threadId,
    run_id: run.runId,
    status: statusOf(row),
    events: [{ seq: 1, event: run.log[0] }],
    after: 1,
    done: false,
  });
}

/**
 * The replay: the run's start, the conversation as it stands, then the rest
 * of the log, followed live. The snapshot carries the run's own user turn,
 * as django-ag-ui's does. A prompt that asks for it has the
 * replay come late, or fail the first time.
 */
function replay(res, row) {
  const { run } = row;
  const asked = run.input.filter((message) => message.role === "user").at(-1)?.content ?? "";
  if (/rejoin fails/i.test(asked) && !run.refused) {
    // Once, so opening the thread again joins the run.
    run.refused = true;
    setTimeout(() => json(res, 503, { error: "the run log is out of reach" }), LATE_REPLAY_MS);
    return;
  }
  if (/rejoin slowly/i.test(asked)) {
    setTimeout(() => sendReplay(res, run), LATE_REPLAY_MS);
    return;
  }
  sendReplay(res, run);
}

function sendReplay(res, run) {
  openStream(res);
  write(res, run.log[0]);
  write(res, { type: "MESSAGES_SNAPSHOT", messages: run.input });
  tail(run, res, 1);
}

function cancel(res, threadId, row) {
  const run = row?.run;
  if (run == null || run.done) {
    json(res, 404, { error: "the thread has no run in progress", thread_id: threadId });
    return;
  }
  run.cancelAt ??= Date.now() + CANCEL_LANDS_MS;
  json(res, 202, { thread_id: threadId, cancel_requested: true });
}

function readBody(req) {
  return new Promise((resolve) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("end", () => resolve(body));
  });
}

/** Answer a request under /detached/; false for any other path. */
export function detachedRoute(req, res, path) {
  if (path.startsWith("/detached/")) {
    // So the requests the element makes can be read off this process's output.
    process.stdout.write(`detached-runs ${req.method} ${req.url}\n`);
  }
  if (req.method === "POST" && (path === AGENT || path === QUEUED_AGENT)) {
    readBody(req).then((body) => startRun(res, JSON.parse(body), path === QUEUED_AGENT));
    return true;
  }
  const match = THREADS.exec(path);
  if (match === null) {
    return false;
  }
  const [, id, route] = match;
  const threadId = id === undefined ? undefined : decodeURIComponent(id);
  const row = threadId === undefined ? undefined : threads.get(threadId);
  if (threadId === undefined) {
    const rows = [...threads.entries()]
      .filter(([, listed]) => listed.messages.length > 0)
      .sort(([, a], [, b]) => b.updatedAt - a.updatedAt)
      .map(([listedId, listed]) => ({
        thread_id: listedId,
        title: listed.title,
        updated_at: new Date(listed.updatedAt).toISOString(),
        preview: "",
        status: statusOf(listed),
        ...(statusOf(listed) === "waiting"
          ? { interrupts: [listed.run.asked], run_id: listed.run.runId }
          : {}),
      }));
    json(res, 200, { threads: rows });
  } else if (route === "events/" && req.method === "GET") {
    if (new URL(req.url, "http://demo").searchParams.get("limit") === "1") {
      probe(res, threadId, row);
    } else if (row?.run == null) {
      json(res, 404, { error: "the thread has no run", thread_id: threadId });
    } else {
      replay(res, row);
    }
  } else if (route === "cancel/" && req.method === "POST") {
    cancel(res, threadId, row);
  } else if (route === "answer/" && req.method === "POST") {
    answer(res, threadId, row);
  } else if (route === undefined && req.method === "GET") {
    if (row === undefined) {
      json(res, 404, { error: "no such thread" });
    } else {
      json(res, 200, { messages: row.messages });
    }
  } else if (route === undefined && req.method === "PATCH") {
    readBody(req).then((body) => {
      if (row !== undefined) {
        row.title = JSON.parse(body).title ?? row.title;
      }
      res.writeHead(204);
      res.end();
    });
  } else if (route === undefined && req.method === "DELETE") {
    threads.delete(threadId);
    res.writeHead(204);
    res.end();
  } else {
    json(res, 405, { error: "method not allowed" });
  }
  return true;
}
