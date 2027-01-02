// Rolls up and proves the vendored files' declarations are self-contained: a scratch
// project outside this repository, holding only the file set a vendoring host
// copies and no node_modules, type-checks an import of the element and its
// host seams from the chat file, and of the root exports from the root file,
// passing the one's chat to the other. Then does the same for the npm entries, in a
// project that installs the package without React's types. Run by `pnpm build`.
import { execFileSync } from "node:child_process";
import { copyFile, cp, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { Extractor, ExtractorConfig } from "@microsoft/api-extractor";

export const VENDORED_JS = "agents-web-components.bundle.js";
export const VENDORED_DTS = "agents-web-components.bundle.d.ts";
export const VENDORED_ROOT_JS = "agents-web-components.root.bundle.js";
export const VENDORED_ROOT_DTS = "agents-web-components.root.bundle.d.ts";
export const VENDORED_CHUNKS = "agents-web-components.chunks";

/** Each vendored declaration file, and the library declaration it is rolled up from. */
const ROLL_UPS = [
  { entry: "bundle.d.ts", dts: VENDORED_DTS },
  { entry: "bundle_root.d.ts", dts: VENDORED_ROOT_DTS },
];

const HOST = `import { defineChat } from "./vendor/agents-web-components.bundle.js";
import {
  type AgentsChat,
  BAR_HEIGHT_EVENT,
  createChatSurfaceTools,
  defineAgents,
  X_DESTRUCTIVE_KEY,
} from "./vendor/agents-web-components.root.bundle.js";

defineChat();
const chat = document.createElement("ag-ui-chat");
chat.routeMap = [{ id: "home", path: "/", title: "Home" }];
chat.navigate = (path: string) => {
  history.pushState(null, "", path);
};
chat.getPageMap = () => ({ title: document.title });
chat.getPlace = () => null;
chat.enableCharts(["tool", "activity"]);
// @ts-expect-error the route is not a chart route, so the types are not any
chat.enableCharts(["neither"]);
// @ts-expect-error a route needs an id
chat.routeMap = [{ path: "/" }];
// @ts-expect-error the root exports left the chat file for the root file
import { defineAgents as fromChatFile } from "./vendor/agents-web-components.bundle.js";

const tools = createChatSurfaceTools(chat);
const agentsChat: AgentsChat = chat;
defineAgents();
const agents = document.querySelector("ag-ui-agents");
if (agents !== null) {
  agents.chat = chat;
  // @ts-expect-error a chat or null, so the provider's type is not any either
  agents.chat = 1;
}
addEventListener(BAR_HEIGHT_EVENT, () => undefined);
export { agentsChat, fromChatFile, tools, X_DESTRUCTIVE_KEY };
`;

const TSCONFIG = {
  compilerOptions: {
    target: "es2022",
    module: "esnext",
    moduleResolution: "bundler",
    lib: ["es2022", "dom", "dom.iterable"],
    types: [],
    strict: true,
    noEmit: true,
    skipLibCheck: false,
  },
  include: ["host.ts", "vendor/*.d.ts"],
};

/** Run tsc on the project in `host`; throws `problem` with its output on failure. */
function typeCheck(host, root, problem) {
  const tsc = resolve(root, "node_modules", ".bin", "tsc");
  try {
    execFileSync(tsc, ["-p", join(host, "tsconfig.json")], { cwd: host, stdio: "pipe" });
  } catch (error) {
    throw new Error(`${problem}:\n${error.stdout}`);
  }
}

/** Type-check a vendoring host against `distDir`'s file set; throws with tsc's output on failure. */
export async function checkBundleTypes(distDir = "dist", root = process.cwd()) {
  for (const { dts } of ROLL_UPS) {
    const code = (await readFile(resolve(root, distDir, dts), "utf8")).replace(
      /\/\*[\s\S]*?\*\//g,
      "",
    );
    const bare = [
      ...code.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|reference types=)["']([^"'./][^"']*)["']/g),
    ].map((match) => match[1]);
    if (bare.length > 0) {
      throw new Error(`${dts} still imports ${[...new Set(bare)].join(", ")}`);
    }
  }
  const host = await mkdtemp(join(tmpdir(), "awc-vendored-types-"));
  try {
    await mkdir(join(host, "vendor"));
    for (const file of [VENDORED_JS, VENDORED_DTS, VENDORED_ROOT_JS, VENDORED_ROOT_DTS]) {
      await copyFile(resolve(root, distDir, file), join(host, "vendor", file));
    }
    await cp(resolve(root, distDir, VENDORED_CHUNKS), join(host, "vendor", VENDORED_CHUNKS), {
      recursive: true,
      filter: (path) => !path.endsWith(".map"),
    });
    await writeFile(join(host, "host.ts"), HOST);
    await writeFile(join(host, "tsconfig.json"), JSON.stringify(TSCONFIG));
    typeCheck(host, root, "the vendored declarations do not type-check alone");
  } finally {
    await rm(host, { recursive: true, force: true });
  }
}

