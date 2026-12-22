// @vitest-environment node
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPT = join(ROOT, "scripts", "release-publish.sh");
const PACKAGE = "@artooi/agents-web-components";
const VERSION_URL = "https://registry.npmjs.org/@artooi%2Fagents-web-components/1.1.0";
const TARBALL_URL = `https://registry.npmjs.org/${PACKAGE}/-/agents-web-components-1.1.0.tgz`;
const PUBLISH = "pnpm publish --no-git-checks --access public";
const REFUSED = `${PACKAGE} 1.1.0 is on npm, but not known to be this commit's build`;
const NO_ANSWER = `could not tell whether ${PACKAGE} 1.1.0 is on npm`;

/** Every command that would reach the network or run the suite. `git` and `node` are real. */
const STUBS: Record<string, string> = {
  pnpm: `
if [[ "$1" == build ]]; then mkdir -p dist; echo built >dist/index.js; fi
if [[ "$1" == pack ]]; then
    [[ -f dist/index.js && "$2" == --out ]] || exit 1
    printf 'our tar' | gzip -1 >"$3"
fi`,
  gh: `
if [[ "$1 $2" == "release view" ]]; then
    [[ -n "$RELEASE_IS_DRAFT" ]] || exit 1
    [[ "$*" == *isDraft* ]] && echo "$RELEASE_IS_DRAFT"
fi
exit 0`,
  curl: `
url="\${!#}"
while (($#)); do
    [[ "$1" == -o ]] && out="$2"
    shift
done
if [[ "$url" == *.tgz ]]; then
    [[ -f "$REGISTRY_TARBALL" ]] || exit 22
    cp "$REGISTRY_TARBALL" "$out"
else
    printf '%s' "$REGISTRY_BODY" >"$out"
    printf '%s' "$REGISTRY_STATUS"
fi`,
  sleep: "",
};

let root: string;
let repo: string;
let origin: string;

function git(cwd: string, ...args: string[]): void {
  const done = spawnSync("git", args, { cwd, encoding: "utf8", env: environment() });
  expect(done.status, done.stderr).toBe(0);
}

function environment(): NodeJS.ProcessEnv {
  return {
    ...process.env,
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_AUTHOR_NAME: "t",
    GIT_AUTHOR_EMAIL: "t@example.com",
    GIT_COMMITTER_NAME: "t",
    GIT_COMMITTER_EMAIL: "t@example.com",
  };
}

function setVersion(version: string): void {
  writeFileSync(join(repo, "src", "version.ts"), `export const VERSION: string = "${version}";\n`);
  writeFileSync(join(repo, "package.json"), JSON.stringify({ name: PACKAGE, version }));
  writeFileSync(
    join(repo, "CHANGELOG.md"),
    `# Changelog\n\n## [Unreleased]\n\n## [${version}] - 2026-12-09\n\n- Something.\n`,
  );
}

/** A later merge that leaves the version alone. */
function merge(): void {
  git(repo, "commit", "-q", "--allow-empty", "-m", "unreleased");
}

/** `HEAD` sets 1.1.0 over a tagged 1.0.0, and `origin` is a real remote of its own. */
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "release-publish-"));
  repo = join(root, "repo");
  origin = join(root, "origin.git");
  mkdirSync(join(repo, "src"), { recursive: true });
  mkdirSync(join(repo, "scripts"));
  copyFileSync(SCRIPT, join(repo, "scripts", "release-publish.sh"));
  writeFileSync(join(repo, ".gitignore"), "dist/\n.release-metadata/\n");
  git(repo, "init", "-q");
  for (const version of ["1.0.0", "1.1.0"]) {
    setVersion(version);
    git(repo, "add", ".");
    git(repo, "commit", "-q", "-m", version);
    if (version === "1.0.0") git(repo, "tag", "v1.0.0");
  }
  git(root, "clone", "-q", "--bare", repo, origin);
  git(repo, "remote", "add", "origin", origin);
  mkdirSync(join(root, "bin"));
  for (const [name, body] of Object.entries(STUBS)) {
    const path = join(root, "bin", name);
    writeFileSync(path, `#!/usr/bin/env bash\necho "${name} $*" >>"$CALLS"\n${body}\n`);
    chmodSync(path, 0o755);
  }
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

interface Options {
  /** What `gh` says of the release's draft state; empty when there is no release. */
  draft?: string;
  /** The HTTP status the registry answers a version with. */
  status?: string;
  body?: string;
  /** The registry's tarball; null when it cannot be downloaded. */
  tarball?: Buffer | null;
  failsWith?: string;
}

