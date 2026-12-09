import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG, ROUTINES_TAG } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import type { AgUiRoutines } from "../src/routines/ag_ui_routines.js";
import { defineRoutines } from "../src/routines/define_routines.js";

const LIST = "/a/routines/";
const DOC = "/a/capabilities/";

let requested: string[];
let surfaces: string[] | null;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function flush(): Promise<void> {
  for (let i = 0; i < 3; i += 1) {
    for (let j = 0; j < 20; j += 1) {
      await Promise.resolve();
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

function mount(attrs: Record<string, string>, bound = true): AgUiRoutines {
  const host = document.createElement(ELEMENT_TAG) as AgUiChat;
  host.id = "chat";
  host.setAttribute("endpoint", "/agent/");
  host.setAttribute("data-routines-url", LIST);
  for (const [name, value] of Object.entries(attrs)) {
    host.setAttribute(name, value);
  }
  const el = document.createElement(ROUTINES_TAG) as AgUiRoutines;
  if (bound) {
    el.setAttribute("for", "chat");
  } else {
    el.setAttribute("data-routines-url", LIST);
  }
  document.body.append(host, el);
  return el;
}

describe("a bound editor and the chat's capabilities document", () => {
  beforeAll(() => {
    defineChat();
    defineRoutines();
  });

  beforeEach(() => {
    document.body.replaceChildren();
    requested = [];
    surfaces = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        requested.push(url);
        if (url === DOC) {
          return surfaces === null ? json({}, 404) : json({ contractVersion: 1, surfaces });
        }
        return json({ routines: [], grantable: [] });
      }),
    );
  });

  it("makes no request to a surface the document omits", async () => {
    mount({ "data-capabilities-url": DOC });
    await flush();
    expect(requested).not.toContain(LIST);
  });

  it("reads a surface the document declares", async () => {
    surfaces = ["routines"];
    mount({ "data-capabilities-url": DOC });
    await flush();
    expect(requested).toContain(LIST);
  });

  it("reads nothing when the document cannot be read", async () => {
    surfaces = null;
    mount({ "data-capabilities-url": DOC });
    await flush();
    expect(requested).not.toContain(LIST);
  });

  it("reads as before when the chat has no capabilities URL", async () => {
    mount({});
    await flush();
    expect(requested).toEqual([LIST]);
  });

  it("reads as before when unbound, whatever a chat beside it declares", async () => {
    mount({ "data-capabilities-url": DOC }, false);
    await flush();
    expect(requested).toContain(LIST);
  });

  it("opens nothing when it is closed before the document answers", async () => {
    surfaces = ["routines"];
    const el = mount({ "data-capabilities-url": DOC });
    el.remove();
    await flush();
    expect(requested).not.toContain(LIST);
  });
});
