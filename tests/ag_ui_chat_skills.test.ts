import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import type { Skill } from "../src/skills/skill.js";
import { makeFakeAgent } from "./helpers/fake_agent.js";
import { settleChunks } from "./helpers/settle_chunks.js";

/** Mount a chat and wait for the skills menu, which loads once a surface is enabled. */
async function mount(attrs: Record<string, string> = {}): Promise<AgUiChat> {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  for (const [key, value] of Object.entries(attrs)) {
    el.setAttribute(key, value);
  }
  document.body.appendChild(el);
  await settleChunks();
  return el;
}

function shadow(el: AgUiChat): ShadowRoot {
  const root = el.shadowRoot;
  if (root === null) {
    throw new Error("expected a shadow root");
  }
  return root;
}

function input(el: AgUiChat): HTMLTextAreaElement {
  const node = shadow(el).querySelector<HTMLTextAreaElement>(".input");
  if (node === null) {
    throw new Error("expected an input");
  }
  return node;
}

function typeQuery(el: AgUiChat, value: string): void {
  const node = input(el);
  node.value = value;
  node.dispatchEvent(new Event("input", { bubbles: true }));
}

async function flush(): Promise<void> {
  for (let i = 0; i < 5; i += 1) {
    await Promise.resolve();
  }
}

const SUM: Skill = { name: "summarize", title: "Summarize", prompt: "Summarize this.", chip: true };
const DRAFT: Skill = { name: "draft", title: "Draft", prompt: "Draft it." };
const FIND: Skill = { name: "find", title: "Find", prompt: "Find {q}.", chip: true };

function embed(skills: Skill[]): string {
  return JSON.stringify(skills);
}

