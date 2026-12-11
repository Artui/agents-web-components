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
// django-ag-ui 0.102.0 sends them. Subject "46" is a run that dies after it
// starts and "47" a regenerate that does: each sends RUN_STARTED, then only
// django-ag-ui's heartbeat comments, as a dead run behind a live connection
// does. Like django-ag-ui 0.104.0, the dead regenerate keeps the stored answer.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const RECORDED = JSON.parse(
  readFileSync(join(HERE, "..", "tests", "fixtures", "answers.json"), "utf8"),
);
const ANSWER = "/answers/answers/explain-event/";
const EVENTS = `${ANSWER}events/`;
const STEP_MS = 120;
const HEARTBEAT = ": django-ag-ui heartbeat\n\n";
const HEARTBEAT_MS = 1000;
const GENERATED = JSON.parse(RECORDED.getDone.body).text;
const stored = new Map();

/** The text a recorded run's stream writes: its content deltas, in order. */
function streamedText(captured) {
  return captured.body
    .split("\n\n")
    .filter((frame) => frame.startsWith("data: "))
    .map((frame) => JSON.parse(frame.slice(6)))
    .filter((event) => event.type === "TEXT_MESSAGE_CONTENT")
    .map((event) => event.delta)
    .join("");
}

/** A recorded stored-answer body, with the text this subject last generated. */
function withText(captured, text) {
  return {
    ...captured,
    body: JSON.stringify({ ...JSON.parse(captured.body), text }),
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
  if (path === ANSWER && req.method === "GET") {
    const subject = new URL(req.url, "http://demo").searchParams.get("subject");
    send(
      res,
      subject === "running"
        ? RECORDED.sharedGetRunning
        : stored.has(subject)
          ? withText(RECORDED.getDone, stored.get(subject))
          : RECORDED.get404,
    );
    return true;
  }
  if (path === ANSWER && req.method === "POST") {
    void body(req).then((asked) => {
      const fresh = !stored.has(asked.subject);
      if (asked.subject === "46" || (asked.subject === "47" && asked.regenerate === true)) {
        stall(res, RECORDED.postRegenerate);
      } else if (asked.regenerate === true) {
        stored.set(asked.subject, streamedText(RECORDED.postRegenerate));
        void trickle(res, RECORDED.postRegenerate);
      } else if (fresh) {
        stored.set(asked.subject, GENERATED);
        void trickle(res, RECORDED.postStream);
      } else {
        send(res, withText(RECORDED.postCurrent, stored.get(asked.subject)));
      }
    });
    return true;
  }
  if (path === EVENTS && req.method === "GET") {
    const subject = new URL(req.url, "http://demo").searchParams.get("subject");
    void trickle(res, subject === "running" ? RECORDED.sharedEventsReplay : RECORDED.eventsReplay);
    return true;
  }
  return false;
}
