// The server behind the "Resume and fork a run" scenario: a thread store and a run
// index that treat a continued run as django-ag-ui does, under /checkpoints/ so the
// scripted agent in mock-server.mjs is left alone.
//
// - POST /checkpoints/agent/               a run: stores what is posted and the answer
// - GET  /checkpoints/agent/runs/          the run index, newest first
// - POST /checkpoints/agent/resume/<run>/  a run seeded with <run>'s turns
// - POST /checkpoints/agent/fork/<run>/    the same
// - GET  /checkpoints/threads/[<id>/]      the stored threads, for the list and a reload
//
// The "conversation that would not load" scenario uses it too: a thread asked for with
// X-Demo-Load fails as that says, and POST /checkpoints/threads/<id>/elsewhere/ adds the
// turn another page would. GET /checkpoints/capabilities/ names what is served here, and
// fails or is late as X-Demo-Document says.
//
// A seeded run writes its thread as <run>'s turns and then its own, whatever the thread
// held after them, and is refused with 409 for a thread that is another's. That is why a
// fork needs a thread of its own, and why only the newest run can be resumed.
import { randomUUID } from "node:crypto";

const MOUNT = "/checkpoints/";
const CONTINUE = /^\/checkpoints\/agent\/(?:resume|fork)\/([^/]+)\/$/;
const THREAD = /^\/checkpoints\/threads\/([^/]+)\/$/;
const ELSEWHERE = /^\/checkpoints\/threads\/([^/]+)\/elsewhere\/$/;
const CHUNK_MS = 110;
/** How long a load that fails takes, so that the button is seen working. */
const FAIL_MS = 700;
/** How long a late capabilities document takes, which is time to send a message in. */
const LATE_MS = 6000;

/** Thread id to its title, messages and last update. */
const threads = new Map();
/** Newest first, each with the messages its thread held once it finished. */
const runs = [];

function store(threadId, messages, asked, startedAt = Date.now(), parent = null) {
  const title = threads.get(threadId)?.title ?? messages[0]?.content ?? "New conversation";
  threads.set(threadId, { title, messages, updatedAt: startedAt });
  runs.unshift({
    run_id: randomUUID(),
    thread_id: threadId,
    parent_run_id: parent,
    started_at: new Date(startedAt).toISOString(),
    continuable: true,
    preview: asked,
    messages,
  });
}

// The stored conversation the scenario opens on, one run a turn.
for (const [turn, [asked, answer]] of [
  ["Plan a launch for the spring", "Three weeks: announce, demo, open sign-ups."],
  ["Who should present the demo?", "The team that built it, in ten minutes."],
  ["Write the announcement", "Spring launch: see it live, then try it yourself."],
].entries()) {
  const before = threads.get("launch")?.messages ?? [];
  const said = [
    { id: randomUUID(), role: "user", content: asked },
    { id: randomUUID(), role: "assistant", content: answer },
  ];
  store("launch", [...before, ...said], asked, Date.now() - (3 - turn) * 20 * 60_000);
}

function json(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

/** Fail a thread's load as `how` says: a status, or a sign-in page in place of the thread. */
function failLoad(res, how) {
  setTimeout(() => {
    if (how === "page") {
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end("<!doctype html><title>Sign in</title>");
    } else {
      json(res, Number(how), { error: how === "401" ? "signed out" : "unavailable" });
    }
  }, FAIL_MS);
}

async function answer(res, body, source) {
  const { threadId, runId } = body;
  const posted = body.messages ?? [];
  const history = [...(source?.messages ?? []), ...posted];
  const asked = posted.filter((message) => message.role === "user").at(-1)?.content ?? "";
  const turns = history.filter((message) => message.role === "user").length;
  const chunks = ["I was sent ", `${turns} of your turns, `, `the last one "${asked}".`];
  const messageId = randomUUID();
  // Stored before the run says it finished, which is when the page reads the thread.
  const said = { id: messageId, role: "assistant", content: chunks.join("") };
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  });
  const write = (event) => res.write(`data: ${JSON.stringify(event)}\n\n`);
  write({ type: "RUN_STARTED", threadId, runId });
  write({ type: "TEXT_MESSAGE_START", messageId, role: "assistant" });
  for (const delta of chunks) {
    write({ type: "TEXT_MESSAGE_CONTENT", messageId, delta });
    await new Promise((resolve) => setTimeout(resolve, CHUNK_MS));
  }
  write({ type: "TEXT_MESSAGE_END", messageId });
  store(threadId, [...history, said], asked, Date.now(), source?.run_id ?? null);
  write({ type: "RUN_FINISHED", threadId, runId, outcome: { type: "success" } });
  res.end();
}

