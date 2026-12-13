// Serves the built demo as GitHub Pages does, under its base and as files alone, for the
// checks and for a look: `node demo/pages/static-server.mjs`, after `make demo-pages`.
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const DIR =
  process.env.DEMO_DIR ??
  join(dirname(fileURLToPath(import.meta.url)), "..", "..", "build", "pages-demo");
const BASE = "/agents-web-components/demo/";
const PORT = Number(process.env.PORT ?? 5174);
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css" };

createServer(async (req, res) => {
  const { pathname } = new URL(req.url, "http://demo");
  const file = pathname.endsWith("/") ? `${pathname}index.html` : pathname;
  try {
    if (req.method !== "GET" || !file.startsWith(BASE)) throw new Error("not a published file");
    const data = await readFile(join(DIR, normalize(`/${file.slice(BASE.length)}`)));
    res.writeHead(200, { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream" });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end("not found");
  }
}).listen(PORT, "127.0.0.1", () => {
  process.stdout.write(`hosted demo: http://127.0.0.1:${PORT}${BASE}\n`);
});
