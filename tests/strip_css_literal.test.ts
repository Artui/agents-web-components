// biome-ignore-all lint/suspicious/noTemplateCurlyInString: these strings are template-literal source text, holes included.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { type BuildOptions, build, type Plugin } from "esbuild";
import { describe, expect, it } from "vitest";
import { LIBRARY, stripStylesheetLiterals, VENDORED_BUNDLES } from "../esbuild.config.mjs";
import { stripCssLiteral, stripCssLiterals } from "../scripts/strip_css_literal.mjs";

/** Every stylesheet module the plugin rewrites, as a path from the repository root. */
function stylesheetModules(dir = "src"): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return stylesheetModules(path);
    }
    return /_styles\.ts$/.test(entry.name) ? [path] : [];
  });
}

/** How many `${` holes a module's source opens. */
function holeCount(source: string): number {
  return source.split("${").length - 1;
}

/** Build one module to CommonJS and evaluate it, for its exports as the build ships them. */
async function exportsOf(path: string, plugins: Plugin[]): Promise<Record<string, unknown>> {
  const options: BuildOptions = {
    entryPoints: [path],
    bundle: true,
    format: "cjs",
    platform: "neutral",
    write: false,
    plugins,
  };
  const result = await build(options);
  const module = { exports: {} as Record<string, unknown> };
  new Function("module", "exports", result.outputFiles?.[0]?.text ?? "")(module, module.exports);
  return module.exports;
}

describe("stripCssLiteral", () => {
  it("drops comments and collapses each whitespace run to one space", () => {
    expect(stripCssLiteral("\n  .a {\n    color: red; /* why */\n  }\n\n")).toBe(
      " .a { color: red; } ",
    );
  });

  it("turns a comment between two tokens into a space rather than nothing", () => {
    expect(stripCssLiteral("1px/* gap */solid")).toBe("1px solid");
  });

  it("keeps quoted strings, their spacing and any comment-like text in them", () => {
    const css = `content:  "a  b /* c */";  font-family: 'Two  Spaces';`;
    expect(stripCssLiteral(css)).toBe(`content: "a  b /* c */"; font-family: 'Two  Spaces';`);
  });

  it("ends an unterminated string at its newline and keeps the line after it", () => {
    expect(stripCssLiteral('content: "open\n  .b {}')).toBe('content: "open\n .b {}');
  });

  it("keeps an escape and the character it escapes", () => {
    expect(stripCssLiteral(".a\\  { }")).toBe(".a\\  { }");
  });

  it("keeps an escaped quote inside a string, and the spacing after it", () => {
    expect(stripCssLiteral('content:  "a\\"  b";  .c  {}')).toBe('content: "a\\"  b"; .c {}');
  });

  it.each(["\t", "\r", "\f"])("collapses a lone %j between tokens to one space", (space) => {
    expect(stripCssLiteral(`.a${space}.b${space}${space}{}`)).toBe(".a .b {}");
  });

  it.each([
    ["a runtime backslash and a space", ".a\\\\  .b {} .c {}"],
    ["a hex escape and its trailing whitespace run", ".c\\\\31 \n  .d {}"],
    ["both, with the combinator they would eat", ".a\\\\  .b {} .c\\\\31 \n  .d {}"],
  ])("leaves a literal alone when a backslash outside a string meets %s", (_, body) => {
    expect(stripCssLiteral(body)).toBe(body);
  });

  it.each([
    ["opens a comment it never closes", ".a  {}  /* the rest is in the next literal"],
    ["closes a comment opened elsewhere", "  the rest of a comment */  .a  {}"],
    ["opens a comment straight after a token", ".a  {}/* open"],
  ])("leaves a literal alone when it %s", (_, body) => {
    expect(stripCssLiteral(body)).toBe(body);
  });

  it("keeps every hole verbatim, its own spacing included", () => {
    const body = "\n  ${A}  .x { color: ${ c  } }\n";
    const holes: [number, number][] = [
      [body.indexOf("${A}"), body.indexOf("${A}") + 4],
      [body.indexOf("${ c  }"), body.indexOf("${ c  }") + 7],
    ];
    expect(stripCssLiteral(body, holes)).toBe(" ${A} .x { color: ${ c  } } ");
  });

  it("leaves the literal alone when a comment swallows a hole", () => {
    const body = ".a { } /* ${A} */  .b { }";
    const start = body.indexOf("${A}");
    expect(stripCssLiteral(body, [[start, start + 4]])).toBe(body);
  });

  it("leaves a literal that already holds a mask character alone", () => {
    const body = "  .a\uE000 { }";
    expect(stripCssLiteral(body)).toBe(body);
    expect(stripCssLiteral("  .a\uE001 { }")).toBe("  .a\uE001 { }");
  });
});