function run(req, res, source) {
  let body = "";
  req.on("data", (chunk) => {
    body += chunk;
  });
  req.on("end", () => {
    const input = JSON.parse(body);
    if (source !== undefined && source.thread_id !== input.threadId && threads.has(input.threadId)) {
      json(res, 409, { error: "this thread is another conversation", run_id: source.run_id });
      return;
    }
    answer(res, input, source);
  });
}

/** `how` is the status to fail with, `late`, or `never` for no answer. */
function capabilities(res, how) {
  const served = () => json(res, 200, { contractVersion: 1, surfaces: ["threads", "runs"] });
  if (how === undefined) {
    served();
  } else if (how === "late") {
    setTimeout(served, LATE_MS);
  } else if (how !== "never") {
    failLoad(res, how);
  }
}

/** Answer a request under /checkpoints/; false for any other path. */
export function runCheckpointsRoute(req, res, path) {
  if (!path.startsWith(MOUNT)) {
    return false;
  }
  const continued = CONTINUE.exec(path);
  const threadId = THREAD.exec(path)?.[1];
  const row = threadId === undefined ? undefined : threads.get(decodeURIComponent(threadId));
  if (req.method === "POST" && path === `${MOUNT}agent/`) {
    run(req, res, undefined);
  } else if (req.method === "POST" && continued !== null) {
    const source = runs.find((each) => each.run_id === continued[1]);
    if (source === undefined) {
      json(res, 404, { error: "no resumable run", run_id: continued[1] });
    } else {
      run(req, res, source);
    }
  } else if (path === `${MOUNT}capabilities/`) {
    capabilities(res, req.headers["x-demo-document"]);
  } else if (path === `${MOUNT}agent/runs/`) {
    json(res, 200, { runs: runs.map(({ messages: _, ...listed }) => listed) });
  } else if (path === `${MOUNT}threads/`) {
    const listed = [...threads.entries()].sort(([, a], [, b]) => b.updatedAt - a.updatedAt);
    json(res, 200, {
      threads: listed.map(([id, each]) => ({
        thread_id: id,
        title: each.title,
        updated_at: new Date(each.updatedAt).toISOString(),
        preview: each.messages.at(-1)?.content ?? "",
      })),
    });
  } else if (req.method === "POST" && ELSEWHERE.test(path)) {
    const id = decodeURIComponent(ELSEWHERE.exec(path)[1]);
    const asked = "And who books the room?";
    const said = [
      { id: randomUUID(), role: "user", content: asked },
      { id: randomUUID(), role: "assistant", content: "Dana does, by Thursday." },
    ];
    store(id, [...(threads.get(id)?.messages ?? []), ...said], asked);
    json(res, 200, {});
  } else if (req.method === "GET" && threadId !== undefined && req.headers["x-demo-load"]) {
    failLoad(res, req.headers["x-demo-load"]);
  } else if (row === undefined) {
    json(res, 404, { error: "no such thread" });
  } else if (req.method === "DELETE") {
    threads.delete(decodeURIComponent(threadId));
    res.writeHead(204);
    res.end();
  } else {
    json(res, 200, { messages: row.messages });
  }
  return true;
}
