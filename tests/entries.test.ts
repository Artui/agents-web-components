import { readFileSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "esbuild";
import { describe, expect, it } from "vitest";
import * as buildConfig from "../esbuild.config.mjs";
import {
  A2UI_BUNDLE,
  ANSWER_BUNDLE,
  CONNECTORS_BUNDLE,
  INBOX_BUNDLE,
  LIBRARY,
  MCP_APPS_BUNDLE,
  NAMED_AGENTS_BUNDLE,
  ROUTINES_BUNDLE,
  SKILLS_BUNDLE,
  staticClosure,
  THREADS_BUNDLE,
  VENDORED_BUNDLE,
  VENDORED_BUNDLES,
  WIDGET_BUNDLE,
} from "../esbuild.config.mjs";
import * as a2ui from "../src/a2ui.js";
import * as answer from "../src/answer.js";
import * as bundle from "../src/bundle.js";
import * as bundleRoot from "../src/bundle_root.js";
import type { OpenEditorDetail as ChatDetail } from "../src/chat.js";
import * as chat from "../src/chat.js";
import type { OpenEditorDetail as ConnectorsDetail } from "../src/connectors.js";
import * as connectors from "../src/connectors.js";
import { ELEMENT_TAG, OPEN_EDITOR_EVENT, WIDGET_SAVED_EVENT } from "../src/constants.js";
import * as inbox from "../src/inbox.js";
import * as index from "../src/index.js";
import * as mcpApps from "../src/mcp_apps.js";
import type { OpenEditorDetail as NamedAgentsDetail } from "../src/named_agents.js";
import * as namedAgents from "../src/named_agents.js";
import type { OpenEditorDetail as RoutinesDetail } from "../src/routines.js";
import * as routines from "../src/routines.js";
import type { OpenEditorDetail as SkillsDetail } from "../src/skills.js";
import * as skills from "../src/skills.js";
import * as threads from "../src/threads.js";
import * as widget from "../src/widget.js";

interface Manifest {
  readonly exports: Record<string, { readonly types?: string; readonly import?: string }>;
  readonly peerDependencies: Record<string, string>;
  readonly peerDependenciesMeta: Record<string, { readonly optional?: boolean }>;
  readonly sideEffects: boolean;
}

/** Names the root also exports, because a host on one entry needs them without the root. */
const SHARED: readonly string[] = [
  "NAMED_AGENTS_CHANGE_EVENT",
  "NAMED_AGENTS_LIST_EVENT",
  "NAMED_AGENT_ASK_EVENT",
  "OPEN_EDITOR_EVENT",
  "ROUTINES_CHANGE_EVENT",
  "SKILLS_CHANGE_EVENT",
  "SKILL_COPY_EVENT",
];

const MANIFEST = JSON.parse(readFileSync("package.json", "utf8")) as Manifest;

describe("the package entries", () => {
  it("puts the element in ./chat and nowhere else but the bundle", () => {
    expect(Object.keys(chat).sort()).toEqual(["AgUiChat", "OPEN_EDITOR_EVENT", "defineChat"]);
    expect(Object.keys(index).filter((name) => name in chat && !SHARED.includes(name))).toEqual([]);
  });

  it("hands the open-an-editor event name to each entry that fires or answers it", () => {
    for (const entry of [chat, skills, routines, connectors, namedAgents]) {
      expect(entry.OPEN_EDITOR_EVENT).toBe(OPEN_EDITOR_EVENT);
      expect(entry.OPEN_EDITOR_EVENT).toBe(index.OPEN_EDITOR_EVENT);
    }
    const same: [ChatDetail, SkillsDetail, RoutinesDetail, ConnectorsDetail, NamedAgentsDetail] = [
      { editor: "skills", fromConversation: false },
      { editor: "skills", fromConversation: false },
      { editor: "skills", fromConversation: false },
      { editor: "skills", fromConversation: false },
      { editor: "skills", fromConversation: false },
    ];
    expect(same).toHaveLength(5);
  });

  it("hands each editor's change event name to its entry, and to the root for the chat's own panel", () => {
    expect(routines.ROUTINES_CHANGE_EVENT).toBe("ag-ui-routines-change");
    expect(index.ROUTINES_CHANGE_EVENT).toBe(routines.ROUTINES_CHANGE_EVENT);
    expect(skills.SKILLS_CHANGE_EVENT).toBe("ag-ui-skills-change");
    expect(index.SKILLS_CHANGE_EVENT).toBe(skills.SKILLS_CHANGE_EVENT);
    expect(namedAgents.NAMED_AGENTS_CHANGE_EVENT).toBe("ag-ui-named-agents-change");
    expect(index.NAMED_AGENTS_CHANGE_EVENT).toBe(namedAgents.NAMED_AGENTS_CHANGE_EVENT);
    expect(namedAgents.NAMED_AGENTS_LIST_EVENT).toBe("ag-ui-named-agents-list");
    expect(index.NAMED_AGENTS_LIST_EVENT).toBe(namedAgents.NAMED_AGENTS_LIST_EVENT);
    expect(namedAgents.NAMED_AGENT_ASK_EVENT).toBe("ag-ui-named-agent-ask");
    expect(index.NAMED_AGENT_ASK_EVENT).toBe(namedAgents.NAMED_AGENT_ASK_EVENT);
  });

  it("hands the widget-saved event name to the entry that fires it, and the widget entry", () => {
    expect(a2ui.WIDGET_SAVED_EVENT).toBe(WIDGET_SAVED_EVENT);
    expect(widget.WIDGET_SAVED_EVENT).toBe(a2ui.WIDGET_SAVED_EVENT);
    expect(widget.WIDGET_PINNED_EVENT).toBe(a2ui.WIDGET_PINNED_EVENT);
  });

  it("vendors the chat alone in the main file, and the package root in the root file", () => {
    expect(Object.keys(bundle).sort()).toEqual(Object.keys(chat).sort());
    expect(Object.keys(bundleRoot).sort()).toEqual(Object.keys(index).sort());
    for (const name of ["defineAgents", "AgUiAgents", "createChatSurfaceTools", "VERSION"]) {
      expect(Object.keys(bundle)).not.toContain(name);
    }
  });

  it("keeps the provider and the root entry out of what the main file loads", async () => {
    const result = await build({ ...VENDORED_BUNDLE, write: false, metafile: true });
    const { outputs } = result.metafile;
    const main = staticClosure(result.metafile, "dist/agents-web-components.bundle.js");
    const inputs = main.flatMap((path) =>
      Object.entries(outputs[path]?.inputs ?? {})
        .filter(([, input]) => input.bytesInOutput > 0)
        .map(([input]) => input),
    );
    expect(inputs).toContain("src/core/ag_ui_chat.ts");
    expect(
      inputs.filter((path) =>
        ["src/index.ts", "src/agents/ag_ui_agents.ts", "src/agents/define_agents.ts"].includes(
          path,
        ),
      ),
    ).toEqual([]);
    const root = staticClosure(result.metafile, "dist/agents-web-components.root.bundle.js");
    expect(main.filter((path) => root.includes(path)).length).toBeGreaterThan(0);
  });

  it("publishes the thread list as its own entry and its own vendored file", () => {
    expect(Object.keys(threads).sort()).toEqual([
      "AgUiThreads",
      "THREADS_SELECT_EVENT",
      "THREADS_TAG",
      "defineThreads",
    ]);
    expect(Object.keys(index).filter((name) => name in threads)).toEqual([]);
    expect(MANIFEST.exports["./threads"]).toEqual({
      types: "./dist/threads.d.ts",
      import: "./dist/threads.js",
    });
    expect(THREADS_BUNDLE.entryPoints).toEqual(["src/threads.ts"]);
    expect(MANIFEST.exports["./threads/bundle"]).toEqual({
      types: "./dist/threads.d.ts",
      import: `./${THREADS_BUNDLE.outfile}`,
    });
  });

  it("keeps the thread list out of the main bundle", async () => {
    expect(Object.keys(bundle)).not.toContain("defineThreads");
    expect(Object.keys(bundle)).not.toContain("AgUiThreads");
    const result = await build({ ...VENDORED_BUNDLE, write: false, metafile: true });
    const inputs = Object.keys(result.metafile.inputs);
    expect(inputs.filter((path) => path.startsWith("src/threads"))).toEqual([]);
  });

  it("keeps the element, its string table and the protocol packages out of the threads bundle", async () => {
    const result = await build({ ...THREADS_BUNDLE, write: false, metafile: true });
    const inputs = Object.keys(result.metafile.inputs);
    expect(inputs).toContain("src/threads.ts");
    expect(
      inputs.filter(
        (path) =>
          path === "src/index.ts" ||
          path === "src/chat.ts" ||
          path === "src/core/ag_ui_chat.ts" ||
          path === "src/ui/ui_strings.ts" ||
          path.startsWith("src/a2ui") ||
          path.startsWith("src/mcp_apps") ||
          path.includes("@ag-ui"),
      ),
    ).toEqual([]);
  });

  it("publishes the inbox as its own entry and its own vendored file", () => {
    expect(Object.keys(inbox).sort()).toEqual([
      "AgUiInbox",
      "INBOX_ANSWER_EVENT",
      "INBOX_SELECT_EVENT",
      "INBOX_TAG",
      "defineInbox",
    ]);
    expect(Object.keys(index).filter((name) => name in inbox)).toEqual([]);
    expect(MANIFEST.exports["./inbox"]).toEqual({
      types: "./dist/inbox.d.ts",
      import: "./dist/inbox.js",
    });
    expect(INBOX_BUNDLE.entryPoints).toEqual(["src/inbox.ts"]);
    expect(MANIFEST.exports["./inbox/bundle"]).toEqual({
      types: "./dist/inbox.d.ts",
      import: `./${INBOX_BUNDLE.outfile}`,
    });
  });

  it("keeps the inbox out of the main bundle", async () => {
    expect(Object.keys(bundle)).not.toContain("defineInbox");
    expect(Object.keys(bundle)).not.toContain("AgUiInbox");
    const result = await build({ ...VENDORED_BUNDLE, write: false, metafile: true });
    const inputs = Object.keys(result.metafile.inputs);
    expect(inputs.filter((path) => path.startsWith("src/inbox"))).toEqual([]);
  });

  it("keeps the element, its string table and the protocol packages out of the inbox bundle", async () => {
    const result = await build({ ...INBOX_BUNDLE, write: false, metafile: true });
    const inputs = Object.keys(result.metafile.inputs);
    expect(inputs).toContain("src/inbox.ts");
    expect(
      inputs.filter(
        (path) =>
          path === "src/index.ts" ||
          path === "src/chat.ts" ||
          path === "src/core/ag_ui_chat.ts" ||
          path === "src/agents/ag_ui_agents.ts" ||
          path === "src/ui/ui_strings.ts" ||
          path.startsWith("src/a2ui") ||
          path.startsWith("src/mcp_apps") ||
          path.startsWith("src/threads") ||
          path.includes("@ag-ui"),
      ),
    ).toEqual([]);
  });

  it("publishes the answer as its own entry and its own vendored file", () => {
    expect(Object.keys(answer).sort()).toEqual([
      "ANSWER_DONE_EVENT",
      "ANSWER_ERROR_EVENT",
      "ANSWER_LOADED_EVENT",
      "ANSWER_REGENERATED_EVENT",
      "ANSWER_STOPPED_EVENT",
      "ANSWER_STORED_EVENT",
      "ANSWER_STREAMING_EVENT",
      "ANSWER_TAG",
      "AgUiAnswer",
      "defineAnswer",
    ]);
    expect(Object.keys(index).filter((name) => name in answer)).toEqual([]);
    expect(MANIFEST.exports["./answer"]).toEqual({
      types: "./dist/answer.d.ts",
      import: "./dist/answer.js",
    });
    expect(LIBRARY.entryPoints).toContain("src/answer.ts");
    expect(ANSWER_BUNDLE.entryPoints).toEqual(["src/answer.ts"]);
    expect(MANIFEST.exports["./answer/bundle"]).toEqual({
      types: "./dist/answer.d.ts",
      import: `./${ANSWER_BUNDLE.outfile}`,
    });
  });

  it("keeps the answer out of the main bundle", async () => {
    expect(Object.keys(bundle)).not.toContain("defineAnswer");
    expect(Object.keys(bundle)).not.toContain("AgUiAnswer");
    const result = await build({ ...VENDORED_BUNDLE, write: false, metafile: true });
    const inputs = Object.keys(result.metafile.inputs);
    expect(inputs.filter((path) => path.startsWith("src/answer"))).toEqual([]);
  });

  it("keeps the chat out of the answer bundle, and every byte of @ag-ui/*", async () => {
    const result = await build({ ...ANSWER_BUNDLE, write: false, metafile: true });
    const inputs = Object.keys(result.metafile.inputs);
    expect(inputs).toContain("src/answer.ts");
    const [output] = Object.values(result.metafile.outputs).filter((file) => file.entryPoint);
    const protocol = Object.entries(output?.inputs ?? {}).filter(
      ([path, input]) => path.includes("/@ag-ui/") && input.bytesInOutput > 0,
    );
    expect(protocol).toEqual([]);
    expect(
      inputs.filter(
        (path) =>
          path === "src/index.ts" ||
          path === "src/chat.ts" ||
          path === "src/core/ag_ui_chat.ts" ||
          path === "src/agents/ag_ui_agents.ts" ||
          path === "src/ui/ui_strings.ts" ||
          path.startsWith("src/a2ui") ||
          path.startsWith("src/mcp_apps") ||
          path.startsWith("src/threads") ||
          path.startsWith("src/inbox"),
      ),
    ).toEqual([]);
  });

  it("publishes the widget and the list of them as one entry and one vendored file", () => {
    expect(Object.keys(widget).sort()).toEqual([
      "AgUiWidget",
      "AgUiWidgets",
      "CHAT_ABOUT_EVENT",
      "WIDGETS_LOADED_EVENT",
      "WIDGETS_TAG",
      "WIDGET_ACTED_EVENT",
      "WIDGET_DELETED_EVENT",
      "WIDGET_ERROR_EVENT",
      "WIDGET_LOADED_EVENT",
      "WIDGET_PINNED_EVENT",
      "WIDGET_REFRESHED_EVENT",
      "WIDGET_SAVED_EVENT",
      "WIDGET_SHARED_EVENT",
      "WIDGET_TAG",
      "chartComponent",
      "defineWidget",
      "defineWidgets",
    ]);
    expect(Object.keys(index).filter((name) => name in widget)).toEqual([]);
    expect(MANIFEST.exports["./widget"]).toEqual({
      types: "./dist/widget.d.ts",
      import: "./dist/widget.js",
    });
    expect(LIBRARY.entryPoints).toContain("src/widget.ts");
    expect(WIDGET_BUNDLE.entryPoints).toEqual(["src/widget.ts"]);
    expect(MANIFEST.exports["./widget/bundle"]).toEqual({
      types: "./dist/widget.d.ts",
      import: `./${WIDGET_BUNDLE.outfile}`,
    });
  });

  it("keeps the widget out of the main bundle", async () => {
    expect(Object.keys(bundle)).not.toContain("defineWidget");
    const result = await build({ ...VENDORED_BUNDLE, write: false, metafile: true });
    const inputs = Object.keys(result.metafile.inputs);
    expect(inputs.filter((path) => path.startsWith("src/widget"))).toEqual([]);
  });

  it("keeps the chat and the protocol packages out of the widget bundle", async () => {
    const result = await build({ ...WIDGET_BUNDLE, write: false, metafile: true });
    const inputs = Object.keys(result.metafile.inputs);
    expect(inputs).toContain("src/widget.ts");
    expect(
      inputs.filter(
        (path) =>
          path === "src/index.ts" ||
          path === "src/chat.ts" ||
          path === "src/a2ui.ts" ||
          path === "src/core/ag_ui_chat.ts" ||
          path === "src/agents/ag_ui_agents.ts" ||
          path === "src/ui/ui_strings.ts" ||
          path.startsWith("src/mcp_apps") ||
          path.startsWith("src/threads") ||
          path.startsWith("src/inbox") ||
          path.includes("@ag-ui"),
      ),
    ).toEqual([]);
  });

  it.each(["answer", "widget"])(
    "reaches no @ag-ui import from the library %s entry, through its chunks",
    async (name) => {
      const result = await build({ ...LIBRARY, write: false, metafile: true });
      const outputs = result.metafile.outputs;
      const entry = Object.keys(outputs).find((path) => path.endsWith(`/${name}.js`));
      expect(entry).toBeDefined();
      const reached = new Set<string>();
      const walk = (path: string): void => {
        if (reached.has(path)) return;
        reached.add(path);
        for (const edge of outputs[path]?.imports ?? []) {
          if (edge.kind === "import-statement" || edge.kind === "dynamic-import") walk(edge.path);
        }
      };
      walk(entry as string);
      expect(reached.size).toBeGreaterThan(1);
      expect([...reached].filter((path) => path.includes("@ag-ui/"))).toEqual([]);
    },
  );

  it("defines nothing at import", () => {
    expect(customElements.get(ELEMENT_TAG)).toBeUndefined();
    expect(customElements.get(threads.THREADS_TAG)).toBeUndefined();
    expect(customElements.get(inbox.INBOX_TAG)).toBeUndefined();
    expect(customElements.get(answer.ANSWER_TAG)).toBeUndefined();
    expect(customElements.get(widget.WIDGET_TAG)).toBeUndefined();
    expect(customElements.get(widget.WIDGETS_TAG)).toBeUndefined();
  });

  it("declares itself free of import side effects", () => {
    expect(MANIFEST.sideEffects).toBe(false);
  });

  it("publishes ./jsx as types alone, over React types a host need not have", () => {
    expect(MANIFEST.exports["./jsx"]).toEqual({ types: "./dist/jsx.d.ts" });
    expect(LIBRARY.entryPoints).not.toContain("src/jsx.ts");
    // Any version: a range would stop npm installing the package beside React 17 or 18.
    expect(MANIFEST.peerDependencies).toEqual({ "@types/react": "*" });
    expect(MANIFEST.peerDependenciesMeta).toEqual({ "@types/react": { optional: true } });
  });

  it("publishes each library entry under its own export", () => {
    const published = Object.values(MANIFEST.exports).map((target) => target.import);
    for (const entry of LIBRARY.entryPoints as string[]) {
      const name = entry.replace(/^src\//, "").replace(/\.ts$/, "");
      expect(published).toContain(`./dist/${name}.js`);
    }
    expect(MANIFEST.exports["./chat"]).toEqual({
      types: "./dist/chat.d.ts",
      import: "./dist/chat.js",
    });
  });

  it("leaves no vendored output an import for the page to resolve by name", async () => {
    for (const options of VENDORED_BUNDLES) {
      const result = await build({ ...options, write: false, metafile: true });
      const external = Object.values(result.metafile.outputs).flatMap((output) =>
        output.imports.filter((edge) => edge.external === true).map((edge) => edge.path),
      );
      expect(external).toEqual([]);
    }
  });

  it("builds the vendored chat and root files from their entries, in one split build", () => {
    expect(VENDORED_BUNDLE.entryPoints).toEqual({
      "agents-web-components.bundle": "src/bundle.ts",
      "agents-web-components.root.bundle": "src/bundle_root.ts",
    });
    expect(VENDORED_BUNDLE.splitting).toBe(true);
    expect(MANIFEST.exports["./bundle"]).toEqual({
      types: "./dist/bundle.d.ts",
      import: "./dist/agents-web-components.bundle.js",
    });
    expect(MANIFEST.exports["./root/bundle"]).toEqual({
      types: "./dist/bundle_root.d.ts",
      import: "./dist/agents-web-components.root.bundle.js",
    });
  });

  it("publishes the A2UI renderer as its own entry and its own vendored file", () => {
    expect(Object.keys(a2ui).sort()).toEqual([
      "WIDGET_PINNED_EVENT",
      "WIDGET_SAVED_EVENT",
      "chartComponent",
      "registerA2ui",
    ]);
    expect(MANIFEST.exports["./a2ui"]).toEqual({
      types: "./dist/a2ui.d.ts",
      import: "./dist/a2ui.js",
    });
    expect(A2UI_BUNDLE.entryPoints).toEqual(["src/a2ui.ts"]);
    expect(MANIFEST.exports["./a2ui/bundle"]).toEqual({
      types: "./dist/a2ui.d.ts",
      import: `./${A2UI_BUNDLE.outfile}`,
    });
  });

  it("keeps A2UI out of the main bundle", async () => {
    expect(Object.keys(bundle)).not.toContain("registerA2ui");
    const result = await build({ ...VENDORED_BUNDLE, write: false, metafile: true });
    const inputs = Object.keys(result.metafile.inputs);
    expect(inputs.filter((path) => path.startsWith("src/a2ui"))).toEqual([]);
  });

  it("keeps the element and the protocol packages out of the A2UI bundle", async () => {
    const result = await build({ ...A2UI_BUNDLE, write: false, metafile: true });
    const inputs = Object.keys(result.metafile.inputs);
    expect(inputs).toContain("src/a2ui.ts");
    expect(
      inputs.filter(
        (path) =>
          path === "src/index.ts" ||
          path === "src/chat.ts" ||
          path === "src/core/ag_ui_chat.ts" ||
          path.includes("@ag-ui"),
      ),
    ).toEqual([]);
  });

  it("publishes the MCP Apps host as its own entry and its own vendored file", () => {
    expect(Object.keys(mcpApps)).toEqual(["registerMcpApps"]);
    expect(MANIFEST.exports["./mcp-apps"]).toEqual({
      types: "./dist/mcp_apps.d.ts",
      import: "./dist/mcp_apps.js",
    });
    expect(MCP_APPS_BUNDLE.entryPoints).toEqual(["src/mcp_apps.ts"]);
    expect(MANIFEST.exports["./mcp-apps/bundle"]).toEqual({
      types: "./dist/mcp_apps.d.ts",
      import: `./${MCP_APPS_BUNDLE.outfile}`,
    });
  });

  it("ships the sandbox proxy page as one static file under its own export", async () => {
    const exported: unknown = MANIFEST.exports["./mcp-apps/sandbox-proxy.html"];
    expect(exported).toBe(`./${buildConfig.SANDBOX_PROXY_PAGE}`);
    const dir = await mkdtemp(join(tmpdir(), "sandbox-proxy-"));
    try {
      await buildConfig.buildSandboxProxyPage(join(dir, "page.html"));
      const page = await readFile(join(dir, "page.html"), "utf8");
      expect(page.startsWith("<!doctype html>")).toBe(true);
      expect(page).not.toMatch(/<script[^>]*\ssrc=/);
      expect(page.match(/<script>/g)).toHaveLength(1);
      expect(page).toContain("ui/notifications/sandbox-proxy-ready");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("keeps MCP Apps out of the main bundle", async () => {
    expect(Object.keys(bundle)).not.toContain("registerMcpApps");
    const result = await build({ ...VENDORED_BUNDLE, write: false, metafile: true });
    const inputs = Object.keys(result.metafile.inputs);
    expect(inputs.filter((path) => path.startsWith("src/mcp_apps"))).toEqual([]);
  });

  it("keeps the element, its string table and the protocol packages out of the MCP Apps bundle", async () => {
    const result = await build({ ...MCP_APPS_BUNDLE, write: false, metafile: true });
    const inputs = Object.keys(result.metafile.inputs);
    expect(inputs).toContain("src/mcp_apps.ts");
    expect(
      inputs.filter(
        (path) =>
          path === "src/index.ts" ||
          path === "src/chat.ts" ||
          path === "src/core/ag_ui_chat.ts" ||
          path === "src/ui/ui_strings.ts" ||
          // A view's ui/open-link goes through A2UI's URL check, a leaf with no imports.
          (path.startsWith("src/a2ui") && path !== "src/a2ui/safe_url.ts") ||
          path.includes("@ag-ui"),
      ),
    ).toEqual([]);
  });

  // Both editor entries, and the shared base under them, stay out of every other tree.
  const EDITOR_ONLY = [
    "src/routines.ts",
    "src/skills.ts",
    "src/routines/",
    "src/skills/ag_ui_skills.ts",
    "src/skills/define_skills.ts",
    "src/skills/skills_element_strings.ts",
    "src/ui/standalone/",
    "src/connectors.ts",
    "src/connectors/ag_ui_connectors.ts",
    "src/connectors/define_connectors.ts",
    "src/named_agents.ts",
    "src/named_agents/ag_ui_named_agents.ts",
    "src/named_agents/define_named_agents.ts",
    "src/named_agents/named_agents_element_strings.ts",
  ];
  const editorOnly = (path: string): boolean => EDITOR_ONLY.some((own) => path.startsWith(own));

  it("publishes each editor as its own entry and its own vendored file", () => {
    expect(Object.keys(routines).sort()).toEqual([
      "AgUiRoutines",
      "OPEN_EDITOR_EVENT",
      "ROUTINES_CHANGE_EVENT",
      "ROUTINES_OPEN_THREAD_EVENT",
      "ROUTINES_TAG",
      "defineRoutines",
    ]);
    expect(Object.keys(skills).sort()).toEqual([
      "AgUiSkills",
      "OPEN_EDITOR_EVENT",
      "SKILLS_CHANGE_EVENT",
      "SKILLS_TAG",
      "SKILL_COPY_EVENT",
      "SKILL_DRAFT_EVENT",
      "defineSkills",
    ]);
    expect(Object.keys(connectors).sort()).toEqual([
      "AgUiConnectors",
      "CONNECTORS_CHANGED_CUSTOM_NAME",
      "CONNECTORS_TAG",
      "CONNECTOR_AUTHORIZED_MESSAGE",
      "OPEN_EDITOR_EVENT",
      "defineConnectors",
    ]);
    expect(Object.keys(namedAgents).sort()).toEqual([
      "AgUiNamedAgents",
      "NAMED_AGENTS_CHANGE_EVENT",
      "NAMED_AGENTS_LIST_EVENT",
      "NAMED_AGENTS_TAG",
      "NAMED_AGENT_ASK_EVENT",
      "OPEN_EDITOR_EVENT",
      "defineNamedAgents",
    ]);
    for (const [name, entry, outfile] of [
      ["routines", "src/routines.ts", ROUTINES_BUNDLE],
      ["skills", "src/skills.ts", SKILLS_BUNDLE],
      ["connectors", "src/connectors.ts", CONNECTORS_BUNDLE],
      ["named-agents", "src/named_agents.ts", NAMED_AGENTS_BUNDLE],
    ] as const) {
      const file = name.replaceAll("-", "_");
      expect(MANIFEST.exports[`./${name}`]).toEqual({
        types: `./dist/${file}.d.ts`,
        import: `./dist/${file}.js`,
      });
      expect(outfile.entryPoints).toEqual([entry]);
      expect(MANIFEST.exports[`./${name}/bundle`]).toEqual({
        types: `./dist/${file}.d.ts`,
        import: `./${outfile.outfile}`,
      });
    }
    expect(
      Object.keys(index).filter(
        (name) =>
          !SHARED.includes(name) &&
          (name in routines || name in skills || name in connectors || name in namedAgents),
      ),
    ).toEqual([]);
    expect(customElements.get(routines.ROUTINES_TAG)).toBeUndefined();
    expect(customElements.get(skills.SKILLS_TAG)).toBeUndefined();
    expect(customElements.get(connectors.CONNECTORS_TAG)).toBeUndefined();
    expect(customElements.get(namedAgents.NAMED_AGENTS_TAG)).toBeUndefined();
  });

  it("keeps the editor elements out of the main bundle", async () => {
    for (const name of [
      "AgUiRoutines",
      "defineRoutines",
      "AgUiSkills",
      "defineSkills",
      "AgUiConnectors",
      "defineConnectors",
      "AgUiNamedAgents",
      "defineNamedAgents",
    ]) {
      expect(Object.keys(bundle)).not.toContain(name);
    }
    const result = await build({ ...VENDORED_BUNDLE, write: false, metafile: true });
    expect(Object.keys(result.metafile.inputs).filter(editorOnly)).toEqual([]);
  });

  it("keeps the chat, the provider, the string table and the protocol packages out of each editor bundle", async () => {
    for (const [entry, options] of [
      ["src/routines.ts", ROUTINES_BUNDLE],
      ["src/skills.ts", SKILLS_BUNDLE],
      ["src/connectors.ts", CONNECTORS_BUNDLE],
      ["src/named_agents.ts", NAMED_AGENTS_BUNDLE],
    ] as const) {
      const result = await build({ ...options, write: false, metafile: true });
      const inputs = Object.keys(result.metafile.inputs);
      expect(inputs).toContain(entry);
      expect(
        inputs.filter(
          (path) =>
            path === "src/index.ts" ||
            path === "src/chat.ts" ||
            path === "src/core/ag_ui_chat.ts" ||
            path === "src/agents/ag_ui_agents.ts" ||
            path === "src/ui/ui_strings.ts" ||
            path.startsWith("src/a2ui") ||
            path.startsWith("src/mcp_apps") ||
            path.startsWith("src/threads") ||
            path.startsWith("src/inbox") ||
            path.includes("@ag-ui"),
        ),
      ).toEqual([]);
    }
  });
});