const PACKAGE = "@artooi/agents-web-components";

/**
 * The tags each npm entry puts in `HTMLElementTagNameMap`: those of the classes its types reach.
 * Every entry bound to a chat reaches the chat and its provider through the types of that binding.
 */
const ENTRY_TAGS = {
  "": ["chat", "agents"],
  "/chat": ["chat", "agents"],
  "/a2ui": ["chat", "agents"],
  "/mcp-apps": ["chat", "agents"],
  "/threads": ["threads", "chat", "agents"],
  "/inbox": ["inbox", "chat", "agents"],
  "/routines": ["routines", "chat", "agents"],
  "/skills": ["skills", "chat", "agents"],
  "/connectors": ["connectors", "chat", "agents"],
  "/named-agents": ["named-agents", "chat", "agents"],
  "/widget": ["widget", "widgets", "chat", "agents"],
  "/answer": ["answer"],
};

/** A host that imports `entries` and states the tags they put in the map, all of them. */
function entriesHost(entries) {
  const tags = new Set(entries.flatMap((entry) => ENTRY_TAGS[entry]));
  return `${entries.map((entry) => `import type {} from "${PACKAGE}${entry}";`).join("\n")}
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
type Tags = Extract<keyof HTMLElementTagNameMap, \`ag-ui-\${string}\`>;
export const same: Same<Tags, ${[...tags].map((tag) => `"ag-ui-${tag}"`).join(" | ")}> = true;
`;
}

const REACT_HOST = `import type { AgUiChat } from "${PACKAGE}/chat";
import type {} from "${PACKAGE}/jsx";

const chat = document.querySelector("ag-ui-chat");
export const mapped: AgUiChat | null = chat;
export const drawn = (
  <ag-ui-chat endpoint="/agent/" onag-ui-submit={(event) => event.detail.content.trim()} />
);
// @ts-expect-error no such placement
export const refused = <ag-ui-chat placement="left" />;
`;

/**
 * Type-check hosts that install the package from npm, with no React types: one for each entry,
 * and one that imports them all. Then one with them, which draws the chat in TSX.
 */
export async function checkEntryTypes(distDir = "dist", root = process.cwd()) {
  const host = await mkdtemp(join(tmpdir(), "awc-entry-types-"));
  const modules = join(host, "node_modules");
  const installed = join(modules, PACKAGE);
  const link = async (name) => {
    await mkdir(dirname(join(modules, name)), { recursive: true });
    await symlink(resolve(root, "node_modules", name), join(modules, name), "dir");
  };
  const check = async (file, source, problem) => {
    await writeFile(join(host, file), source);
    const compilerOptions = { ...TSCONFIG.compilerOptions, jsx: "react-jsx" };
    await writeFile(
      join(host, "tsconfig.json"),
      JSON.stringify({ compilerOptions, include: [file] }),
    );
    typeCheck(host, root, problem);
  };
  try {
    const manifest = JSON.parse(await readFile(resolve(root, "package.json"), "utf8"));
    await cp(resolve(root, distDir), join(installed, "dist"), {
      recursive: true,
      filter: (path) => !/\.(?:js|map|html)$/.test(path),
    });
    await copyFile(resolve(root, "package.json"), join(installed, "package.json"));
    for (const name of Object.keys(manifest.dependencies)) {
      await link(name);
    }
    const entries = Object.keys(ENTRY_TAGS);
    for (const entry of entries) {
      await check("host.ts", entriesHost([entry]), `${PACKAGE}${entry} does not type-check alone`);
    }
    await check("host.ts", entriesHost(entries), "the entries do not type-check together");
    await link("@types/react");
    await check("react.tsx", REACT_HOST, `${PACKAGE}/jsx does not type-check`);
  } finally {
    await rm(host, { recursive: true, force: true });
  }
}

