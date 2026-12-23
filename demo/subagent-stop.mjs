// The server behind the subagent-stop scenario: runs whose sub-agents work until
// the user stops one, and the two routes that stop them, as django-ag-ui 0.114.0
// serves them, under /stop/ so the other demo servers are left alone.
//
// - GET  /stop/threads/                                    an empty thread list
// - GET  /stop/threads/<id>/                               no stored messages
// - POST /stop/agent/                                      a run, by its prompt (below)
// - POST /stop/threads/<id>/delegations/<call>/stop/       no body, 202
// - POST /stop/threads/<id>/tasks/<task>/cancel/           {"force"}, 202
//
// "delegate to two" runs two plain delegations at once; "in the background" one
// task whose delegating call settles at once; "older server" one plain delegation
// with no stoppable step, so no Stop; "refuse a stop" one whose stop is answered
// 404 not_live_here. An accepted stop is reported on the still-open stream, and
// the sub-agent takes a moment to unwind before it closes as cancelled. A
// sub-agent nobody stops finishes after a minute.

const AGENT = "/stop/agent/";
const THREADS =
  /^\/stop\/threads\/(?:([^/]+)\/(?:(delegations|tasks)\/([^/]+)\/(stop|cancel)\/)?)?$/;
// Longer than demo/check-reset.mjs waits for the text to hold still.
const STEP_EVERY = 3000;
const STEPS = 20;

/** The live delegations, by call id and, for a task, by task id too. */
const live = new Map();

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const emit = (res, event) => res.write(`data: ${JSON.stringify(event)}\n\n`);

function text(res, messageId, delta) {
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
      ...fields,
    },
  });
}

function result(child, content) {
  emit(child.res, {
    type: "TOOL_CALL_RESULT",
    messageId: `${child.call}-result`,
    toolCallId: child.call,
    content,
  });
}

/** Close a delegation once, stopped or finished. */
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
    stopped
      ? {
          type: "SUBAGENT_ERROR",
          subagentRunId,
          message: `${child.agent} was cancelled`,
          code: "cancelled",
        }
      : { type: "SUBAGENT_FINISHED", subagentRunId },
  );
  if (child.taskId === undefined) {
    result(
      child,
      stopped
        ? `A person stopped the sub-agent '${child.agent}' before it finished; there is no result.`
        : "Three passages mention settlement.",
    );
  }
  child.done();
}

/** Open one delegation and work until it is stopped or out of steps. */
function delegate(res, agent, { task = false, stoppable = true, refuse = false } = {}) {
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
    parentToolCallId: call,
  });
  live.set(call, child);
  if (stoppable) {
    step(child, "stoppable", "working");
  }
  if (task) {
    child.taskId = `task-${call}`;
    live.set(child.taskId, child);
    step(child, "backgrounded", "moved to the background", {
      task: { taskId: child.taskId, reason: "requested" },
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
          { tool: { ...tool, ok: calling ? null : true } },
        );
      }
    }
    if (!child.stopping) {
      close(child, false);
    }
  })();
  return over;
}

function body(req, then) {
  let raw = "";
  req.on("data", (chunk) => {
    raw += chunk;
  });
  req.on("end", () => then(JSON.parse(raw || "{}")));
}

function run(req, res) {
  body(req, async ({ threadId, runId, messages }) => {
    const prompt = String(messages?.at(-1)?.content ?? "");
    res.writeHead(200, { "content-type": "text/event-stream" });
    emit(res, { type: "RUN_STARTED", threadId, runId });
    if (/background/i.test(prompt)) {
      await delegate(res, "researcher", { task: true });
    } else if (/older server/i.test(prompt)) {
      await delegate(res, "researcher", { stoppable: false });
    } else if (/refuse/i.test(prompt)) {
      await delegate(res, "researcher", { refuse: true });
    } else {
      await Promise.all([delegate(res, "researcher"), delegate(res, "auditor")]);
    }
    text(res, `${runId}-done`, "That is every sub-agent accounted for.");
    emit(res, { type: "RUN_FINISHED", threadId, runId });
    res.end();
  });
}

function control(req, res, id, action) {
  body(req, async ({ force }) => {
    const child = live.get(id);
    const answer = (status, value) =>
      res
        .writeHead(status, { "content-type": "application/json" })
        .end(JSON.stringify({ [action === "stop" ? "delegation_id" : "task_id"]: id, ...value }));
    if (child === undefined) {
      answer(404, {
        error: "the run has no running delegation by that id",
        reason: action === "stop" ? "no_delegation" : "no_task",
      });
      return;
    }
    if (child.refuse) {
      answer(404, { error: "the thread's run is not live here", reason: "not_live_here" });
      return;
    }
    if (child.stopping) {
      answer(409, { error: "the delegation is already stopping", reason: "stopping" });
      return;
    }
    const atOnce = action === "stop" || force === true;
    child.stopping = atOnce;
    answer(202, action === "stop" ? { stop_requested: true } : { cancel_requested: true, forced: atOnce });
    // The server's steps follow the acknowledgement, on the run's stream.
    await sleep(400);
    if (action === "cancel") {
      step(child, "cancel_requested", "cancellation requested by you", {
        task: { taskId: child.taskId, forced: atOnce, source: "user" },
      });
    }
    if (atOnce) {
      step(child, "stop_requested", "stop requested by you", { source: "user" });
    }
    await sleep(atOnce ? 1500 : 6000);
    close(child, true);
  });
}

/** Answer a /stop/ request; false for any other path. */
export function subagentStopRoute(req, res, path) {
  if (req.method === "POST" && path === AGENT) {
    process.stdout.write(`subagent-stop ${req.method} ${req.url}\n`);
    run(req, res);
    return true;
  }
  const match = THREADS.exec(path);
  if (match === null) {
    return false;
  }
  process.stdout.write(`subagent-stop ${req.method} ${req.url}\n`);
  const [, threadId, , id, action] = match;
  if (action !== undefined && req.method === "POST") {
    control(req, res, decodeURIComponent(id), action);
  } else if (threadId === undefined) {
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ threads: [] }));
  } else if (req.method === "GET") {
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ messages: [] }));
  } else {
    res.writeHead(204).end();
  }
  return true;
}
