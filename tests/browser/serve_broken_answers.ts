import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { TestProject } from "vitest/node";

declare module "vitest" {
  interface ProvidedContext {
    /** Where `serve_broken_answers.ts` listens, without a trailing slash. */
    brokenAnswers: string;
  }
}

const HALF = [
  { type: "RUN_STARTED", threadId: "t1", runId: "r1" },
  { type: "TEXT_MESSAGE_START", messageId: "m1", role: "assistant" },
  { type: "TEXT_MESSAGE_CONTENT", messageId: "m1", delta: "Half of an answer" },
  // The client hands a delta on when the next one arrives, so this one only shows the first.
  { type: "TEXT_MESSAGE_CONTENT", messageId: "m1", delta: ", and" },
]
  .map((event) => `data: ${JSON.stringify(event)}\n\n`)
  .join("");

/**
 * A server whose answers a test cannot fake, because the browser has to lose them itself: `/drop`
 * hangs up midway, and `/hold` sends the same half and then nothing.
 */
export default async function serveBrokenAnswers(
  project: TestProject,
): Promise<() => Promise<void>> {
  const server = createServer((req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "*");
    if (req.method === "OPTIONS") {
      res.writeHead(204).end();
      return;
    }
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    res.write(HALF);
    if (req.url === "/drop") {
      // Late enough that the page has read the half, and with no last chunk: a lost connection.
      setTimeout(() => res.socket?.destroy(), 200);
    }
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  project.provide("brokenAnswers", `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  return () => {
    server.closeAllConnections();
    return new Promise((done) => server.close(() => done()));
  };
}
