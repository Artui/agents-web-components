// The thread store behind the "Driving the page" scenario: it keeps each run of the scripted
// agent, and why the page started no further one, as django-ag-ui 0.145.0 does, under /limit/.
//
// - GET    /limit/threads/        the conversations, newest first
// - GET    /limit/threads/<id>/   one, with `stopped` while it stands at the page's round limit
// - PATCH  /limit/threads/<id>/   {"title"}, or {"stopped", "results"} from the page at the limit
// - DELETE /limit/threads/<id>/   204
//
// The bodies are those of tests/fixtures/round_limit.json. POST /limit/agent/ is the agent in
// mock-server.mjs, whose answer `storingRun` listens to.

export const LIMIT_AGENT = "/limit/agent/";
const THREADS = /^\/limit\/threads\/(?:([^/]+)\/)?$/;

/** Thread id to its title, messages, last run, how that run ended, and the page's stop. */
const threads = new Map();

const text = ({ content }) => (typeof content === "string" ? content : "");

/** What each event of a run adds to its thread. */
const KEEP = {
  TEXT_MESSAGE_START: ({ messages }, { messageId }) => {
    messages.push({ id: messageId, role: "assistant", content: "" });
  },
  TEXT_MESSAGE_CONTENT: ({ messages }, { messageId, delta }) => {
    messages.find(({ id }) => id === messageId).content += delta;
  },
  TOOL_CALL_START: ({ messages }, { toolCallId, toolCallName, parentMessageId }) => {
    const call = { id: toolCallId, type: "function", function: { name: toolCallName, arguments: "" } };
    const parent = messages.find(({ id }) => id === parentMessageId);
    if (parent === undefined) {
      messages.push({ id: parentMessageId ?? toolCallId, role: "assistant", toolCalls: [call] });
    } else {
      parent.toolCalls = [...(parent.toolCalls ?? []), call];
    }
  },
  TOOL_CALL_ARGS: (thread, { toolCallId, delta }) => {
    calls(thread).find(({ id }) => id === toolCallId).function.arguments += delta;
  },
  TOOL_CALL_RESULT: ({ messages }, { messageId, toolCallId, content }) => {
    messages.push({ id: messageId, role: "tool", toolCallId, content });
  },
  RUN_FINISHED: (thread) => {
    thread.finished = true;
  },
};

function calls({ messages }) {
  return messages.flatMap(({ toolCalls }) => toolCalls ?? []);
}

/** `res`, which stores what it is written in the run's thread once the run has started. */
export function storingRun(res, { threadId, runId, messages }) {
  const write = res.write.bind(res);
  let thread = null;
  res.write = (chunk) => {
    if (!chunk.startsWith("data: ")) {
      return write(chunk);
    }
    const event = JSON.parse(chunk.slice("data: ".length));
    if (event.type === "RUN_STARTED") {
      const title = threads.get(threadId)?.title ?? text(messages.find(({ role }) => role === "user") ?? {});
      // The run that starts takes the stop of the last one away.
      thread = { title, messages: [...messages], runId, finished: false, stopped: null };
      threads.set(threadId, thread);
    }
    if (thread !== null) {
      thread.updatedAt = Date.now();
      KEEP[event.type]?.(thread, event);
    }
    return write(chunk);
  };
  return res;
}

/** Store the results of a run's last round and why the page stopped there, or say why not. */
function stop(threadId, thread, { stopped, results = [] }) {
  const answer = (status, body) => [status, { ...body, thread_id: threadId }];
  if (stopped.run_id !== thread.runId || !thread.finished) {
    return answer(409, { error: "the thread does not end on that run" });
  }
  const answered = new Set(thread.messages.map(({ toolCallId }) => toolCallId));
  const open = new Set(calls(thread).flatMap(({ id }) => (answered.has(id) ? [] : [id])));
  // The same post again changes nothing.
  if (thread.stopped === null) {
    const unknown = results.map(({ toolCallId }) => toolCallId).filter((id) => !open.has(id));
    if (unknown.length > 0) {
      return answer(400, { error: "that run left no such call open", calls: unknown });
    }
    thread.messages.push(...results.map(({ metadata: _, ...result }) => result));
    thread.stopped = stopped;
  }
  return answer(200, { stopped: thread.stopped });
}

function change(threadId, thread, body) {
  if (body.stopped !== undefined) {
    return stop(threadId, thread, body);
  }
  if (!body.title?.trim()) {
    return [400, { error: "a non-empty 'title' is required" }];
  }
  thread.title = body.title;
  return [200, { thread_id: threadId, title: thread.title }];
}

/** Answer a request under /limit/threads/; false for any other path. */
export function roundLimitRoute(req, res, path) {
  const route = THREADS.exec(path);
  if (route === null) {
    return false;
  }
  const json = (status, body) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(body));
  };
  if (route[1] === undefined) {
    const rows = [...threads].sort(([, a], [, b]) => b.updatedAt - a.updatedAt);
    json(200, {
      threads: rows.map(([id, { title, updatedAt, messages }]) => ({
        thread_id: id,
        title,
        updated_at: new Date(updatedAt).toISOString(),
        preview: text(messages.findLast((each) => each.role !== "tool" && text(each) !== "") ?? {}),
      })),
    });
    return true;
  }
  const threadId = decodeURIComponent(route[1]);
  const thread = threads.get(threadId);
  if (req.method === "DELETE") {
    threads.delete(threadId);
    res.writeHead(204);
    res.end();
  } else if (thread === undefined) {
    json(404, { error: "not found" });
  } else if (req.method === "PATCH") {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("end", () => json(...change(threadId, thread, JSON.parse(body))));
  } else {
    const { messages, stopped } = thread;
    json(200, {
      thread_id: threadId,
      messages,
      guides_offered: [],
      ...(stopped === null ? {} : { stopped }),
    });
  }
  return true;
}
