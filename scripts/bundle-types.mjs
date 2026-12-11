// Rolls up and proves the vendored files' declarations are self-contained: a scratch
// project outside this repository, holding only the file set a vendoring host
// copies and no node_modules, type-checks an import of the element and its
// host seams from the chat file, and of the root exports from the root file,
// passing the one's chat to the other. Run by `pnpm build` after the roll-up.
import { execFileSync } from "node:child_process";
import { copyFile, cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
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

const HOST = `import { type AgUiChat, defineChat } from "./vendor/agents-web-components.bundle.js";
import {
  type AgentsChat,
  BAR_HEIGHT_EVENT,
  createChatSurfaceTools,
  defineAgents,
  X_DESTRUCTIVE_KEY,
} from "./vendor/agents-web-components.root.bundle.js";

defineChat();
const chat = document.createElement("ag-ui-chat") as AgUiChat;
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
    const tsc = resolve(root, "node_modules", ".bin", "tsc");
    try {
      execFileSync(tsc, ["-p", join(host, "tsconfig.json")], { cwd: host, stdio: "pipe" });
    } catch (error) {
      throw new Error(`the vendored declarations do not type-check alone:\n${error.stdout}`);
    }
  } finally {
    await rm(host, { recursive: true, force: true });
  }
}

/**
 * The packages the vendored bundle inlines as code, so their types are inlined
 * too; any other bare import left in the roll-up fails the check above.
 */
export const INLINED_PACKAGES = ["@ag-ui/core", "@ag-ui/client", "dompurify", "rxjs"];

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
  }
  await checkBundleTypes();
}
