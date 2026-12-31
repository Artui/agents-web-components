// What demo/mock-server.mjs uses of Node, for a service worker. The hosted demo's
// build (scripts/build-pages-demo.mjs) bundles the mock server with every `node:`
// import resolved to this file, so the hosted demo runs the server `make demo` runs.
//
// `createServer(handler).listen()` becomes a `fetch` listener: each request under
// BASE that names no published file is handed to the handler as a Node-shaped
// request and response, with BASE taken off its path.

// Written by the build: the demo's path on its host, without the last slash, and the
// published paths, which the network answers.
import { BASE, FILES } from "demo:published";
import { REMOTE_ORIGIN } from "../remote-images.mjs";

export const process = { env: { DEMO_BASE: BASE }, stdout: { write() {} } };

// ── Requests and responses ───────────────────────────────────────────────────

class Emitter {
  #listeners = new Map();
  on(name, listener) {
    this.#listeners.set(name, [...(this.#listeners.get(name) ?? []), listener]);
    return this;
  }
  emit(name, value) {
    for (const listener of this.#listeners.get(name) ?? []) listener(value);
  }
}

// A handler either adds chunks to a string or keeps them as bytes, as with a Buffer.
class Chunk extends Uint8Array {
  toString() {
    return new TextDecoder().decode(this);
  }
}

class DemoRequest extends Emitter {
  constructor(request, url) {
    super();
    this.method = request.method;
    this.url = url;
    this.headers = Object.fromEntries(request.headers);
  }
  resume() {}
}

class DemoResponse extends Emitter {
  #controller;
  #closed = false;
  constructor() {
    super();
    this.body = new ReadableStream({
      start: (controller) => {
        this.#controller = controller;
      },
      cancel: () => this.close(),
    });
    this.head = new Promise((resolve) => {
      this.writeHead = (status, headers = {}) => {
        resolve({ status, headers });
        return this;
      };
      // Hung up: with nothing sent, the page's fetch rejects as a network failure, and
      // midway, reading the answer's body does.
      this.destroy = () => {
        resolve({ status: 0 });
        if (!this.#closed) this.#controller.error(new TypeError("network error"));
        this.close();
      };
    });
  }
  write(data) {
    if (!this.#closed) {
      this.#controller.enqueue(typeof data === "string" ? new TextEncoder().encode(data) : data);
    }
  }
  end(data) {
    if (this.#closed) return;
    if (data !== undefined) this.write(data);
    this.#controller.close();
    this.close();
  }
  /** Over, by `end` or because the page hung up: Node emits `close` for both. */
  close() {
    if (this.#closed) return;
    this.#closed = true;
    this.emit("close");
  }
}

const BODILESS = [204, 302, 304];

async function respond(handler, request, url, res) {
  const req = new DemoRequest(request, url);
  res.on("close", () => req.emit("close"));
  request.signal.addEventListener("abort", () => res.close());
  handler(req, res);
  const sent = new Chunk(await request.arrayBuffer());
  if (sent.length > 0) req.emit("data", sent);
  req.emit("end");
  const { status, headers } = await res.head;
  if (status === 0) return Response.error();
  // The server's own "no such file". Just after a release the old worker still answers, and
  // the new pages ask for files published since it was built, so the network is asked too.
  if (status === 404 && headers["Content-Type"] === undefined && request.method === "GET") {
    return fetch(request);
  }
  return new Response(BODILESS.includes(status) ? null : res.body, { status, headers });
}

export function createServer(handler) {
  return {
    listen() {
      self.addEventListener("install", () => self.skipWaiting());
      self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
      // From worker-ready.js: a page loaded past the worker asks to be claimed, and every
      // open page says now and then that it is there, which keeps the server's state alive.
      self.addEventListener("message", (event) => {
        if (event.data === "claim") event.waitUntil(self.clients.claim());
      });
      self.addEventListener("fetch", (event) => {
        const url = new URL(event.request.url);
        if (url.origin === REMOTE_ORIGIN) {
          // The other server of the remote image scenarios, which nothing else answers for.
          const res = new DemoResponse();
          event.respondWith(respond(handler, event.request, url.pathname + url.search, res));
          return;
        }
        if (url.origin !== self.location.origin || !url.pathname.startsWith(`${BASE}/`)) return;
        const path = url.pathname.slice(BASE.length);
        if (FILES.includes(path)) return;
        const res = new DemoResponse();
        event.respondWith(respond(handler, event.request, path + url.search, res));
        event.waitUntil(new Promise((resolve) => res.on("close", resolve)));
      });
    },
  };
}

// ── The rest of what the server imports ──────────────────────────────────────

export const randomUUID = () => crypto.randomUUID();

/** Not SHA-1: a stable tag for an ETag, which is all the demo hashes for. */
export function createHash() {
  const seeds = [0x811c9dc5, 0x01000193];
  const hash = {
    update(text) {
      for (let i = 0; i < text.length; i += 1) {
        seeds[0] = Math.imul(seeds[0] ^ text.charCodeAt(i), 0x01000193);
        seeds[1] = Math.imul(seeds[1] ^ text.charCodeAt(i), 0x5bd1e995);
      }
      return hash;
    },
    digest: () => seeds.map((seed) => (seed >>> 0).toString(16).padStart(8, "0")).join(""),
  };
  return hash;
}

// Reached only for a file that was not published, which the server answers with a 404.
export const readFile = async (path) => {
  throw new Error(`${path} is not in the hosted demo`);
};
export const networkInterfaces = () => ({});
export const fileURLToPath = () => "/demo/mock-server.mjs";
export const dirname = (path) => path.slice(0, path.lastIndexOf("/"));
export const join = (...parts) => parts.join("/");
