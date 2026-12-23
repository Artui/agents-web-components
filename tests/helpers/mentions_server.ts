import recorded from "../fixtures/mentions.json";

type Name = keyof typeof recorded.answers;

/** The recorded answer called `name`, as a response. */
export function mentionsAnswer(name: Name): Response {
  const { status, body } = recorded.answers[name];
  return Response.json(body, { status });
}

/**
 * A `fetch` over the recorded mentions answers: the triggers, and for a search
 * the recorded one whose offer the text narrows. `searches` holds each search
 * as it was sent; `next` answers the next one in place of the recording. Any
 * other request is an agent run, whose body goes in `runs`.
 */
export class MentionsServer {
  readonly searches: URLSearchParams[] = [];
  readonly requests: string[] = [];
  readonly runs: { messages: { content: unknown; metadata?: Record<string, unknown> }[] }[] = [];
  readonly next: (() => Response | Promise<Response>)[] = [];

  readonly fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = new URL(String(input), "http://page.test");
    this.requests.push(`${url.pathname}${url.search}`);
    if (url.pathname !== "/agent/mentions/") {
      return this.#run(init);
    }
    const trigger = url.searchParams.get("trigger");
    if (trigger === null) {
      return mentionsAnswer("triggers");
    }
    this.searches.push(url.searchParams);
    const planned = this.next.shift();
    if (planned !== undefined) {
      return planned();
    }
    const offered = recorded.answers[trigger === "people" ? "suggestions" : "threads"].body;
    const asked = (url.searchParams.get("q") as string).toLowerCase();
    return Response.json(offered.filter(({ label }) => label.toLowerCase().includes(asked)));
  };

  #run(init?: RequestInit): Response {
    this.runs.push(JSON.parse(String(init?.body)));
    const events = [
      { type: "RUN_STARTED", threadId: "t1", runId: "r1" },
      { type: "RUN_FINISHED", threadId: "t1", runId: "r1" },
    ];
    return new Response(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(""), {
      headers: { "Content-Type": "text/event-stream" },
    });
  }
}