describe("AgUiChat skills", () => {
  beforeAll(() => {
    defineChat();
  });

  beforeEach(() => {
    document.body.innerHTML = "";
    sessionStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders only chip:true skills when chips are enabled", async () => {
    const el = await mount({
      "data-skills": embed([SUM, DRAFT, FIND]),
      "data-prompt-chips": "true",
    });
    const chips = shadow(el).querySelectorAll(".skill-chip");
    expect([...chips].map((c) => c.textContent)).toEqual(["Summarize", "Find"]);
  });

  it("ignores malformed data-skills", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const el = await mount({ "data-skills": "{not json", "data-prompt-chips": "true" });
      expect(shadow(el).querySelectorAll(".skill-chip")).toHaveLength(0);
    } finally {
      warn.mockRestore();
    }
  });

  it("says which attribute would not parse, instead of an empty palette", async () => {
    // An empty chip row is what a host that never opted in also gets, so
    // without this the typo is indistinguishable from the feature being off.
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      await mount({ "data-skills": "{not json", "data-prompt-chips": "true" });

      const said = warn.mock.calls.map((c) => String(c[0])).join(" ");
      expect(said).toContain("data-skills");
      expect(said).toContain("JSON");
    } finally {
      warn.mockRestore();
    }
  });

  it("opens the slash palette and picks with Enter, pre-filling when asked", async () => {
    const el = await mount({
      "data-skills": embed([{ ...SUM, sendImmediately: false }]),
      "data-slash-commands": "true",
    });
    typeQuery(el, "/");
    expect(shadow(el).querySelectorAll(".skill-item")).toHaveLength(1);
    input(el).dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", cancelable: true }));
    expect(input(el).value).toBe("Summarize this.");
    expect(shadow(el).querySelector<HTMLElement>(".skill-palette")?.hidden).toBe(true);
  });

  it("blocks the pick, and hands back the template to complete", async () => {
    const el = await mount({ "data-skills": embed([FIND]), "data-prompt-chips": "true" });
    shadow(el).querySelector<HTMLButtonElement>(".skill-chip")?.click();
    const hint = shadow(el).querySelector<HTMLElement>(".skill-hint");
    expect(hint?.hidden).toBe(false);
    expect(hint?.textContent).toContain("q");
    // Not sent, but not a dead end either: the composer holds the partially
    // filled prompt with its unresolved placeholder selected, so the next
    // keystroke replaces it. A bare refusal left whatever the user typed to
    // open the palette sitting there, saying nothing about what was wanted.
    expect(input(el).value).toBe("Find {q}.");
    expect(input(el).selectionStart).toBe(5);
    expect(input(el).selectionEnd).toBe(8);
    // typing clears the hint
    typeQuery(el, "x");
    expect(hint?.hidden).toBe(true);
  });

  it("names the skill and its missing fields exactly as written", async () => {
    // The hint was two chained replacements. A title carrying `{fields}` was
    // filled by the second one, and `$&` in the title was read as "the matched
    // token" by the first.
    const el = await mount({
      "data-skills": embed([{ ...FIND, name: "odd", title: "Fill {fields} for $&" }]),
      "data-prompt-chips": "true",
    });
    shadow(el).querySelector<HTMLButtonElement>(".skill-chip")?.click();
    expect(shadow(el).querySelector<HTMLElement>(".skill-hint")?.textContent).toBe(
      "“Fill {fields} for $&” needs q — fill it in below, then send.",
    );
  });

  it("fills placeholders from skillContext", async () => {
    const el = await mount({
      "data-skills": embed([{ ...FIND, sendImmediately: false }]),
      "data-prompt-chips": "true",
    });
    el.skillContext = () => ({ q: "widgets" });
    shadow(el).querySelector<HTMLButtonElement>(".skill-chip")?.click();
    expect(input(el).value).toBe("Find widgets.");
  });

  it("sends immediately when the skill opts in", async () => {
    const el = document.createElement(ELEMENT_TAG) as AgUiChat;
    el.setAttribute("endpoint", "/agent/");
    el.setAttribute("data-prompt-chips", "true");
    el.setAttribute("data-skills", embed([{ ...SUM, sendImmediately: true }]));
    el.agentFactory = () => makeFakeAgent({ script: () => {} }).agent;
    document.body.appendChild(el);
    await settleChunks();

    shadow(el).querySelector<HTMLButtonElement>(".skill-chip")?.click();
    await flush();
    const user = shadow(el).querySelector(".message--user");
    expect(user?.textContent).toBe("Summarize this.");
    expect(input(el).value).toBe("");
  });

  it("merges client skills over embedded ones by name", async () => {
    const el = await mount({
      "data-skills": embed([{ name: "x", title: "Embed X", prompt: "e", chip: true }]),
      "data-prompt-chips": "true",
    });
    el.setSkills([{ name: "x", title: "Client X", prompt: "c", chip: true }]);
    expect(shadow(el).querySelector(".skill-chip")?.textContent).toBe("Client X");
  });

  it("fetches backend skills from data-skills-url and merges them", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        json: () => Promise.resolve([{ name: "b", title: "Backend", prompt: "p", chip: true }]),
      }),
    );
    const el = await mount({ "data-skills-url": "/skills/", "data-prompt-chips": "true" });
    await flush();
    expect(shadow(el).querySelector(".skill-chip")?.textContent).toBe("Backend");
  });

  it("ignores a failed skills fetch", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    const el = await mount({ "data-skills-url": "/skills/", "data-prompt-chips": "true" });
    await flush();
    expect(shadow(el).querySelectorAll(".skill-chip")).toHaveLength(0);
  });
});

describe("opt-in flag attributes", () => {
  it("treats a bare data-prompt-chips as on", async () => {
    // Written bare — the spelling every native boolean attribute uses — these
    // were compared against the string "true", so the attribute silently
    // disabled the feature it names, with nothing to say why.
    const el = await mount({ "data-skills": embed([SUM]), "data-prompt-chips": "" });
    expect(shadow(el).querySelectorAll(".skill-chip")).toHaveLength(1);
  });

  it("treats a bare data-slash-commands as on", async () => {
    const el = await mount({ "data-skills": embed([SUM]), "data-slash-commands": "" });
    typeQuery(el, "/");
    expect(shadow(el).querySelectorAll(".skill-item")).toHaveLength(1);
  });

  it("still honours an explicit false", async () => {
    const el = await mount({ "data-skills": embed([SUM]), "data-prompt-chips": "false" });
    expect(shadow(el).querySelectorAll(".skill-chip")).toHaveLength(0);
  });
});

