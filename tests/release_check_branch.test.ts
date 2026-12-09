// @vitest-environment node
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const SCRIPT = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "scripts",
  "release-publish.sh",
);

/** The Makefile's `RELEASE_VERSION_FILES`, which the real phase is run with. */
const VERSION_FILES = "src/version.ts|^export const VERSION[^=]*= *";

const VERSION_MISMATCH = "version files report 1.0.0, expected 1.1.0";
const PACKAGE_MISMATCH = "package.json reports 1.0.0, expected 1.1.0";
const NO_SECTION = "CHANGELOG.md has no [1.1.0] section";
const TAG_EXISTS = "tag v1.1.0 already exists";
const NOT_RELEASE = "is not release/X.Y.Z[-suffix]";
const ALL_MESSAGES = [VERSION_MISMATCH, PACKAGE_MISMATCH, NO_SECTION, TAG_EXISTS, NOT_RELEASE];

interface Tree {
  /** What `src/version.ts` and `package.json` report. */
  version?: string;
  packageVersion?: string;
  /** The text under the `## [1.1.0]` heading; null leaves the heading out. */
  section?: string | null;
  tag?: boolean;
  /** Leave `src/version.ts` out altogether. */
  noVersionFile?: boolean;
}

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function git(cwd: string, ...args: string[]): void {
  const done = spawnSync("git", ["-c", "commit.gpgsign=false", ...args], { cwd, encoding: "utf8" });
  expect(done.status, done.stderr).toBe(0);
}

/** A scratch repo holding a copy of the script and the three files it reads. */
function makeTree({
  version = "1.1.0",
  packageVersion = "1.1.0",
  section = "- Something.",
  tag = false,
  noVersionFile = false,
}: Tree = {}): string {
  const dir = mkdtempSync(join(tmpdir(), "release-check-"));
  dirs.push(dir);
  mkdirSync(join(dir, "src"));
  mkdirSync(join(dir, "scripts"));
  copyFileSync(SCRIPT, join(dir, "scripts", "release-publish.sh"));
  if (!noVersionFile) {
    writeFileSync(join(dir, "src", "version.ts"), `export const VERSION: string = "${version}";\n`);
  }
  writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "x", version: packageVersion }));
  const heading = section === null ? "" : `## [1.1.0] - 2026-12-09\n\n${section}\n\n`;
  writeFileSync(
    join(dir, "CHANGELOG.md"),
    `# Changelog\n\n## [Unreleased]\n\n${heading}## [1.0.0] - 2026-12-01\n\n- The first.\n`,
  );
  git(dir, "init", "-q");
  git(dir, "add", ".");
  git(dir, "-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-q", "-m", "init");
  if (tag) git(dir, "tag", "v1.1.0");
  return dir;
}

/** A bare repo wired in as `origin`, optionally holding `v1.1.0` that the clone lacks. */
function addOrigin(dir: string, withTag: boolean): string {
  const origin = mkdtempSync(join(tmpdir(), "release-origin-"));
  dirs.push(origin);
  git(dir, "clone", "-q", "--bare", ".", origin);
  if (withTag) git(origin, "tag", "v1.1.0");
  git(dir, "remote", "add", "origin", origin);
  return origin;
}

/** The phase as the Makefile runs it; the branch only ever comes through the environment. */
function check(dir: string, branch: string | undefined, ...args: string[]) {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PACKAGE_NAME: "@artooi/agents-web-components",
    VERSION_FILES,
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_CONFIG_NOSYSTEM: "1",
  };
  delete env["RELEASE_BRANCH"];
  delete env["GITHUB_OUTPUT"];
  if (branch !== undefined) env["RELEASE_BRANCH"] = branch;
  const done = spawnSync("bash", ["scripts/release-publish.sh", "check-branch", ...args], {
    cwd: dir,
    env,
    encoding: "utf8",
  });
  return { status: done.status, out: `${done.stdout}${done.stderr}` };
}

