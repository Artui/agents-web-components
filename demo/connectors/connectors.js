// Draws each `.panel` from its data-start state and wires the clicks, so every
// frame can be walked through. data-always says whether the host's policy lets
// a user always allow a tool; data-inline draws the element standing on a page
// of its own, whose first screen has no back arrow. Nothing here is fetched.

const ICONS = {
  back: '<path d="M15 18l-6-6 6-6"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  plug: '<path d="M9 3v5M15 3v5"/><path d="M6 8h12v3a6 6 0 0 1-12 0z"/><path d="M12 17v4"/>',
  warn: '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17h.01"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  shield: '<path d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
  window: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 9h18"/>',
};
const icon = (name, style = "") =>
  `<svg viewBox="0 0 24 24" aria-hidden="true"${style ? ` style="${style}"` : ""}>${ICONS[name]}</svg>`;

const esc = (text) =>
  String(text).replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c],
  );

// The host's optional presets: a name and a URL, and whether the server takes a
// token in the form rather than signing in through its own page.
const PRESETS = [
  { name: "Linear", url: "https://mcp.linear.app/mcp", token: false },
  { name: "GitHub", url: "https://api.githubcopilot.com/mcp/", token: false },
  { name: "Notion", url: "https://mcp.notion.com/mcp", token: false },
  { name: "Sentry", url: "https://mcp.sentry.dev/mcp", token: true },
];

const LINEAR_TOOLS = [
  { name: "list_issues", desc: "List issues by team, state or assignee.", hint: "read-only", on: true, always: true },
  { name: "get_issue", desc: "Read one issue with its comments.", hint: "read-only", on: true, always: false },
  { name: "create_issue", desc: "Open an issue in a team.", hint: "", on: true, always: false },
  { name: "update_issue", desc: "Change an issue's state, assignee or title.", hint: "", on: true, always: false },
  { name: "create_comment", desc: "Comment on an issue.", hint: "", on: true, always: false },
  { name: "list_projects", desc: "List projects and their leads.", hint: "read-only", on: true, always: false },
  { name: "delete_issue", desc: "Delete an issue for good.", hint: "destructive", on: false, always: false },
  { name: "list_users", desc: "List members of the workspace.", hint: "read-only", on: false, always: false },
];

const CONNECTORS = [
  {
    id: "linear",
    name: "Linear",
    url: "https://mcp.linear.app/mcp",
    scope: "personal",
    status: "connected",
    tools: LINEAR_TOOLS,
  },
  {
    id: "github",
    name: "GitHub",
    url: "https://api.githubcopilot.com/mcp/",
    scope: "personal",
    status: "auth",
    tools: [],
  },
  {
    id: "wiki",
    name: "Team wiki",
    url: "http://10.0.4.12:8080/mcp",
    scope: "personal",
    status: "refused",
    why: "A private address: only https to a public host is allowed.",
    tools: [],
  },
  {
    id: "sentry",
    name: "Sentry",
    url: "https://mcp.sentry.dev/mcp",
    scope: "personal",
    status: "off",
    tools: [],
  },
  {
    id: "notion",
    name: "Notion",
    url: "https://mcp.notion.com/mcp",
    scope: "team",
    status: "changed",
    tools: [],
  },
  {
    id: "docs",
    name: "Northwind docs",
    url: "https://docs.northwind.example/mcp",
    scope: "team",
    status: "connected",
    readOnly: true,
    tools: [{ on: true }, { on: true }, { on: true }],
  },
];

const CHANGES = [
  { name: "search", kind: "same", desc: "Search pages and databases." },
  { name: "fetch_page", kind: "same", desc: "Read one page." },
  { name: "update_page", kind: "changed", desc: "Its inputs changed: it now takes a parent_id." },
  { name: "create_page", kind: "new", desc: "Create a page under a parent." },
  { name: "archive_page", kind: "removed", desc: "No longer offered by the server." },
];

