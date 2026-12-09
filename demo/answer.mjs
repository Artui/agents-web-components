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
// can_regenerate: false. Stored bodies carry run_id and message_id, taken from the
// recorded run, which the element reads when a server sends them.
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

/** The run and message ids the recorded run names, as a body that sends them carries them. */
function recordedIds(captured) {
  const events = captured.body
    .split("\n\n")
    .filter((frame) => frame.includes("data: "))
    .map((frame) => JSON.parse(frame.slice(frame.indexOf("data: ") + 6)));
  return {
    run_id: events.find((event) => event.type === "RUN_STARTED").runId,
    message_id: events.find((event) => event.type === "TEXT_MESSAGE_START").messageId,
  };
}
const IDS = recordedIds(RECORDED.postStream);

/** A recorded stored-answer body, with the text this subject last generated. */
function withText(captured, text) {
  return {
    ...captured,
    body: JSON.stringify({ ...JSON.parse(captured.body), ...IDS, text }),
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
      if (asked.regenerate === true) {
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