/** Every message the case expects appears and no other one does. */
function expectOnly(out: string, expected: string[]): void {
  for (const message of ALL_MESSAGES) {
    if (expected.includes(message)) expect(out).toContain(message);
    else expect(out).not.toContain(message);
  }
}

describe("release-publish.sh check-branch", () => {
  it("passes a tree whose files, heading and tag agree with the branch", () => {
    const { status, out } = check(makeTree(), "release/1.1.0");
    expect(out).toContain("release/1.1.0 is ready to release 1.1.0");
    expectOnly(out, []);
    expect(status).toBe(0);
  });

  it("passes a suffixed branch, checking its leading version", () => {
    const { status, out } = check(makeTree(), "release/1.1.0-rc1");
    expect(out).toContain("is ready to release 1.1.0");
    expect(status).toBe(0);
  });

  it("fails a stale src/version.ts", () => {
    const { status, out } = check(makeTree({ version: "1.0.0" }), "release/1.1.0");
    expectOnly(out, [VERSION_MISMATCH]);
    expect(status).toBe(1);
  });

  it("fails a stale package.json", () => {
    const { status, out } = check(makeTree({ packageVersion: "1.0.0" }), "release/1.1.0");
    expectOnly(out, [PACKAGE_MISMATCH]);
    expect(status).toBe(1);
  });

  it("fails a CHANGELOG with no heading for the version", () => {
    const { status, out } = check(makeTree({ section: null }), "release/1.1.0");
    expectOnly(out, [NO_SECTION]);
    expect(status).toBe(1);
  });

  it("fails a CHANGELOG whose heading has an empty section", () => {
    const { status, out } = check(makeTree({ section: "" }), "release/1.1.0");
    expectOnly(out, [NO_SECTION]);
    expect(status).toBe(1);
  });

  it("fails when the tag already exists", () => {
    const { status, out } = check(makeTree({ tag: true }), "release/1.1.0");
    expectOnly(out, [TAG_EXISTS]);
    expect(status).toBe(1);
  });

  it.each([
    ["a branch that is not a release", "main"],
    ["a version missing its patch", "release/1.1"],
    ["text glued onto the version", "release/1.1.0x"],
    ["a fourth version part", "release/1.1.0.1"],
    ["text glued before the branch", "xrelease/1.1.0"],
    ["a fully qualified ref", "refs/heads/release/1.1.0"],
    ["no branch at all", undefined],
    ["an empty branch", ""],
  ])("fails %s, naming the branch rule and checking nothing else", (_name, branch) => {
    const { status, out } = check(makeTree({ version: "1.0.0", tag: true }), branch);
    expectOnly(out, [NOT_RELEASE]);
    expect(status).toBe(1);
  });

  it("finds a tag that only the remote holds", () => {
    const dir = makeTree();
    addOrigin(dir, true);
    const { status, out } = check(dir, "release/1.1.0");
    expectOnly(out, [TAG_EXISTS]);
    expect(status).toBe(1);
  });

  it("passes when the remote holds no tag for the version", () => {
    const dir = makeTree();
    addOrigin(dir, false);
    const { status, out } = check(dir, "release/1.1.0");
    expectOnly(out, []);
    expect(status).toBe(0);
  });

  it("takes the branch from the environment only, never from an argument", () => {
    const { status, out } = check(makeTree(), undefined, "release/1.1.0");
    expectOnly(out, [NOT_RELEASE]);
    expect(status).toBe(1);
  });

  it("reports every failure at once, not the first", () => {
    const tree = makeTree({ version: "1.0.0", packageVersion: "1.0.0", section: null, tag: true });
    const { status, out } = check(tree, "release/1.1.0");
    expectOnly(out, [VERSION_MISMATCH, PACKAGE_MISMATCH, NO_SECTION, TAG_EXISTS]);
    expect(status).toBe(1);
  });

  it("reports an unreadable version file without skipping the other checks", () => {
    const { status, out } = check(makeTree({ noVersionFile: true, tag: true }), "release/1.1.0");
    expect(out).toContain("version source not found: src/version.ts");
    expectOnly(out, [TAG_EXISTS]);
    expect(status).toBe(1);
  });
});