const STATUS = {
  connected: (c) => {
    const on = c.tools.filter((t) => t.on).length;
    return `<span class="status ok">Connected · ${on} of ${c.tools.length} tools on</span>`;
  },
  auth: () => '<span class="status warn">Needs authorization</span>',
  changed: () => '<span class="status warn">Tools changed</span>',
  refused: () => '<span class="status bad">Refused by URL policy</span>',
  off: () => '<span class="status">Off</span>',
};

const ACTION = {
  connected: () => "",
  auth: (i) => `<span class="btn" data-act="connect" data-index="${i}" style="padding:2px 9px;font-size:12px">Connect</span>`,
  changed: (i) => `<span class="btn" data-act="review" data-index="${i}" style="padding:2px 9px;font-size:12px">Review</span>`,
  refused: () => "",
  off: (i) => `<span class="btn ghost" data-act="turn-on" data-index="${i}" style="padding:2px 9px;font-size:12px">Turn on</span>`,
};

function mount(panel) {
  const always = panel.dataset.always ?? "permit";
  const inline = panel.hasAttribute("data-inline");
  const connectors = CONNECTORS.map((c) => ({ ...c, tools: c.tools.map((t) => ({ ...t })) }));
  let state = { view: panel.dataset.start };
  if (state.view === "tools") state = { view: "tools", index: 0 };
  if (state.view === "waiting") state = { view: "waiting", index: 1 };
  if (state.view === "changed") state = { view: "changed", index: 4 };
  if (state.view === "add") state = { view: "add", preset: "", name: "", url: "", error: null };
  let toast = "";

  const header = (title, { back = true, sub = "", extra = "" } = {}) => `
    <div class="ph">
      ${
        back
          ? `<button class="hb" data-act="back" aria-label="Back">${icon("back")}</button>`
          : inline
            ? ""
            : `<button class="hb" aria-label="Threads">${icon("menu")}</button>`
      }
      <div class="title">${title}${sub ? `<small>${sub}</small>` : ""}</div>
      ${extra}
      ${inline ? "" : `<button class="hb" aria-label="Close">${icon("close")}</button>`}
    </div>`;

  const row = (c, i) => `
    <button class="row${c.status === "off" ? " off" : ""}" data-act="open" data-index="${i}">
      <span class="name plain">${esc(c.name)}</span>
      <span class="when">${ACTION[c.status](i)}</span>
      <span class="url">${esc(c.url)}</span>
      <span class="meta">${STATUS[c.status](c)}${c.readOnly ? '<span class="tag">Managed by an admin</span>' : ""}</span>
      ${c.why ? `<span class="why">${esc(c.why)}</span>` : ""}
    </button>`;

  const listView = () => {
    const groups = [
      ["personal", "Personal", "Only you"],
      ["team", "Team", "Everyone in Northwind"],
    ];
    const sections = groups
      .map(([scope, label, who]) => {
        const rows = connectors
          .map((c, i) => [c, i])
          .filter(([c]) => c.scope === scope)
          .map(([c, i]) => row(c, i))
          .join("");
        return rows
          ? `<div class="group"><span>${label}</span><span>${who}</span></div><div class="rows">${rows}</div>`
          : "";
      })
      .join("");
    return `
      ${header("Connectors", {
        back: !inline,
        sub: `${connectors.length}`,
        extra: `<button class="hb" data-act="add" aria-label="Add a connector">${icon("plus")}</button>`,
      })}
      <div class="pb">${sections}</div>
      <div class="pf"><button class="btn block" data-act="add">${icon("plus")}Add a connector</button></div>`;
  };

  const addView = () => {
    const preset = PRESETS.find((p) => p.name === state.preset);
    const options = [
      `<option value="" ${state.preset === "" ? "selected" : ""}>Custom server</option>`,
      ...PRESETS.map(
        (p) => `<option ${state.preset === p.name ? "selected" : ""}>${esc(p.name)}</option>`,
      ),
    ].join("");
    return `
      ${header("Add a connector")}
      <div class="pb">
        <form class="form" onsubmit="return false">
          <div class="field">
            <label>Start from</label>
            <select data-f="preset">${options}</select>
            <div class="hint"><span>Presets are the servers this app suggests.</span></div>
          </div>
          <div class="field">
            <label>Name</label>
            <input type="text" data-f="name" value="${esc(state.name)}" placeholder="Linear" />
            <div class="hint"><span>What the agent and the approval cards call it.</span></div>
          </div>
          <div class="field${state.error ? " bad" : ""}">
            <label>Server URL</label>
            <input type="text" data-f="url" value="${esc(state.url)}" placeholder="https://example.com/mcp" spellcheck="false" ${preset ? "readonly" : ""} />
            ${state.error ? `<div class="err" role="alert">${esc(state.error)}</div>` : ""}
            <div class="hint"><span>${preset ? "Set by the preset." : "A remote MCP server, over https."}</span></div>
          </div>
          ${
            preset?.token
              ? `<div class="field"><label>API token</label><input type="text" value="" placeholder="Paste a token from ${esc(preset.name)}" />
                 <div class="hint"><span>Kept by the app's server, never shown again.</span></div></div>`
              : ""
          }
          <div class="field"><span class="label">Save to</span><div class="scope">
            <label><input type="radio" name="scope-${Math.random()}" checked /> Personal</label>
            <label><input type="radio" name="scope-${Math.random()}" /> Team</label>
          </div><div class="hint"><span>Only the places you may write to are offered.</span></div></div>
          <div class="notice info">${icon("shield")}<span>Its tools are off until you choose them, and each call asks you first.</span></div>
        </form>
      </div>
      <div class="pf">
        <span class="grow"></span>
        <button class="btn ghost" data-act="back">Cancel</button>
        <button class="btn primary" data-act="save-add">${preset?.token ? "Save and test" : "Save and connect"}</button>
      </div>`;
  };

  const waitingView = () => {
    const c = connectors[state.index];
    const host = new URL(c.url).host;
    return `
      ${header(`Connect ${esc(c.name)}`)}
      <div class="pb">
        <div class="wait">
          <div class="spinner" role="progressbar" aria-label="Waiting"></div>
          <h3>Waiting for ${esc(c.name)}</h3>
          <p>Sign in and allow access in the window that opened. This panel carries on by itself when you are done.</p>
          <p style="font-family:var(--mono);font-size:12px;color:var(--ink-3)">${esc(host)}</p>
          <div style="display:flex;gap:8px;margin-top:6px">
            <button class="btn">${icon("window")}Open again</button>
            <button class="btn ghost" data-act="back">Cancel</button>
          </div>
        </div>
      </div>
      <div class="popup" role="dialog" aria-label="Authorization window">
        <div class="chrome"><i></i><i></i><i></i><span>${esc(host)}/oauth/authorize</span></div>
        <div class="pbody">
          <p><b>Northwind assistant</b> wants to use your ${esc(c.name)} account.</p>
          <div style="display:flex;gap:6px;justify-content:flex-end">
            <button class="btn ghost" data-act="back">Deny</button>
            <button class="btn primary" data-act="authorized">Allow</button>
          </div>
        </div>
      </div>`;
  };

  const askControl = (tool, ti) => {
    if (!tool.on) return "";
    if (always === "forbid") {
      return `<div class="ask"><span class="locked">${icon("lock")}Asks every time</span></div>`;
    }
    return `<div class="ask"><span>On each call</span><span class="seg2" role="group" aria-label="On each call to ${esc(tool.name)}">
      <button type="button" data-act="ask" data-tool="${ti}" aria-pressed="${!tool.always}">Ask</button>
      <button type="button" data-act="always" data-tool="${ti}" aria-pressed="${tool.always}">Always allow</button>
    </span></div>`;
  };

  const toolsView = () => {
    const c = connectors[state.index];
    const on = c.tools.filter((t) => t.on).length;
    const tools = c.tools
      .map(
        (t, ti) => `
        <label class="tool${t.on ? "" : " off"}">
          <span class="tn">${esc(t.name)}</span>
          <input type="checkbox" class="switch-only" data-act="toggle" data-tool="${ti}" ${t.on ? "checked" : ""} aria-label="${esc(t.name)} in the run" />
          <span class="td">${esc(t.desc)}</span>
          ${t.hint ? `<span class="tm"><span title="What the server says; it does not skip approval">Server says: ${esc(t.hint)}</span></span>` : ""}
          ${askControl(t, ti)}
        </label>`,
      )
      .join("");
    const policyNote =
      always === "forbid"
        ? `<div class="notice info">${icon("lock")}<span>Northwind asks you on every call to a connector tool. Always allow is turned off by your organisation.</span></div>`
        : `<div class="notice info">${icon("shield")}<span>Each call asks you first. Always allow skips the question for that tool only.</span></div>`;
    return `
      ${header(esc(c.name), { sub: `${on} of ${c.tools.length} on` })}
      <div class="pb">
        <div class="tools">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:12px;color:var(--ink-3)">
            <span>${esc(c.url)}</span><span class="status ok">Connected</span>
          </div>
          ${policyNote}
          ${tools}
        </div>
      </div>
      <div class="pf">
        <button class="btn quiet-danger" data-act="remove">Remove</button>
        <button class="btn ghost" data-act="disable">Turn off</button>
        <button class="btn ghost" aria-label="Test again" title="Test again">${icon("refresh")}</button>
        <span class="grow"></span>
        <button class="btn primary" data-act="save-tools">Save</button>
      </div>`;
  };

  const changedView = () => {
    const c = connectors[state.index];
    const tag = {
      same: "",
      changed: '<span class="tag warn">Changed</span>',
      new: '<span class="tag ok">New</span>',
      removed: '<span class="tag danger">Removed</span>',
    };
    const rows = CHANGES.map(
      (t) => `
      <div class="tool${t.kind === "removed" ? " off" : ""}">
        <span class="tn">${esc(t.name)}</span>
        ${t.kind === "same" || t.kind === "removed" ? "<span></span>" : `<input type="checkbox" class="switch-only" ${t.kind === "changed" ? "checked" : ""} aria-label="${esc(t.name)} in the run" />`}
        <span class="td">${esc(t.desc)}</span>
        ${tag[t.kind] ? `<span class="tm">${tag[t.kind]}</span>` : ""}
      </div>`,
    ).join("");
    return `
      ${header(esc(c.name), { sub: "tools changed" })}
      <div class="pb">
        <div class="tools">
          <div class="notice">${icon("warn")}<span>The server's tools are not the ones approved on Nov 28. The unchanged tools keep working; the rest stay out of the run until you approve them.</span></div>
          ${rows}
        </div>
      </div>
      <div class="pf">
        <span class="grow"></span>
        <button class="btn ghost" data-act="back">Later</button>
        <button class="btn primary" data-act="approve-changes">Approve changes</button>
      </div>`;
  };

  const readOnlyView = () => {
    const c = connectors[state.index];
    return `
      ${header(esc(c.name), { sub: "team" })}
      <div class="pb"><div class="tools">
        <div class="notice info">${icon("lock")}<span>A team connector, set up by an admin. You can use its tools; only an admin can change it.</span></div>
        <div style="font-size:12px;color:var(--ink-3)">${esc(c.url)}</div>
      </div></div>`;
  };

  const via = (name) =>
    `<span class="via" title="A connector you added, not part of this app">${icon("plug")}${esc(name)} · your connector</span>`;

  const approvalCard = () => `
    <div class="approval">
      <div class="ah">${icon("shield", "width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.75")}Call a tool on Linear?</div>
      <div class="ab">
        <dl>
          <dt>Tool</dt><dd><span class="chip">list_issues</span></dd>
          <dt>From</dt><dd>${via("Linear")}</dd>
          <dt>Server</dt><dd>mcp.linear.app</dd>
          <dt>Server says</dt><dd>read-only. Connector tools ask whatever the server says.</dd>
        </dl>
        <pre>{ "team": "Platform", "state": "In Progress", "assignee": "me" }</pre>
      </div>
      <div class="aa">
        ${
          always === "permit"
            ? '<label class="remember"><input type="checkbox" /> Always allow list_issues</label>'
            : '<span class="forbidden">Northwind asks on every connector call.</span>'
        }
        <button class="btn">Deny</button><button class="btn primary">Approve</button>
      </div>
    </div>`;

  const chatView = () => {
    const first =
      always === "permit"
        ? `
        <div class="msg-user">What did I close on Linear this week?</div>
        <div class="msg-ai">
          <div class="toolcard">
            <div class="tch"><code>get_issue</code>${via("Linear")}<span class="done">&#10003; done</span></div>
            <pre>PLAT-412 Retry flaky upload test: Done, Nov 27</pre>
          </div>
          <p style="margin-top:8px">One so far, PLAT-412. Let me list the rest of the team's issues.</p>
        </div>`
        : `
        <div class="msg-user">Show this week's error rate from Grafana.</div>
        <div class="msg-ai">
          <div class="toolcard">
            <div class="tch"><code>show_dashboard</code>${via("Grafana")}<span class="done">&#10003; done</span></div>
            <pre>{ "panel": "api / 5xx rate", "from": "now-7d",
  "points": [0.4, 0.3, 0.9, 0.5, 0.4, 0.3, 0.2], "unit": "%" }</pre>
            <div class="note">${icon("info")}<span>This tool has an interactive view. Views from connectors are not shown; this is its result.</span></div>
          </div>
          <p style="margin-top:8px">5xx peaked at 0.9% on Wednesday. Now the open incidents on Linear.</p>
        </div>`;
    return `
      ${header("Support assistant", { back: false, extra: `<button class="hb" aria-label="Connectors" data-act="to-list">${icon("plug")}</button>` })}
      <div class="pb pinned">
        <div class="tx">
          ${first}
          <div class="msg-ai">${approvalCard()}</div>
        </div>
      </div>
      <div class="composer">Reply…</div>`;
  };

  const render = () => {
    const views = {
      list: listView,
      add: addView,
      waiting: waitingView,
      tools: toolsView,
      changed: changedView,
      readonly: readOnlyView,
      chat: chatView,
    };
    panel.innerHTML =
      views[state.view]() + (toast ? `<div class="toast" role="status">${esc(toast)}</div>` : "");
    toast = "";
  };

  const toList = (message = "") => {
    toast = message;
    state = { view: "list" };
  };

  panel.addEventListener("change", (event) => {
    const target = event.target;
    if (state.view === "add" && target.dataset.f === "preset") {
      const preset = PRESETS.find((p) => p.name === target.value);
      state = {
        ...state,
        preset: target.value,
        name: preset?.name ?? "",
        url: preset?.url ?? "",
        error: null,
      };
      render();
    }
  });

  panel.addEventListener("input", (event) => {
    const field = event.target.dataset?.f;
    if (state.view === "add" && (field === "name" || field === "url")) {
      state[field] = event.target.value;
    }
  });

  panel.addEventListener("click", (event) => {
    const el = event.target.closest("[data-act]");
    if (!el) return;
    const act = el.dataset.act;
    const index = el.dataset.index === undefined ? null : Number(el.dataset.index);
    if (index !== null && act !== "open") event.stopPropagation();
    if (act === "open") {
      const c = connectors[index];
      if (c.readOnly) state = { view: "readonly", index };
      else if (c.status === "auth") state = { view: "waiting", index };
      else if (c.status === "changed") state = { view: "changed", index };
      else if (c.status === "refused") state = { view: "add", preset: "", name: c.name, url: c.url, error: c.why, editing: index };
      else if (c.tools.length) state = { view: "tools", index };
      else return;
    } else if (act === "connect") state = { view: "waiting", index };
    else if (act === "review") state = { view: "changed", index };
    else if (act === "turn-on") {
      connectors[index].status = "auth";
      toast = `${connectors[index].name} is on; connect it to use its tools`;
    } else if (act === "add") state = { view: "add", preset: "", name: "", url: "", error: null };
    else if (act === "back" || act === "to-list") {
      if (panel.dataset.start === "chat" && act === "back") state = { view: "chat" };
      else toList();
    } else if (act === "save-add") {
      let host = "";
      try {
        const url = new URL(state.url);
        host = url.protocol === "https:" ? url.hostname : "";
      } catch {
        host = "";
      }
      const isPrivate = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|\[?::1\]?$)/.test(host);
      if (state.name.trim() === "") {
        state = { ...state, error: null };
        toast = "Give it a name";
      } else if (host === "" || isPrivate) {
        state = {
          ...state,
          error: "Refused by the URL policy: only https, and no private, loopback or link-local address.",
        };
      } else {
        const fresh = {
          id: `new-${Date.now()}`,
          name: state.name.trim(),
          url: state.url,
          scope: "personal",
          status: "auth",
          tools: [],
        };
        if (state.editing !== undefined) connectors.splice(state.editing, 1, fresh);
        else connectors.unshift(fresh);
        const index = connectors.indexOf(fresh);
        if (PRESETS.find((p) => p.name === state.preset)?.token) {
          fresh.status = "connected";
          fresh.tools = LINEAR_TOOLS.map((t) => ({ ...t, on: false, always: false }));
          toast = `Tested ${fresh.name}; choose its tools`;
          state = { view: "tools", index };
        } else state = { view: "waiting", index };
      }
    } else if (act === "authorized") {
      const c = connectors[state.index];
      c.status = "connected";
      c.tools = LINEAR_TOOLS.map((t) => ({ ...t, on: false, always: false }));
      toast = `Signed in to ${c.name}; choose its tools`;
      state = { view: "tools", index: state.index };
    } else if (act === "toggle") {
      const tool = connectors[state.index].tools[Number(el.dataset.tool)];
      tool.on = el.checked;
      if (!tool.on) tool.always = false;
    } else if (act === "ask" || act === "always") {
      event.preventDefault();
      connectors[state.index].tools[Number(el.dataset.tool)].always = act === "always";
    } else if (act === "save-tools") toList(`Saved ${connectors[state.index].name}`);
    else if (act === "disable") {
      connectors[state.index].status = "off";
      toList(`${connectors[state.index].name} is off; its sign-in and tools are kept`);
    } else if (act === "remove") {
      const [gone] = connectors.splice(state.index, 1);
      toList(`Removed ${gone.name} and signed out of it`);
    } else if (act === "approve-changes") {
      const c = connectors[state.index];
      c.status = "connected";
      c.tools = [{ on: true }, { on: true }, { on: true }, { on: true }, { on: false }];
      toList(`Approved the new tools of ${c.name}`);
    } else return;
    render();
  });
  render();
}

for (const panel of document.querySelectorAll(".panel")) mount(panel);

for (const button of document.querySelectorAll("[data-theme-pick]")) {
  button.addEventListener("click", () => {
    const pick = button.dataset.themePick;
    if (pick === "system") delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = pick;
    for (const other of document.querySelectorAll("[data-theme-pick]")) {
      other.setAttribute("aria-pressed", String(other === button));
    }
  });
}