/**
 * The packages the vendored bundle inlines as code, so their types are inlined
 * too; any other bare import left in the roll-up fails the check above.
 */
export const INLINED_PACKAGES = ["@ag-ui/core", "@ag-ui/client", "dompurify", "rxjs"];

/**
 * Put back the `HTMLElementTagNameMap` entries api-extractor drops from a roll-up, as it drops
 * every `declare global`: one for each element class the file exports. The root file holds a
 * copy of the chat's class it does not export, whose entry would conflict with the chat file's.
 */
export async function restoreTagMap(distDir = "dist", root = process.cwd(), dts = VENDORED_DTS) {
  const path = resolve(root, distDir, dts);
  const rolled = await readFile(path, "utf8");
  const files = (await readdir(resolve(root, distDir), { recursive: true })).filter((name) =>
    /(?:^|[\\/])ag_ui_\w+\.d\.ts$/.test(name),
  );
  const sources = await Promise.all(
    files.map((name) => readFile(resolve(root, distDir, name), "utf8")),
  );
  const tags = new Map(
    sources
      .flatMap((source) => [...source.matchAll(/^\s+"(ag-ui-[a-z-]+)": (\w+);$/gm)])
      .map(([, tag, name]) => [name, tag]),
  );
  const elements = [...rolled.matchAll(/^export declare class (\w+) extends HTMLElement\b/gm)].map(
    ([, name]) => name,
  );
  const untagged = elements.filter((name) => !tags.has(name));
  if (elements.length === 0 || untagged.length > 0) {
    throw new Error(`${dts} has no tag for ${untagged.join(", ") || "any element"}`);
  }
  const entries = elements.map((name) => `        "${tags.get(name)}": ${name};\n`).join("");
  await writeFile(
    path,
    `${rolled}\ndeclare global {\n    interface HTMLElementTagNameMap {\n${entries}    }\n}\n`,
  );
}

/** Roll `dist/<entry>` and the tree it reaches up into one file, `dist/<dts>`, beside its bundle. */
export function rollUpBundleTypes(distDir = "dist", root = process.cwd(), entry = "bundle.d.ts", dts = VENDORED_DTS) {
  const config = ExtractorConfig.prepare({
    configObject: {
      projectFolder: resolve(root),
      mainEntryPointFilePath: resolve(root, distDir, entry),
      bundledPackages: INLINED_PACKAGES,
      compiler: { tsconfigFilePath: resolve(root, "tsconfig.build.json") },
      apiReport: { enabled: false },
      docModel: { enabled: false },
      tsdocMetadata: { enabled: false },
      dtsRollup: {
        enabled: true,
        untrimmedFilePath: resolve(root, distDir, dts),
      },
      messages: {
        compilerMessageReporting: { default: { logLevel: "warning" } },
        extractorMessageReporting: {
          default: { logLevel: "warning" },
          "ae-missing-release-tag": { logLevel: "none" },
          "ae-forgotten-export": { logLevel: "none" },
          "ae-unresolved-link": { logLevel: "none" },
        },
        tsdocMessageReporting: { default: { logLevel: "none" } },
      },
    },
    configObjectFullPath: resolve(root, "api-extractor.json"),
    packageJsonFullPath: resolve(root, "package.json"),
  });
  const result = Extractor.invoke(config, { localBuild: true, showVerboseMessages: false });
  if (!result.succeeded) {
    throw new Error(`api-extractor failed with ${result.errorCount} error(s)`);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  for (const { entry, dts } of ROLL_UPS) {
    rollUpBundleTypes("dist", process.cwd(), entry, dts);
    await restoreTagMap("dist", process.cwd(), dts);
  }
  await checkBundleTypes();
  await checkEntryTypes();
}
