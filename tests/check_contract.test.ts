import { execFileSync, spawnSync } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const REPO = resolve(import.meta.dirname, "..");
const SCRIPT = join(REPO, "scripts", "check-contract");
const COPIED = [
  "docs/contract/index.md",
  "docs/contract/versions.json",
  ...readdirSync(join(REPO, "docs/contract"))
    .filter((name) => name.endsWith(".schema.json"))
    .map((name) => `docs/contract/${name}`),
  "src/core/capabilities_document.ts",
];

type Schema = {
  $id: string;
  $defs: { row: { required: string[]; description?: string; properties: Record<string, unknown> } };
};

let root = "";

function run(...args: string[]): { code: number | null; stderr: string } {
  const result = spawnSync("python3", [SCRIPT, "--root", root, ...args], { encoding: "utf8" });
  return { code: result.status, stderr: result.stderr };
}

function path(relative: string): string {
  return join(root, relative);
}

function edit(relative: string, change: (text: string) => string): void {
  writeFileSync(path(relative), change(readFileSync(path(relative), "utf8")));
}

function editSchema(change: (schema: Schema) => void): void {
  edit("docs/contract/threads.schema.json", (text) => {
    const schema = JSON.parse(text) as Schema;
    change(schema);
    return JSON.stringify(schema, null, 2);
  });
}

function bump(to: number): void {
  edit("src/core/capabilities_document.ts", (text) =>
    text.replace(/^const CONTRACT_VERSION = \d+;/m, `const CONTRACT_VERSION = ${to};`),
  );
  edit("docs/contract/index.md", (text) =>
    text.replace(
      /current contract version is \*\*\d+\*\*/,
      `current contract version is **${to}**`,
    ),
  );
}

function saveBase(): string {
  const base = join(root, "base-versions.json");
  cpSync(path("docs/contract/versions.json"), base);
  return base;
}

function git(...args: string[]): void {
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd: root });
}

describe("scripts/check-contract", () => {
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "check-contract-"));
    for (const relative of COPIED) {
      mkdirSync(join(root, relative, ".."), { recursive: true });
      cpSync(join(REPO, relative), path(relative));
    }
  });
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it("passes on the repository as it stands", () => {
    expect(run()).toEqual({ code: 0, stderr: "" });
  });

  it("fails a required-part edit with no contractVersion bump, even after --write", () => {
    const base = saveBase();
    editSchema((schema) => schema.$defs.row.required.push("status"));

    expect(run().stderr).toContain("does not match the schemas");
    const written = run("--write", "--base-file", base);
    expect(written.code).toBe(1);
    expect(written.stderr).toContain("without a contractVersion bump: threads.schema.json");
  });

  it("passes the same edit once the version rises in the source and index.md", () => {
    const base = saveBase();
    editSchema((schema) => schema.$defs.row.required.push("status"));
    bump(2);

    expect(run("--write", "--base-file", base)).toEqual({ code: 0, stderr: "" });
    expect(JSON.parse(readFileSync(path("docs/contract/versions.json"), "utf8"))).toMatchObject({
      contractVersion: 2,
    });
  });

  it("needs no bump for a wording edit or a new schema", () => {
    const base = saveBase();
    editSchema((schema) => {
      schema.$defs.row.description = "Reworded.";
    });
    writeFileSync(
      path("docs/contract/new-surface.schema.json"),
      JSON.stringify({
        $id: "https://raw.githubusercontent.com/Artui/agents-web-components/main/docs/contract/new-surface.schema.json",
        type: "object",
      }),
    );

    expect(run("--write", "--base-file", base)).toEqual({ code: 0, stderr: "" });
  });

  it("keeps a property named description, which is part of the contract", () => {
    const base = saveBase();
    editSchema((schema) => {
      schema.$defs.row.properties["description"] = { type: "string" };
    });

    expect(run("--write", "--base-file", base).stderr).toContain("without a contractVersion bump");
  });

  it("refuses a removed schema with no bump, and a version that goes down", () => {
    const base = saveBase();
    rmSync(path("docs/contract/threads.schema.json"));
    expect(run("--write", "--base-file", base).stderr).toContain("threads.schema.json");

    bump(0);
    expect(run("--write", "--base-file", base).stderr).toContain("went down from 1 to 0");
  });

  it("refuses an index.md, versions.json or $id that disagrees", () => {
    edit("docs/contract/index.md", (text) => text.replace("version is **1**", "version is **3**"));
    edit("docs/contract/versions.json", (text) =>
      text.replace('"contractVersion": 1', '"contractVersion": 5'),
    );
    editSchema((schema) => {
      schema.$id = "https://example.com/threads.schema.json";
    });

    const { code, stderr } = run();
    expect(code).toBe(1);
    expect(stderr).toContain("index.md states contract version 3");
    expect(stderr).toContain("versions.json says contractVersion 5");
    expect(stderr).toContain("threads.schema.json: $id is not");
  });

  it("refuses a source without CONTRACT_VERSION", () => {
    edit("src/core/capabilities_document.ts", (text) =>
      text.replace("const CONTRACT_VERSION", "let V"),
    );
    expect(run().stderr).toContain("no `const CONTRACT_VERSION");
  });

  it("reads the base from a git ref, and treats a ref without versions.json as no base", () => {
    git("init", "-q");
    git("add", "-A");
    git("commit", "-q", "-m", "base");
    editSchema((schema) => schema.$defs.row.required.push("status"));
    expect(run("--write", "--base-ref", "HEAD").code).toBe(1);

    rmSync(path("docs/contract/versions.json"));
    git("add", "-A");
    git("commit", "-q", "-m", "no versions");
    expect(run("--write", "--base-ref", "HEAD")).toEqual({ code: 0, stderr: "" });
  });

  it("refuses a base ref that does not resolve, rather than checking against no base", () => {
    git("init", "-q");
    git("add", "-A");
    git("commit", "-q", "-m", "base");

    const { code, stderr } = run("--base-ref", "origin/nope");
    expect(code).toBe(1);
    expect(stderr).toContain("base ref origin/nope does not resolve");
  });
});

describe("the npm package ships the contract schemas", () => {
  it("lists every schema in files, and the packed tarball carries them", () => {
    const pkg = JSON.parse(readFileSync(join(REPO, "package.json"), "utf8"));
    expect(pkg.files).toContain("docs/contract/*.schema.json");

    const packed = JSON.parse(
      execFileSync("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], {
        cwd: REPO,
        encoding: "utf8",
      }),
    ) as { files: { path: string }[] }[];
    const paths = packed[0]?.files.map((file) => file.path) ?? [];
    expect(paths).toEqual(
      expect.arrayContaining([
        "docs/contract/threads.schema.json",
        "docs/contract/capabilities.schema.json",
      ]),
    );
    expect(paths).not.toContain("docs/contract/versions.json");
  }, 30_000);
});