/** Runs one phase, giving the step outputs and the stubbed calls it made. */
function run(phase: string, options: Options = {}) {
  const {
    draft = "",
    status = "404",
    body = JSON.stringify({ version: "1.1.0", dist: { tarball: TARBALL_URL } }),
    tarball = gzipSync("our tar", { level: 9 }),
    failsWith,
  } = options;
  const calls = join(root, "calls");
  const outputs = join(root, "outputs");
  const held = join(root, "held.tgz");
  writeFileSync(calls, "");
  writeFileSync(outputs, "");
  rmSync(held, { force: true });
  if (tarball) writeFileSync(held, tarball);
  const env: NodeJS.ProcessEnv = {
    ...environment(),
    PATH: `${join(root, "bin")}${delimiter}${process.env["PATH"]}`,
    PACKAGE_NAME: PACKAGE,
    VERSION_FILES: "src/version.ts|^export const VERSION[^=]*= *",
    GITHUB_ACTIONS: "true",
    GITHUB_OUTPUT: outputs,
    CALLS: calls,
    RELEASE_IS_DRAFT: draft,
    REGISTRY_STATUS: status,
    REGISTRY_BODY: body,
    REGISTRY_TARBALL: held,
  };
  delete env["DRY_RUN"];
  const done = spawnSync("bash", ["scripts/release-publish.sh", phase], {
    cwd: repo,
    env,
    encoding: "utf8",
  });
  const out = `${done.stdout}${done.stderr}`;
  expect(done.status, out).toBe(failsWith === undefined ? 0 : 1);
  if (failsWith !== undefined) expect(done.stderr).toContain(failsWith);
  const lines = (path: string) => readFileSync(path, "utf8").split("\n").filter(Boolean);
  return {
    outputs: Object.fromEntries(lines(outputs).map((line) => line.split("=", 2))),
    calls: lines(calls),
  };
}

function gates(released: boolean, finalize: boolean, docs: boolean): Record<string, string> {
  return {
    version: "1.1.0",
    released: String(released),
    finalize: String(finalize),
    docs: String(docs),
  };
}

function created(calls: string[]): string[] {
  return calls.filter((call) => call.startsWith("gh release create v1.1.0 "));
}

describe("release-publish.sh on a version with no tag", () => {
  it("runs every step and tags the commit", () => {
    expect(run("prepare").outputs).toEqual(gates(true, true, true));
    expect(created(run("finalize").calls)).toHaveLength(1);
    git(origin, "rev-parse", "--verify", "refs/tags/v1.1.0");
  });

  it("leaves the docs of a newer release in place", () => {
    git(origin, "tag", "v1.2.0");
    expect(run("prepare").outputs).toEqual(gates(true, true, false));
  });

  it("never asks the registry about the commit that set the version", () => {
    const { outputs, calls } = run("prepare", { status: "200", tarball: gzipSync("other") });
    expect(outputs).toEqual(gates(true, true, true));
    expect(calls).toEqual(["pnpm test", "pnpm build"]);
  });

  it("ignores a branch, and a tag in a folder, with the version's name", () => {
    for (const ref of ["refs/heads/v1.1.0", "refs/tags/old/v1.1.0"]) {
      git(repo, "update-ref", ref, "HEAD");
      git(repo, "push", "-q", "origin", ref);
    }
    merge();
    expect(run("prepare").outputs).toEqual(gates(true, true, true));
  });
});

describe("release-publish.sh once the version is tagged", () => {
  it("does nothing for a later merge", () => {
    git(origin, "tag", "v1.1.0");
    merge();
    expect(run("prepare")).toEqual({ outputs: gates(false, false, false), calls: [] });
    expect(run("finalize")).toEqual({ outputs: {}, calls: [] });
  });

  it("finishes the release on a re-run of the tagged commit, without publishing", () => {
    git(origin, "tag", "-a", "v1.1.0", "-m", "1.1.0");
    const { outputs, calls } = run("prepare");
    expect(outputs).toEqual(gates(false, true, true));
    expect(calls).toEqual(["pnpm test", "pnpm build"]);
    const [release, ...rest] = created(run("finalize").calls);
    expect(release).toContain("--notes-file .release-metadata/release-notes.md");
    expect(release).not.toContain("--latest=false");
    expect(rest).toEqual([]);
  });

  it.each([
    ["keeps a published release", "false", 0],
    ["replaces a draft, which nobody can see", "true", 1],
  ])("%s", (_name, draft, creates) => {
    git(origin, "tag", "v1.1.0");
    run("prepare");
    expect(created(run("finalize", { draft }).calls)).toHaveLength(creates);
  });

  it.each(["v1.1.1", "v1.2.0", "v1.10.0", "v2.0.0"])(
    "does not replace %s as the latest",
    (newer) => {
      git(origin, "tag", "v1.1.0");
      git(origin, "tag", newer);
      expect(run("prepare").outputs).toEqual(gates(false, true, false));
      expect(created(run("finalize").calls)[0]).toContain("--latest=false");
    },
  );

  it("does not take a pre-release for a newer version", () => {
    git(origin, "tag", "v1.1.0");
    git(origin, "tag", "v1.2.0-rc1");
    expect(run("prepare").outputs).toEqual(gates(false, true, true));
  });

  it("compares versions by number", () => {
    setVersion("1.10.0");
    git(repo, "tag", "v1.9.1");
    git(repo, "tag", "v1.10.0");
    git(repo, "push", "-q", "origin", "v1.9.1", "v1.10.0");
    expect(run("prepare").outputs).toMatchObject({ version: "1.10.0", docs: "true" });
  });
});

