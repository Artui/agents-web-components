// The server behind the answer demo: a django-ag-ui answers mount under
// /answers/, replaying the bodies recorded from the released server in
// tests/fixtures/answers.json, so the page shows what a real mount sends.
//
// - GET  /answers/answers/explain-event/?subject=<id>          the stored answer, or 404
// - POST /answers/answers/explain-event/                      the run's stream, word by word
// - GET  /answers/answers/explain-event/events/?subject=<id>  a running answer's run log
//
// Subject "42" has no answer until the first open writes one; "running" is a
// shared answer another reader is writing, which the element follows through
// events/ and then shows without Regenerate, since its bodies say
// can_regenerate: false. The recorded bodies carry run_id and message_id, as
// django-ag-ui 0.102.0 sends them. Subject "48" is refused the first time it is written, and
// every answer about it takes a while. Subject "46" is a run that dies after it
// starts and "47" a regenerate that does: each sends RUN_STARTED, then only
// django-ag-ui's heartbeat comments, as a dead run behind a live connection
// does. Like django-ag-ui 0.104.0, the dead regenerate keeps the stored answer.
// A stored body names the run and the message that wrote it, so the page's GET
// after a stream takes its date. Subject "49" has runs that outlive their request, and the
// cancel route that ends them: detached-answers.mjs.
import RECORDED from "../tests/fixtures/answers.json" with { type: "json" };
import {
  cancelDetached,
  DETACHED_SUBJECT,
  detachedRunning,
  followDetached,
  startDetached,
} from "./detached-answers.mjs";

const ANSWER = "/answers/answers/explain-event/";
const EVENTS = `${ANSWER}events/`;
const CANCEL = `${ANSWER}cancel/`;
const STEP_MS = 120;
const HEARTBEAT = ": django-ag-ui heartbeat\n\n";
const HEARTBEAT_MS = 1000;
const SLOW_MS = 2000;
const stored = new Map();
/** Whether the first try to write subject "48" was refused. */
let refused = false;

/** What a server stores of a recorded run: its text, and the run and message that wrote it. */
function writtenBy(captured) {
  const events = captured.body
    .split("\n\n")
    .filter((frame) => frame.startsWith("data: "))
    .map((frame) => JSON.parse(frame.slice(6)));
  const said = events.filter((event) => event.type === "TEXT_MESSAGE_CONTENT");
  return {
    text: said.map((event) => event.delta).join(""),
    run_id: events[0].runId,
    message_id: said[0].messageId,
  };
}

/** A recorded stored-answer body, holding what this subject last stored. */
function withStored(captured, answer) {
  return {
    ...captured,
    body: JSON.stringify({ ...JSON.parse(captured.body), ...answer }),
  };
}

function send(res, captured) {
  res.writeHead(captured.status, { "Content-Type": captured.content_type });
  res.end(captured.body);
}

/** Replay a recorded stream one event at a time, so the page draws it growing. */
async function trickle(res, captured) {
  res.writeHead(captured.status, { "Content-Type": captured.content_type });
  for (const frame of captured.body.split(/(?<=\n\n)/)) {
    res.write(frame);
    await new Promise((resolve) => setTimeout(resolve, STEP_MS));
  }
  res.end();
}

/** A run that started and then died: its first event, then heartbeats until the page hangs up. */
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

export function answerRoute(req, res, path) {
  if (path === CANCEL && req.method === "POST") {
    void body(req).then((asked) => cancelDetached(res, asked.subject));
    return true;
  }
  if (path === ANSWER && req.method === "GET") {
    const subject = new URL(req.url, "http://demo").searchParams.get("subject");
    const answer = () => send(
      res,
      subject === "running"
        ? RECORDED.sharedGetRunning
        : subject === DETACHED_SUBJECT && detachedRunning() !== null
          ? detachedRunning()
        : stored.has(subject)
          ? withStored(RECORDED.getDone, stored.get(subject))
          : RECORDED.get404,
    );
    setTimeout(answer, subject === "48" ? SLOW_MS : 0);
    return true;
  }
  if (path === ANSWER && req.method === "POST") {
    void body(req).then((asked) => {
      const fresh = !stored.has(asked.subject);
      if (asked.subject === "46" || (asked.subject === "47" && asked.regenerate === true)) {
        stall(res, RECORDED.postRegenerate);
      } else if (asked.subject === DETACHED_SUBJECT && (fresh || asked.regenerate === true)) {
        const captured = asked.regenerate === true ? RECORDED.postRegenerate : RECORDED.postStream;
        startDetached(res, captured, (run) => stored.set(asked.subject, writtenBy(run)));
      } else if (asked.subject === "48" && !refused) {
        refused = true;
        res.writeHead(500).end();
      } else if (asked.regenerate === true) {
        stored.set(asked.subject, writtenBy(RECORDED.postRegenerate));
        void trickle(res, RECORDED.postRegenerate);
      } else if (fresh) {
        stored.set(asked.subject, writtenBy(RECORDED.postStream));
        void trickle(res, RECORDED.postStream);
      } else {
        send(res, withStored(RECORDED.postCurrent, stored.get(asked.subject)));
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
    void trickle(res, subject === "running" ? RECORDED.sharedEventsReplay : RECORDED.eventsReplay);
    return true;
  }
  return false;
}
