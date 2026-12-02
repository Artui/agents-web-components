// The server behind the answer demo: a django-ag-ui answers mount under
// /answers/, replaying the bodies recorded from the released server in
// tests/fixtures/answers.json, so the page shows what a real mount sends.
//
// - GET  /answers/answers/explain-event/?subject=<id>  the stored answer, or 404
// - POST /answers/answers/explain-event/              the run's stream, word by word
// - GET  /answers/threads/<id>/events/?after=0         a running answer's run log
//
// Subject "42" has no answer until the first open writes one; "running" is an
// answer another tab is writing, which the element follows through events/.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const RECORDED = JSON.parse(
  readFileSync(join(HERE, "..", "tests", "fixtures", "answers.json"), "utf8"),
);
const ANSWER = "/answers/answers/explain-event/";
const EVENTS = /^\/answers\/threads\/[^/]+\/events\/$/;
const STEP_MS = 120;
const stored = new Set();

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
        ? RECORDED.getRunning
        : stored.has(subject)
          ? RECORDED.getDone
          : RECORDED.get404,
    );
    return true;
  }
  if (path === ANSWER && req.method === "POST") {
    void body(req).then((asked) => {
      const fresh = !stored.has(asked.subject);
      stored.add(asked.subject);
      if (asked.regenerate === true) {
        void trickle(res, RECORDED.postRegenerate);
      } else if (fresh) {
        void trickle(res, RECORDED.postStream);
      } else {
        send(res, RECORDED.postCurrent);
      }
    });
    return true;
  }
  if (EVENTS.test(path) && req.method === "GET") {
    void trickle(res, RECORDED.eventsReplay);
    return true;
  }
  return false;
}
