// Starts the server a demo check runs against, and goes on only once that server is the one
// holding the port: a check that reaches another worktree's server tests its page, not its own.
import { spawn } from "node:child_process";
import { connect } from "node:net";

const SIGNALS = { SIGHUP: 129, SIGINT: 130, SIGTERM: 143 };

const answers = (host, port) =>
  new Promise((resolve) => {
    const socket = connect({ host, port });
    socket.once("error", () => resolve(false));
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
  });

/**
 * Runs `script`, which has to print its own address once it listens. Returns what stops it;
 * it is stopped too when this process exits or is interrupted. If it exits by itself later,
 * the process exits non-zero, since the port is then free for anyone to answer on.
 */
export async function startDemoServer(script, port, { env = {}, readyWithin = 15_000 } = {}) {
  const failure = (reason) => `${script} on port ${port}: ${reason}. PORT=<a free port> picks another.`;
  // Both loopbacks: a browser may take either for a .localhost name, and binding one of them
  // succeeds while another server holds the other.
  const taken = await Promise.all(["127.0.0.1", "::1"].map((host) => answers(host, port)));
  if (taken.includes(true)) throw new Error(failure("another server already answers there"));

  const server = spawn(process.execPath, [script], {
    env: { ...process.env, ...env, PORT: String(port) },
    stdio: ["ignore", "pipe", "inherit"],
  });
  const kill = () => server.kill();
  process.once("exit", kill);
  const interrupts = Object.entries(SIGNALS).map(([signal, code]) => [signal, () => process.exit(code)]);
  for (const [signal, interrupt] of interrupts) process.once(signal, interrupt);
  const stop = () => {
    server.removeAllListeners("exit");
    process.off("exit", kill);
    for (const [signal, interrupt] of interrupts) process.off(signal, interrupt);
    kill();
  };

  // Its own ready line, not an answer on the port, which anyone could have given.
  const address = new RegExp(`:${port}(?!\\d)`);
  try {
    await new Promise((resolve, reject) => {
      const late = setTimeout(() => reject(new Error(failure("the server never listened"))), readyWithin);
      let printed = "";
      const read = (chunk) => {
        printed += chunk;
        if (!address.test(printed)) return;
        clearTimeout(late);
        // Still read, and dropped: a full pipe would stall the server.
        server.stdout.off("data", read).resume();
        resolve();
      };
      server.stdout.on("data", read);
      server.once("exit", (code, signal) => {
        clearTimeout(late);
        reject(new Error(failure(`the server exited (${signal ?? `code ${code}`}) before it listened`)));
      });
    });
  } catch (error) {
    stop();
    throw error;
  }
  server.removeAllListeners("exit");
  server.once("exit", (code, signal) => {
    console.error(failure(`the server exited (${signal ?? `code ${code}`}) during the check`));
    process.exit(1);
  });
  return stop;
}
