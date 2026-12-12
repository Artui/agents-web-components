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
  "docs/contract/surfaces.json",
  ...readdirSync(join(REPO, "docs/contract"))
    .filter((name) => name.endsWith(".schema.json"))
    .map((name) => `docs/contract/${name}`),
  "src/core/capabilities_document.ts",
];

type Schema = {
  $id: string;
  $defs: {
    row: { required: string[]; description?: string; properties: Record<string, unknown> };
    [name: string]: unknown;
  };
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
  edit("docs/contract/surfaces.json", (text) =>
    text.replace(/"contractVersion": \d+/, `"contractVersion": ${to}`),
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

  it("keeps a required property named description, which is part of the contract", () => {
    editSchema((schema) => {
      schema.$defs.row.required.push("description");
      schema.$defs.row.properties["description"] = { type: "string" };
    });
    run("--write");
    const base = saveBase();
    editSchema((schema) => {
      schema.$defs.row.properties["description"] = { type: "number" };
    });

    expect(run("--write", "--base-file", base).stderr).toContain("without a contractVersion bump");
  });

  it("needs no bump to add, retype or remove an optional key", () => {
    const base = saveBase();
    editSchema((schema) => {
      schema.$defs.row.properties["colour"] = { type: "string" };
      schema.$defs.row.properties["status"] = { type: "number" };
      delete schema.$defs.row.properties["reason"];
    });

    expect(run("--write", "--base-file", base)).toEqual({ code: 0, stderr: "" });
  });

  it("needs no bump for the first optional key of an object that stated none", () => {
    editSchema((schema) => {
      schema.$defs["bare"] = { type: "object" };
    });
    run("--write");
    const base = saveBase();
    editSchema((schema) => {
      schema.$defs["bare"] = { type: "object", properties: { note: { type: "string" } } };
    });

    expect(run("--write", "--base-file", base)).toEqual({ code: 0, stderr: "" });
  });

  it("fails a required key whose type changes", () => {
    const base = saveBase();
    editSchema((schema) => {
      schema.$defs.row.properties["title"] = { type: "number" };
    });

    expect(run("--write", "--base-file", base).stderr).toContain("without a contractVersion bump");
  });

  describe("inside a required key's object", () => {
    function nest(inner: Record<string, unknown>, required: string[]): void {
      editSchema((schema) => {
        schema.$defs.row.required.push("owner");
        schema.$defs.row.properties["owner"] = { type: "object", required, properties: inner };
      });
    }

    let base = "";
    beforeEach(() => {
      nest({ id: { type: "string" } }, ["id"]);
      run("--write");
      base = saveBase();
      editSchema((schema) => {
        schema.$defs.row.required.pop();
      });
    });

    it("needs no bump for a new optional key", () => {
      nest({ id: { type: "string" }, name: { type: "string" } }, ["id"]);
      expect(run("--write", "--base-file", base)).toEqual({ code: 0, stderr: "" });
    });

    it("fails a new required key, and a required one retyped", () => {
      nest({ id: { type: "string" }, name: { type: "string" } }, ["id", "name"]);
      expect(run("--write", "--base-file", base).stderr).toContain("threads.schema.json");

      editSchema((schema) => {
        schema.$defs.row.required.pop();
      });
      nest({ id: { type: "number" } }, ["id"]);
      expect(run("--write", "--base-file", base).stderr).toContain("threads.schema.json");
    });
  });

  it.each([
    [
      "the type of a key required only under a condition",
      '"text": { "type": "string" }',
      '"text": { "type": "number" }',
    ],
    ["the condition itself", '"const": "done"', '"const": "running"'],
  ])("fails a change to %s", (_what, from, to) => {
    run("--write");
    const base = saveBase();
    edit("docs/contract/answers.schema.json", (text) => {
      expect(text).toContain(from);
      return text.replace(from, to);
    });

    expect(run("--write", "--base-file", base).stderr).toContain("answers.schema.json");
  });

  it.each(["allOf", "anyOf", "oneOf", "else", "dependentRequired"])(
    "counts a key that %s requires as required",
    (keyword) => {
      const branch = { required: ["status"] };
      const value =
        keyword === "else"
          ? branch
          : keyword === "dependentRequired"
            ? { title: ["status"] }
            : [branch];
      editSchema((schema) => Object.assign(schema.$defs.row, { [keyword]: value }));
      run("--write");
      const base = saveBase();
      editSchema((schema) => {
        schema.$defs.row.properties["status"] = { type: "number" };
      });

      expect(run("--write", "--base-file", base).stderr).toContain("threads.schema.json");
    },
  );

  it("hashes a not whole, so a property it names cannot change unseen", () => {
    editSchema((schema) =>
      Object.assign(schema.$defs.row, { not: { properties: { status: { const: "gone" } } } }),
    );
    run("--write");
    const base = saveBase();
    editSchema((schema) =>
      Object.assign(schema.$defs.row, { not: { properties: { status: { const: "lost" } } } }),
    );

    expect(run("--write", "--base-file", base).stderr).toContain("threads.schema.json");
  });

  it("states the tools catalog's optional result key with no bump", () => {
    const read = () =>
      JSON.parse(readFileSync(path("docs/contract/tools.schema.json"), "utf8")) as {
        $defs: { entry: { required: string[]; properties: Record<string, unknown> } };
      };
    const stated = read();
    expect(stated.$defs.entry.properties).toHaveProperty("result");
    expect(stated.$defs.entry.required).not.toContain("result");

    const without = read();
    delete without.$defs.entry.properties["result"];
    writeFileSync(path("docs/contract/tools.schema.json"), JSON.stringify(without));
    run("--write");
    const base = saveBase();
    writeFileSync(path("docs/contract/tools.schema.json"), JSON.stringify(stated));

    expect(run("--write", "--base-file", base)).toEqual({ code: 0, stderr: "" });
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

  describe("over the route map", () => {
    const MAP = "docs/contract/surfaces.json";

    beforeEach(() => {
      git("init", "-q");
      git("add", "-A");
      git("commit", "-q", "-m", "base");
    });

    it("needs no bump for a map unchanged since the base", () => {
      const base = saveBase();

      expect(run("--write", "--base-ref", "HEAD")).toEqual({ code: 0, stderr: "" });
      expect(run("--write", "--base-file", base)).toEqual({ code: 0, stderr: "" });
    });

    it.each([
      ["changed", () => edit(MAP, (text) => text.replace('"level": 1', '"level": 2'))],
      ["deleted", () => rmSync(path(MAP))],
    ])("needs the bump for a map %s, against a base ref and a base file alike", (_what, change) => {
      const base = saveBase();
      change();

      const why = "without a contractVersion bump: surfaces.json";
      expect(run("--write", "--base-ref", "HEAD").stderr).toContain(why);
      expect(run("--write", "--base-file", base).stderr).toContain(why);
    });

    it("needs no bump where the base records no map", () => {
      rmSync(path(MAP));
      run("--write");
      const base = saveBase();

      expect(run("--write", "--base-file", base)).toEqual({ code: 0, stderr: "" });
    });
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

  it("hashes a base ref's schemas itself, so digests an older rule recorded still compare", () => {
    edit("docs/contract/versions.json", (text) =>
      text.replace(/sha256:[0-9a-f]{64}/g, `sha256:${"0".repeat(64)}`),
    );
    git("init", "-q");
    git("add", "-A");
    git("commit", "-q", "-m", "base");

    expect(run("--write", "--base-ref", "HEAD")).toEqual({ code: 0, stderr: "" });
  });

  it("keeps the recorded digest of a schema the base ref does not hold", () => {
    git("init", "-q");
    git("add", "-A");
    git("rm", "-q", "--cached", "docs/contract/threads.schema.json");
    git("commit", "-q", "-m", "base");
    rmSync(path("docs/contract/threads.schema.json"));

    expect(run("--write", "--base-ref", "HEAD").stderr).toContain("threads.schema.json");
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
