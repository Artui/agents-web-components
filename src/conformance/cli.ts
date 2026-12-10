import { readFileSync } from "node:fs";
import { formatReport } from "./report.js";
import { probe } from "./run_probe.js";
import type { ProbeConfig, ProbeReport, RouteMap } from "./types.js";
import { readContract } from "./utils.js";

/** Where the command writes, and the probe it runs: the process's own in the built command. */
export interface CliIo {
  readonly stdout: (text: string) => void;
  readonly stderr: (text: string) => void;
  readonly probe?: (config: ProbeConfig) => Promise<ProbeReport>;
}

const USAGE = `usage: agui-conformance [--endpoint URL] [--data-threads-url URL] ... [options]

Each surface's URL is given under its gate attribute, as on the element:
GATES
Options:
  --config FILE         a JSON object of the same keys, as the element's attributes
  --header "Name: value" sent on every request (repeatable); a csrftoken cookie is
                        echoed as X-CSRFToken on writes
  --param name=value    a value for a route's {name} placeholder (repeatable)
  --no-run              skip the run POST (level 0 then reads untested)
  --writes              also send the routes that write (create, rename, delete)
  --level N             exit 1 unless level N is reached
  --json                print the report as JSON
`;

class UsageError extends Error {}

function pair(text: string, separator: string, flag: string): [string, string] {
  const at = text.indexOf(separator);
  if (at <= 0) {
    throw new UsageError(`${flag} takes "name${separator}value", not "${text}"`);
  }
  return [text.slice(0, at).trim(), text.slice(at + separator.length).trim()];
}

function parse(argv: readonly string[], gates: ReadonlySet<string>) {
  const urls: Record<string, string> = {};
  const headers: Record<string, string> = {};
  const params: Record<string, string> = {};
  const options = {
    run: true,
    writes: false,
    json: false,
    help: false,
    level: undefined as number | undefined,
  };
  const args = [...argv];
  const value = (flag: string): string => {
    const next = args.shift();
    if (next === undefined) {
      throw new UsageError(`${flag} needs a value`);
    }
    return next;
  };
  while (args.length > 0) {
    const flag = args.shift() as string;
    const gate = flag.slice(2);
    if (flag === "--help" || flag === "-h") {
      options.help = true;
    } else if (flag === "--no-run") {
      options.run = false;
    } else if (flag === "--writes") {
      options.writes = true;
    } else if (flag === "--json") {
      options.json = true;
    } else if (flag === "--level") {
      const level = Number(value(flag));
      if (!Number.isInteger(level) || level < 0) {
        throw new UsageError("--level takes a whole number from 0");
      }
      options.level = level;
    } else if (flag === "--header") {
      const [name, text] = pair(value(flag), ":", flag);
      headers[name] = text;
    } else if (flag === "--param") {
      const [name, text] = pair(value(flag), "=", flag);
      params[name] = text;
    } else if (flag === "--config") {
      const config: unknown = JSON.parse(readFileSync(value(flag), "utf8"));
      if (config === null || typeof config !== "object" || Array.isArray(config)) {
        throw new UsageError("--config takes a JSON object");
      }
      for (const [key, url] of Object.entries(config)) {
        if (!gates.has(key) || typeof url !== "string") {
          throw new UsageError(`--config: "${key}" is not a gate attribute with a URL`);
        }
        urls[key] ??= url;
      }
    } else if (flag.startsWith("--") && gates.has(gate)) {
      urls[gate] = value(flag);
    } else {
      throw new UsageError(`unknown option ${flag}`);
    }
  }
  return { urls, headers, params, ...options };
}

/** Run the command over `argv`; the exit code is 0, 1 on any failure or a level not met, 2 on usage. */
export async function main(argv: readonly string[], io: CliIo): Promise<number> {
  const map = readContract("surfaces.json") as RouteMap;
  const gates = new Set(Object.values(map.surfaces).map((surface) => surface.gate));
  let parsed: ReturnType<typeof parse>;
  try {
    parsed = parse(argv, gates);
  } catch (error) {
    io.stderr(`agui-conformance: ${(error as Error).message}\n`);
    return 2;
  }
  const usage = USAGE.replace("GATES", [...gates].map((gate) => `  --${gate}`).join("\n"));
  if (parsed.help) {
    io.stdout(usage);
    return 0;
  }
  if (Object.keys(parsed.urls).length === 0) {
    io.stderr(`agui-conformance: no URL given\n\n${usage}`);
    return 2;
  }
  const report = await (io.probe ?? probe)({
    urls: parsed.urls,
    headers: parsed.headers,
    params: parsed.params,
    run: parsed.run,
    writes: parsed.writes,
  });
  io.stdout(
    parsed.json ? `${JSON.stringify(report, null, 2)}\n` : formatReport(report, parsed.level),
  );
  const met = parsed.level === undefined || (report.level !== null && report.level >= parsed.level);
  return report.ok && met ? 0 : 1;
}