describe("stripCssLiterals", () => {
  it("rewrites each template literal and nothing around it", () => {
    const source = [
      "// a `tick` in a line comment",
      "/* a `tick` in a block comment */",
      'const quoted = "a `tick`  in a string";',
      "const single = 'it\\'s  `here`';",
      "export const S = `",
      "  .a { color: red; } /* note */",
      "`;",
      "",
    ].join("\n");
    expect(stripCssLiterals(source)).toBe(
      source.replace("`\n  .a { color: red; } /* note */\n`", "` .a { color: red; } `"),
    );
  });

  it("keeps a literal nested in a hole verbatim, braces and strings included", () => {
    const source =
      "const S = `  .a  ${x ? `  :not(${y})  ` : { k: '}' }.k /* } */}  .b  ${`\\``}  `;";
    expect(stripCssLiterals(source)).toBe(
      "const S = ` .a ${x ? `  :not(${y})  ` : { k: '}' }.k /* } */} .b ${`\\``} `;",
    );
  });

  it("reads to the end of a source that closes on a line comment", () => {
    expect(stripCssLiterals("const S = `  a  `; // end")).toBe("const S = ` a `; // end");
  });

  it.each([
    ["template literal", "const S = `  open"],
    ["template literal", "const S = `  ends on an escape \\"],
    ["template hole", "const S = `${ open"],
    ["comment", "/* open"],
    ["string", 'const s = "open'],
    ["string", "const s = 'open\n';"],
  ])("throws on an unterminated %s", (what, source) => {
    expect(() => stripCssLiterals(source)).toThrow(`unterminated ${what}`);
  });
});

describe("the stylesheet modules", () => {
  const modules = stylesheetModules();

  it("are all found", () => {
    expect(modules.length).toBeGreaterThan(50);
    expect(modules).toEqual(
      expect.arrayContaining([
        "src/ui/progress/tool_group_styles.ts",
        "src/ui/themes/modern_styles.ts",
        "src/ui/themes/quiet_styles.ts",
      ]),
    );
  });

  it.each(modules)("%s keeps every hole and loses its comments", (path) => {
    const source = readFileSync(path, "utf8");
    const stripped = stripCssLiterals(source);
    expect(holeCount(stripped)).toBe(holeCount(source));
    expect(stripped.length).toBeLessThanOrEqual(source.length);
  });

  it("shrinks the interpolated themes and tool groups, so their holes did not stop it", () => {
    for (const path of [
      "src/ui/progress/tool_group_styles.ts",
      "src/ui/themes/modern_styles.ts",
      "src/ui/themes/quiet_styles.ts",
    ]) {
      const source = readFileSync(path, "utf8");
      expect(holeCount(source)).toBeGreaterThan(0);
      expect(stripCssLiterals(source).length).toBeLessThan(source.length * 0.9);
    }
  });

  it("leaves a module whose literals are code, not a sheet, byte for byte", () => {
    const source = readFileSync("src/ui/shell/adopt_styles.ts", "utf8");
    expect(stripCssLiterals(source)).toBe(source);
  });

  // A sheet joined from several literals keeps a little whitespace at each join,
  // so the built value matches the source once both are stripped whole.
  it.each([...modules, "src/ui/styles.ts"])(
    "%s ships each export as its source, less comments and spacing",
    async (path) => {
      const [source, built] = await Promise.all([
        exportsOf(path, []),
        exportsOf(path, [stripStylesheetLiterals]),
      ]);
      expect(Object.keys(built)).toEqual(Object.keys(source));
      for (const [name, value] of Object.entries(source)) {
        const shipped = built[name];
        if (typeof value === "string" && typeof shipped === "string") {
          expect(stripCssLiteral(shipped), name).toBe(stripCssLiteral(value));
          expect(shipped.length, name).toBeLessThanOrEqual(value.length);
        } else {
          expect(JSON.stringify(shipped), name).toBe(JSON.stringify(value));
        }
      }
    },
  );
});

describe("the build", () => {
  it("strips the stylesheets in the library and in every vendored file", () => {
    for (const options of [LIBRARY, ...VENDORED_BUNDLES]) {
      expect(options.plugins, String(options.outfile ?? options.outdir)).toContain(
        stripStylesheetLiterals,
      );
    }
  });
});