describe("release-publish.sh when a merge finds a version it did not set", () => {
  beforeEach(merge);

  it("releases one that was never published", () => {
    expect(run("prepare").outputs).toEqual(gates(true, true, true));
  });

  it("refuses one npm holds from another commit", () => {
    const { outputs, calls } = run("prepare", {
      status: "200",
      tarball: gzipSync("their tar"),
      failsWith: REFUSED,
    });
    expect(outputs).toEqual({});
    const asked = calls.filter((call) => call.startsWith("curl "));
    expect(asked.map((call) => call.split(" ").at(-1))).toEqual([VERSION_URL, TARBALL_URL]);
    expect(existsSync(join(repo, ".release-metadata"))).toBe(false);
  });

  it("re-runs the merge that published it, however its tarball was compressed", () => {
    expect(run("prepare", { status: "200" }).outputs).toEqual(gates(true, true, true));
    expect(created(run("finalize").calls)).toHaveLength(1);
  });

  it.each([
    ["the tarball cannot be downloaded", { tarball: null }],
    ["the tarball is not a gzip file", { tarball: Buffer.from("<html>") }],
    ["the tarball is cut short", { tarball: gzipSync("our tar").subarray(0, -4) }],
    ["the answer names no tarball", { body: "{}" }],
    ["the answer is not JSON", { body: "<html>" }],
  ])("refuses when %s", (_name, answer) => {
    const { outputs } = run("prepare", { status: "200", failsWith: REFUSED, ...answer });
    expect(outputs).toEqual({});
  });

  it.each(["503", "000", ""])("refuses when the registry answers '%s'", (status) => {
    expect(run("prepare", { status, failsWith: NO_ANSWER }).outputs).toEqual({});
  });

  it("does not take a version file moved into place for a new version", () => {
    writeFileSync(join(repo, "src", "version.ts"), "// elsewhere\n");
    git(repo, "commit", "-q", "-a", "-m", "elsewhere");
    setVersion("1.1.0");
    git(repo, "commit", "-q", "-a", "-m", "back");
    run("prepare", { status: "200", tarball: gzipSync("their tar"), failsWith: REFUSED });
  });
});

describe("release-publish.sh all, on a workstation", () => {
  it("publishes once, and a second run only finishes the release", () => {
    expect(run("all").calls).toContain(PUBLISH);
    const { calls } = run("all");
    expect(calls).not.toContain(PUBLISH);
    expect(created(calls)).toHaveLength(1);
  });

  it("pushes a tag origin refused, without publishing again", () => {
    const hook = join(origin, "hooks", "update");
    writeFileSync(hook, "#!/usr/bin/env bash\nexit 1\n");
    chmodSync(hook, 0o755);
    const refused = run("all", { failsWith: "tag push of v1.1.0 failed" });
    expect(refused.calls).toContain(PUBLISH);
    expect(created(refused.calls)).toEqual([]);
    rmSync(hook);
    const { calls } = run("all", { status: "200" });
    expect(calls).not.toContain(PUBLISH);
    expect(created(calls)).toHaveLength(1);
    git(origin, "rev-parse", "--verify", "refs/tags/v1.1.0");
  });

  it("publishes when only a local tag says the version is out", () => {
    git(repo, "tag", "v1.1.0");
    expect(run("all").calls).toContain(PUBLISH);
  });
});

describe("release.yml", () => {
  /** Each step's name (or action) and the `prepare` output that is its whole `if:`. */
  function steps(): [string, string[]][] {
    const workflow = readFileSync(join(ROOT, ".github", "workflows", "release.yml"), "utf8");
    return workflow
      .split("\n      - ")
      .slice(1)
      .map((step) => {
        const [first = ""] = step.split("\n");
        const name = first.replace(/^(name|uses): /, "").replace(/@.*/, "");
        const condition = /^ {8}if: (.*)$/m.exec(step)?.[1] ?? "";
        const gate = /^steps\.prepare\.outputs\.(\w+) == 'true'$/.exec(condition)?.[1];
        return [name, condition ? [gate ?? condition] : []];
      });
  }

  it("gates each step on its own output, and all the docs deploy needs on docs", () => {
    expect(steps()).toEqual([
      ["actions/checkout", []],
      ["pnpm/action-setup", []],
      ["actions/setup-node", []],
      ["Install", []],
      ["Install Playwright Chromium", []],
      ["Prepare release (version check, test, build dist)", []],
      ["Build the hosted demo", ["docs"]],
      ["Publish to npm", ["released"]],
      ["Tag + GitHub Release", ["finalize"]],
      ["astral-sh/setup-uv", ["docs"]],
      ["Deploy docs to gh-pages", ["docs"]],
    ]);
  });
});