describe("server-resolved skills", () => {
  it("sends the bare token for a skill that ships no prompt", async () => {
    // The prompt never reaches the browser: the catalog carries name and label
    // only, and the agent decides what the token means.
    const el = document.createElement(ELEMENT_TAG) as AgUiChat;
    el.setAttribute("endpoint", "/agent/");
    el.setAttribute("data-prompt-chips", "true");
    el.setAttribute("data-skills", embed([{ name: "triage", title: "Triage", chip: true }]));
    const fake = makeFakeAgent({ script: () => {} });
    el.agentFactory = () => fake.agent;
    document.body.appendChild(el);
    await settleChunks();

    shadow(el).querySelector<HTMLButtonElement>(".skill-chip")?.click();
    await flush();

    expect(fake.messages.at(-1)?.content).toBe("/triage");
    // Nothing was parked in the composer waiting for a second click.
    expect(input(el).value).toBe("");
  });

  it("sends a prompt-carrying skill on pick, without a second click", async () => {
    const el = document.createElement(ELEMENT_TAG) as AgUiChat;
    el.setAttribute("endpoint", "/agent/");
    el.setAttribute("data-prompt-chips", "true");
    el.setAttribute("data-skills", embed([SUM]));
    const fake = makeFakeAgent({ script: () => {} });
    el.agentFactory = () => fake.agent;
    document.body.appendChild(el);
    await settleChunks();

    shadow(el).querySelector<HTMLButtonElement>(".skill-chip")?.click();
    await flush();

    expect(fake.messages.at(-1)?.content).toBe("Summarize this.");
  });
});

describe("a slash pick of a skill that ships no prompt", () => {
  beforeAll(() => {
    defineChat();
  });

  beforeEach(() => {
    document.body.innerHTML = "";
    sessionStorage.clear();
  });

  it("resizes the composer once the typed query is cleared", async () => {
    const el = document.createElement(ELEMENT_TAG) as AgUiChat;
    el.setAttribute("endpoint", "/agent/");
    el.setAttribute("data-slash-commands", "true");
    el.setAttribute("data-skills", embed([{ name: "triage", title: "Triage" }]));
    const fake = makeFakeAgent({ script: () => {} });
    el.agentFactory = () => fake.agent;
    document.body.appendChild(el);
    await settleChunks();
    typeQuery(el, "/tri");
    let content = 120;
    Object.defineProperty(input(el), "scrollHeight", { get: () => content });
    input(el).style.height = "120px";
    content = 24;
    input(el).dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", cancelable: true }));
    await flush();

    expect(fake.messages.at(-1)?.content).toBe("/triage");
    expect(input(el).value).toBe("");
    expect(input(el).style.height).toBe("24px");
  });
});

describe("the typed trigger after a pick", () => {
  beforeAll(() => {
    defineChat();
  });

  beforeEach(() => {
    document.body.innerHTML = "";
    sessionStorage.clear();
  });

  const STORED: Skill = { name: "stored", title: "Stored", chip: true };
  const LOCAL: Skill = { name: "local", title: "Local", prompt: "Do it." };

  async function mountSending(skill: Skill, attr: string) {
    const el = document.createElement(ELEMENT_TAG) as AgUiChat;
    el.setAttribute("endpoint", "/agent/");
    el.setAttribute(attr, "true");
    el.setAttribute("data-skills", embed([skill]));
    const fake = makeFakeAgent({ script: () => {} });
    el.agentFactory = () => fake.agent;
    document.body.appendChild(el);
    await settleChunks();
    return { el, fake };
  }

  it.each([
    ["server-resolved", STORED, "/stored"],
    ["prompt-carrying", LOCAL, "Do it."],
  ])("leaves an empty composer after sending a %s skill", async (_kind, skill, sent) => {
    const { el, fake } = await mountSending(skill, "data-slash-commands");
    typeQuery(el, "/");
    shadow(el).querySelector<HTMLButtonElement>(".skill-item")?.click();
    await flush();
    expect(fake.messages.at(-1)?.content).toBe(sent);
    expect(input(el).value).toBe("");
  });

  it("keeps a draft when a server-resolved chip is clicked", async () => {
    const { el, fake } = await mountSending(STORED, "data-prompt-chips");
    typeQuery(el, "hello");
    shadow(el).querySelector<HTMLButtonElement>(".skill-chip")?.click();
    await flush();
    expect(fake.messages.at(-1)?.content).toBe("/stored");
    expect(input(el).value).toBe("hello");
  });
});
