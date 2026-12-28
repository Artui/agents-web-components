// @vitest-environment node
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer as createHttpServer } from "node:http";
import { createServer, type Server } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startDemoServer } from "../demo/start-demo-server.mjs";

const LISTEN = `
  import { createServer } from "node:http";
  import { writeFileSync } from "node:fs";
  const port = Number(process.env.PORT);
  createServer((req, res) => res.end("own")).listen(port, "127.0.0.1", () => {
    writeFileSync(process.env.PID_FILE, String(process.pid));
    console.log("up: http://127.0.0.1:" + port);
  });
`;

const listen = (host: string, port = 0): Promise<Server> =>
  new Promise((resolve, reject) => {
    const server = createServer((socket) => socket.end());
    server.once("error", reject);
    server.listen(port, host, () => resolve(server));
  });
const portOf = (server: Server): number => (server.address() as { port: number }).port;
const close = (server: Server): Promise<unknown> => new Promise((done) => server.close(done));
const freePort = async (): Promise<number> => {
  const server = await listen("127.0.0.1");
  const port = portOf(server);
  await close(server);
  return port;
};
const alive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

describe("startDemoServer", () => {
  let dir: string;
  const script = (source: string): string => {
    const path = join(dir, "server.mjs");
    writeFileSync(path, source);
    return path;
  };
  const env = () => ({ PID_FILE: join(dir, "pid") });
  const pid = (): number => Number(readFileSync(join(dir, "pid"), "utf8"));

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "demo-server-"));
  });
  afterEach(() => {
    vi.restoreAllMocks();
    rmSync(dir, { recursive: true, force: true });
  });

  it("starts the server on the port and stops it", async () => {
    const port = await freePort();
    const stop = await startDemoServer(script(LISTEN), port, { env: env() });
    expect(await (await fetch(`http://127.0.0.1:${port}`)).text()).toBe("own");
    stop();
    await vi.waitFor(() => expect(alive(pid())).toBe(false));
  });

  it.each(["127.0.0.1", "::1"])("refuses a port another server holds on %s", async (host) => {
    const other = await listen(host);
    const port = portOf(other);
    await expect(startDemoServer(script(LISTEN), port, { env: env() })).rejects.toThrow(
      `port ${port}: another server already answers there`,
    );
    expect(() => pid()).toThrow();
    await close(other);
  });

  it("refuses when its server exits before it listens", async () => {
    const port = await freePort();
    await expect(startDemoServer(script("process.exit(3);"), port)).rejects.toThrow(
      `port ${port}: the server exited (code 3) before it listened`,
    );
  });

  it("stops a server that never says it listens", async () => {
    const port = await freePort();
    const silent = script(`
      import { writeFileSync } from "node:fs";
      writeFileSync(process.env.PID_FILE, String(process.pid));
      setInterval(() => {}, 1000);
    `);
    await expect(startDemoServer(silent, port, { env: env(), readyWithin: 2000 })).rejects.toThrow(
      `port ${port}: the server never listened`,
    );
    await vi.waitFor(() => expect(alive(pid())).toBe(false));
  });

  it("ends the check when its server exits during it", async () => {
    const exit = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const port = await freePort();
    const stop = await startDemoServer(script(LISTEN), port, { env: env() });
    process.kill(pid(), "SIGKILL");
    await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(1));
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining(`port ${port}: the server exited (SIGKILL)`),
    );
    stop();
  });

  it("keeps the scenario check off another server", { timeout: 60_000 }, async () => {
    const other = createHttpServer((_, res) => res.end("another worktree"));
    await new Promise<void>((done) => other.listen(0, "127.0.0.1", done));
    const port = portOf(other);
    const check = spawn(process.execPath, ["demo/check-reset.mjs"], {
      env: { ...process.env, PORT: String(port), HOSTED: "", BROWSER: "", SHARD: "1/1" },
    });
    let said = "";
    check.stderr.on("data", (chunk) => {
      said += chunk;
    });
    const code = await new Promise((done) => check.once("close", done));
    other.closeAllConnections();
    await close(other);
    expect(said).toContain(`port ${port}: another server already answers there`);
    expect(code).toBe(1);
  });
});
