import type { AbstractAgent, HttpAgent } from "@ag-ui/client";

/**
 * Have each request of `agent` wait for what `held` then gives, if anything. A Stop ends the wait,
 * and the request is not made. An agent that is not an HTTP one is left as it is.
 */
export function holdRequests(agent: AbstractAgent, held: () => Promise<unknown> | undefined): void {
  const http = agent as AbstractAgent & Partial<Pick<HttpAgent, "fetch">>;
  const send = http.fetch?.bind(agent);
  if (send === undefined) {
    return;
  }
  http.fetch = (url, init) => {
    const wait = held();
    if (wait === undefined) {
      return send(url, init);
    }
    const signal = init?.signal;
    const stopped = new Promise<void>((resolve) => {
      // A signal that has aborted already fires no more.
      if (signal?.aborted) {
        resolve();
      }
      signal?.addEventListener("abort", () => resolve(), { once: true });
    });
    return Promise.race([wait, stopped]).then(() => {
      signal?.throwIfAborted();
      return send(url, init);
    });
  };
}
