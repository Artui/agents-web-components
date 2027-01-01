// Event "49" of the answer demo: an answers mount whose runs outlive their
// request, as django-ag-ui's AnswersServer(detach=True) is. Closing the page's
// request does not end the run, so only the cancel route does:
//
// - POST /answers/answers/explain-event/cancel/  202, or 404 with no run in progress
//
// As on the real server the run acts on a cancel only when it next renews its
// lease, here every three seconds, and then stores nothing. It ends as a whole
// one does, with RUN_FINISHED, so only the missing stored answer tells. A run that
// completes first stores its answer whatever the cancel said.
import { randomUUID } from "node:crypto";
import RECORDED from "../tests/fixtures/answers.json" with { type: "json" };
import CUT from "../tests/fixtures/cancelled_answer.json" with { type: "json" };

export const DETACHED_SUBJECT = "49";
const STEP_MS = 900;
const LEASE_MS = 3000;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** The run in progress: the frames it has logged, and whether a cancel was recorded. */
let run = null;

/** The run id a recorded stream carries. */
const idOf = (body) => /"runId": ?"([^"]+)"/.exec(body)[1];

/** End the run: from here the answer's GET says what is stored. */
function end(own) {
  own.ended = true;
  if (run === own) run = null;
}

/** Write the run to its end, whoever is reading, and store it unless a cancel ended it. */
async function write(captured, store) {
  const own = { id: randomUUID(), log: [], cancelled: false, ended: false };
  run = own;
  const lease = setInterval(() => {
    if (own.cancelled) end(own);
  }, LEASE_MS);
  // Each run has its own id, as on a real server: a stored answer is known by it.
  const written = { ...captured, body: captured.body.replaceAll(idOf(captured.body), own.id) };
  for (const frame of written.body.split(/(?<=\n\n)/)) {
    if (own.log.length > 0) await wait(STEP_MS);
    if (own.ended) break;
    own.log.push(frame);
  }
  clearInterval(lease);
  if (own.ended) return;
  store(written);
  end(own);
}

/** The event that django-ag-ui 0.150.0 ends a cancelled run with, as recorded. */
const CUT_END = CUT.cancelledStream.body.split(/(?<=\n\n)/).findLast((frame) => frame !== "");

/** Send a run's log from its start, then what it adds. */
async function follow(res, own) {
  res.writeHead(200, { "Content-Type": RECORDED.postStream.content_type });
  let sent = 0;
  while (!own.ended || sent < own.log.length) {
    if (sent < own.log.length) res.write(own.log[sent++]);
    else await wait(50);
  }
  if (!own.log.at(-1).includes("RUN_FINISHED")) res.write(CUT_END.replaceAll(idOf(CUT_END), own.id));
  res.end();
}

/** The answer's GET while a run is in progress, or null: then what is stored answers. */
export const detachedRunning = () => (run === null ? null : RECORDED.getRunning);

export function startDetached(res, captured, store) {
  if (run !== null) {
    res.writeHead(409, { "Content-Type": "application/json" });
    res.end(RECORDED.post409.body);
    return;
  }
  void write(captured, store);
  void follow(res, run);
}

export function followDetached(res) {
  if (run === null) {
    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(RECORDED.get404.body);
    return;
  }
  void follow(res, run);
}

export function cancelDetached(res, subject) {
  const found = subject === DETACHED_SUBJECT && run !== null;
  const threadId = JSON.parse(RECORDED.getRunning.body).thread_id;
  if (found) run.cancelled = true;
  const answer = found
    ? { thread_id: threadId, cancel_requested: true }
    : { error: "the answer has no run in progress", thread_id: threadId };
  res.writeHead(found ? 202 : 404, { "Content-Type": "application/json" });
  res.end(JSON.stringify(answer));
}
