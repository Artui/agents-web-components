// Holds a hosted demo page's own scripts until the service worker that stands in for
// demo/mock-server.mjs answers its requests. The build (scripts/build-pages-demo.mjs)
// puts this import before each of them; `make demo` has a server and never loads it.
const PING_MS = 10_000;

function explain(reason) {
  const note = document.createElement("p");
  note.setAttribute("role", "alert");
  note.style.cssText =
    "position:fixed;inset:0 0 auto;z-index:99;margin:0;padding:12px 16px;background:#7f1d1d;color:#fff;font:15px system-ui";
  note.textContent = `This demo's scripted agent runs in a service worker, and it could not start here (${reason}). Private windows often block them. Try a normal window, or run "make demo" from a clone.`;
  document.body.prepend(note);
}

async function ready() {
  const workers = navigator.serviceWorker;
  if (workers === undefined) throw new Error("this browser has none");
  const root = new URL("./", import.meta.url);
  await workers.register(new URL("worker.js", root), { scope: root.pathname, updateViaCache: "none" });
  const { active } = await workers.ready;
  if (workers.controller === null) {
    // A first visit, or a forced reload, which goes past the worker.
    const controlled = new Promise((resolve) => {
      workers.addEventListener("controllerchange", resolve, { once: true });
    });
    active.postMessage("claim");
    if (workers.controller === null) await controlled;
  }
  // A browser stops an idle worker, and the server's threads and runs go with it.
  setInterval(() => workers.controller?.postMessage("ping"), PING_MS);
}

try {
  await ready();
} catch (error) {
  explain(error.message);
  throw error;
}
