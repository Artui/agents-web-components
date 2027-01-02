// The demo page, one document for every scenario. The URL names a scenario
// (/scenarios/<slug>/) or the start page (/), and following a link to either,
// Back, Forward, Try and Reset all mount it in place instead of loading a page:
// Safari blanks the frame between documents, which reads as a reload on every
// click. Each mount gets its own <ag-ui-chat>, whose id keys its stored
// conversation, so a thread started in one scenario is not waiting in the next.
//
// The nav is drawn once from scenarios.js. A mount swaps in fresh copies of the
// <section data-scenario> blocks from index.html, configures a new element before
// it connects and wires the controls; its teardown undoes all of it, so each
// mount starts as clean as a page load did.
import { defineChat } from "/agents-web-components/demo/bundle.js";
import {
  THREAD_EVENT,
  VERSION,
  fillField,
  pageMapFrom,
  pressButton,
  selectControl,
  showHighlightOverlay,
  toggleCheckbox,
  X_DESTRUCTIVE_KEY,
} from "/agents-web-components/demo/root.bundle.js";
import { chartComponent, registerA2ui } from "/agents-web-components/demo/a2ui.bundle.js";
import { registerMcpApps } from "/agents-web-components/demo/mcp-apps.bundle.js";
import { defineRoutines } from "/agents-web-components/demo/routines.bundle.js";
import { withChart } from "/agents-web-components/demo/app/host-catalog.js";
import { DEMO_ROOT, GROUPS, SCENARIOS, scenarioFor } from "/agents-web-components/demo/app/scenarios.js";
import { bindPageLang } from "/agents-web-components/demo/app/page-lang.js";
import { bindStateStyles } from "/agents-web-components/demo/app/state-styles.js";

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

// Taken before anything writes to them: what every mount starts from.
const PRISTINE_SECTIONS = [...document.querySelectorAll("section[data-scenario]")].map((s) => s.cloneNode(true));
const PRISTINE_HOST_BAR = $("host-bar").cloneNode(true);
const CHAT_SLOT = $("chat").parentElement;
/** What the chat of the welcome has beside the conversation, for its How this works. */
const WELCOME_HAS = {
  every: {
    "data-skill-editor-url": "/agents-web-components/demo/skills/editor/",
    "data-routines-url": "/agents-web-components/demo/routines/routines/",
    "data-widgets-url": "/agents-web-components/demo/widgets/",
    "data-widgets-page": "/agents-web-components/demo/app/widget.html",
    "data-connectors-url": "/agents-web-components/demo/connectors/",
  },
  one: { "data-routines-url": "/agents-web-components/demo/routines/routines/" },
  none: {},
};
const CHAT_ATTRS = [...$("chat").attributes].filter((a) => a.name !== "id").map((a) => [a.name, a.value]);
$("chat").remove();
defineChat();
defineRoutines();

// A made-up company's logo, for the managed scenario: an image, so its alt text says what the words did.
const NORTHWIND_LOGO = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 106 24"><rect width="106" height="24" rx="5" fill="#0f5e63"/><path d="M14 4l3 8-3 8-3-8z" fill="#ffd166"/><text x="25" y="16.5" font-family="system-ui,sans-serif" font-size="13" font-weight="600" letter-spacing=".4" fill="#fff">Northwind</text></svg>',
)}`;

// The notices of a surface, for registerA2ui.
const A2UI_NOTICES_DE = {
  noticeCatalog: "Diese Oberfläche nutzt den Katalog {catalog}, der hier nicht gezeichnet werden kann.",
  noticeComponent: "Diese Oberfläche nutzt eine Komponente {component}, die hier nicht gezeichnet werden kann.",
  noticeCycle: "{component} {id} enthält sich selbst.",
  noticeUnsent: "Das wurde nicht gesendet. Bitte gleich noch einmal versuchen.",
};

// A localized string table, which is also the quickest check that every label
// is sourced from UiStrings rather than hard-coded.
const DE = {
  title: "Assistent",
  argumentsLabel: "Argumente",
  resultLabel: "Ergebnis",
  errorLabel: "Fehler",
  details: "Einzelheiten",
  decisionApproved: "von dir bestätigt",
  decisionDeclined: "von dir abgelehnt",
  resizePanel: "Panelgröße ändern",
  toolPreparing: "wird vorbereitet...",
  toolPreparingForm: "Formular wird vorbereitet",
  toolRunning: "läuft...",
  toolDeferred: "wartet auf dich",
  toolHeld: "wartet auf die anderen",
  toolGroupWaiting: "wartet auf dich: {count}",
  toolGroupInterrupted: "nicht abgeschlossen: {count}",
  chatWaiting: "Wartet auf dich",
  toolDone: "✓ fertig",
  confirm: "Bestätigen",
  cancel: "Abbrechen",
  enqueuedMessages: "Während des Laufs hinzugefügt",
  mcpAppUnsupported: "Diese App-Ansicht kann hier nicht angezeigt werden: {uri}",
};

// randomUUID exists only in a secure context, and the demo is also opened over
// plain HTTP on a LAN address.
const uuid = () =>
  crypto.randomUUID?.() ??
  [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");

// ── The shell, drawn once ────────────────────────────────────────────────────

$("version").textContent = VERSION;

const navLinks = new Map();
for (const group of GROUPS) {
  const list = el("ul");
  for (const item of SCENARIOS.filter((s) => s.group === group)) {
    const link = el("a", { href: `/agents-web-components/demo/scenarios/${item.slug}/` }, item.title, el("small", {}, item.since));
    navLinks.set(item.slug, link);
    list.append(el("li", {}, link));
  }
  $("nav-groups").append(el("h2", {}, group), list);
}

// The phone's drawer: the button opens it, and following a link or tapping
// outside it closes it.
const navToggle = $("nav-toggle");
const setNav = (open) => {
  document.body.classList.toggle("nav-open", open);
  navToggle.setAttribute("aria-expanded", String(open));
};
navToggle.addEventListener("click", () => setNav(!document.body.classList.contains("nav-open")));
$("main").addEventListener("click", () => setNav(false));

// ── Mounting a scenario ──────────────────────────────────────────────────────

// Try and Reset start over: the scenario's stored state (its conversation,
// collapsed state, theme, size) is dropped and it mounts afresh, so nothing an
// earlier run left behind (a filled form, a pending approval, a readout) carries
// into the next. Try keeps the scenario's control values and sends its prompt
// once mounted; Reset leaves every control at its default. A scenario row with
// inPlace has Try send into the chat as it is.
const clearStorage = (slug, everything) => {
  for (const store of [sessionStorage, localStorage]) {
    for (const key of Object.keys(store)) {
      if (key.includes(`chat-${slug}`) || (everything && key.startsWith("demo:"))) {
        store.removeItem(key);
      }
    }
  }
};

function mount(pathname, restart) {
  const scenario = scenarioFor(pathname);
  const slug = scenario?.slug ?? "start";
  const on = (...slugs) => slugs.includes(slug);
  const teardown = new AbortController();
  const { signal } = teardown;
  const onTeardown = (undo) => signal.addEventListener("abort", undo, { once: true });
  const tracked = (observer) => {
    onTeardown(() => observer.disconnect());
    return observer;
  };

  for (const [index, live] of [...document.querySelectorAll("section[data-scenario]")].entries()) {
    live.replaceWith(PRISTINE_SECTIONS[index].cloneNode(true));
  }
  $("host-bar").replaceWith(PRISTINE_HOST_BAR.cloneNode(true));
  document.title =
    scenario === null ? "agents-web-components demo" : `${scenario.title} · agents-web-components demo`;
  for (const [key, link] of navLinks) {
    if (key === slug) {
      link.setAttribute("aria-current", "page");
    } else {
      link.removeAttribute("aria-current");
    }
  }

  const controlsOf = () => [
    ...document.querySelectorAll(`section[data-scenario="${slug}"] .controls :is(input, select, textarea)[id]`),
  ];
  const startOver = (prompt) => {
    const controls =
      prompt === null
        ? []
        : controlsOf().map((c) => [c.id, c.type === "checkbox" || c.type === "radio" ? c.checked : c.value]);
    show(pathname, { slug, prompt, controls });
  };

  // ── The element, configured before it connects ─────────────────────────────

  const chat = document.createElement("ag-ui-chat");
  for (const [name, value] of CHAT_ATTRS) {
    chat.setAttribute(name, value);
  }
  // The stored conversation is keyed on the id, so each scenario keeps its own.
  chat.id = `chat-${slug}`;
  for (const [name, value] of Object.entries(scenario?.attrs ?? {})) {
    chat.setAttribute(name, value);
  }
  // On a phone an open panel covers the page, so a scenario opens on its text
  // and the launcher; a Try button opens the panel.
  if (matchMedia("(max-width: 899px)").matches) {
    chat.removeAttribute("data-start-open");
  }
  // data-strings is read once while connecting, so the checkbox remounts.
  if (on("strings") && sessionStorage.getItem("demo:i18n") === "1") {
    chat.setAttribute("data-strings", JSON.stringify(DE));
    $("cfg-i18n").checked = true;
  }
  // The connectors entry and URL are read once while connecting, so both checkboxes remount.
  for (const [id, key, apply] of [
    ["cn-button", "demo:connectors-button", () => chat.setAttribute("data-connectors-button", "")],
    ["cn-coop", "demo:connectors-coop", () => chat.setAttribute("data-connectors-url", "/agents-web-components/demo/connectors-coop/")],
  ]) {
    if (on("connectors") && sessionStorage.getItem(key) === "1") {
      apply();
      $(id).checked = true;
    }
    $(id).addEventListener(
      "change",
      (event) => {
        sessionStorage.setItem(key, event.target.checked ? "1" : "0");
        show(pathname);
      },
      { signal },
    );
  }
  // What the chat has is read once while connecting, so the select of the welcome remounts.
  const has = on("welcome") ? (sessionStorage.getItem("demo:welcome-has") ?? "every") : "none";
  for (const [name, value] of Object.entries(WELCOME_HAS[has])) {
    chat.setAttribute(name, value);
  }
  $("wl-has").value = has;
  $("wl-has").addEventListener("change", (event) => {
    sessionStorage.setItem("demo:welcome-has", event.target.value);
    show(pathname);
  }, { signal });
  // Each run the page hears start and end, with the id the two share.
  const logRun = (log, type, detail) => {
    const ended = detail.outcome === undefined ? "" : ` (${detail.outcome})`;
    const id = detail.runId === undefined ? "no runId" : tail(detail.runId);
    $(log).append(el("li", {}, `${type}${ended}: ${id}`));
  };
  if (on("failures")) {
    for (const name of ["ag-ui-run-started", "ag-ui-run-finished"]) {
      chat.addEventListener(name, ({ type, detail }) => logRun("fl-runs", type, detail), { signal });
    }
    chat.addEventListener(
      "ag-ui-run-finished",
      (event) => {
        const { error } = event.detail;
        $("fl-error-out").textContent = error === undefined ? "-" : JSON.stringify(error);
      },
      { signal },
    );
    const format = () => {
      chat.formatRunError = $("fl-format").checked
        ? (info) => {
            if (info.status !== 401 && info.status !== 403) {
              return null;
            }
            const link = document.createElement("a");
            link.href = "#";
            link.textContent = "Your session ended. Sign in again.";
            return link;
          }
        : null;
    };
    format();
    $("fl-format").addEventListener("change", format, { signal });
  }
  // Host content: each box remounts, so the stored thread redraws under it.
  // A link in an answer: the page routes its own links and lets the rest open.
  if (on("host-content")) {
    chat.addEventListener(
      "ag-ui-link",
      (event) => {
        const { href, messageId } = event.detail;
        const own = new URL(href).origin === location.origin;
        if (own) {
          event.preventDefault();
        }
        console.log("ag-ui-link", event.detail);
        $("hc-link-out").textContent =
          `${own ? "cancelled" : "let through"}: ${href} msg ${tail(messageId)}`;
      },
      { signal },
    );
  }
  // The same event from a surface, by a link or by a button's openUrl.
  if (on("a2ui")) {
    chat.addEventListener(
      "ag-ui-link",
      (event) => {
        const { href } = event.detail;
        const own = $("a2ui-route").checked && new URL(href).origin === location.origin;
        if (own) {
          event.preventDefault();
        }
        console.log("ag-ui-link", event.detail);
        $("a2ui-link-out").textContent = `${own ? "cancelled" : "let through"}: ${href}`;
      },
      { signal },
    );
  }
  const HOST_CONTENT = [
    ["hc-subtitle", () => {
      const line = document.createElement("span");
      line.slot = "subtitle";
      line.textContent = "Answers scoped to Example Co, from its own records";
      chat.append(line);
    }],
    ["hc-avatars", () => {
      const bot = document.createElement("span");
      bot.slot = "assistant-avatar";
      bot.textContent = "AI";
      bot.style.cssText = "display:grid;place-items:center;width:100%;height:100%;background:#3d5afe;color:#fff;font:600 11px system-ui";
      const user = document.createElement("span");
      user.slot = "user-avatar";
      user.textContent = "You";
      user.style.cssText = "display:grid;place-items:center;width:100%;height:100%;background:#e0e0e0;font:600 10px system-ui";
      chat.append(bot, user);
    }],
    ["hc-note", () => chat.setAttribute("data-answer-note", "Answered from Example Co's records")],
    ["hc-pending", () => {
      const loader = document.createElement("span");
      loader.slot = "pending";
      loader.style.cssText = "display:flex;align-items:center;gap:8px;font:13px system-ui;color:#3d5afe";
      const ring = document.createElement("span");
      ring.style.cssText = "width:14px;height:14px;border:2px solid currentColor;border-right-color:transparent;border-radius:50%";
      ring.animate([{ transform: "rotate(0turn)" }, { transform: "rotate(1turn)" }], { duration: 800, iterations: Infinity });
      loader.append(ring, "Example Co is looking that up");
      chat.append(loader);
    }],
    ["hc-footer", () => {
      chat.renderMessageFooter = (message) => {
        const sources = message.metadata?.citations;
        if (!Array.isArray(sources) || sources.length === 0) {
          return null;
        }
        const line = document.createElement("small");
        line.textContent = `${sources.length} cited ${sources.length === 1 ? "source" : "sources"}`;
        return line;
      };
    }],
    ["hc-actions", () => {
      chat.messageActions = () => [
        {
          id: "ticket",
          label: "Create a ticket from this answer",
          icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 7h16v4a2 2 0 0 0 0 4v4H4v-4a2 2 0 0 0 0-4z"/></svg>',
        },
        { id: "insert", label: "Insert" },
      ];
      chat.addEventListener("ag-ui-message-action", (event) => {
        const { id, messageId, threadId, content } = event.detail;
        $("hc-actions-out").textContent =
          `${id} msg ${tail(messageId)} thread ${tail(threadId)}: ${content.slice(0, 40)}`;
      }, { signal });
    }],
  ];
  for (const [id, apply] of HOST_CONTENT) {
    const key = `demo:${id}`;
    if (on("host-content") && sessionStorage.getItem(key) === "1") {
      apply();
      $(id).checked = true;
    }
    $(id).addEventListener(
      "change",
      (event) => {
        sessionStorage.setItem(key, event.target.checked ? "1" : "0");
        show(pathname);
      },
      { signal },
    );
  }
  // A document is read once per URL, so declaring routines is another URL and a remount.
  if (on("capabilities-document") && sessionStorage.getItem("demo:capabilities-routines") === "1") {
    chat.setAttribute("data-capabilities-url", "/agents-web-components/demo/capabilities/?routines=1");
    $("cap-routines").checked = true;
  }
  $("cap-routines").addEventListener(
    "change",
    (event) => {
      sessionStorage.setItem("demo:capabilities-routines", event.target.checked ? "1" : "0");
      show(pathname);
    },
    { signal },
  );
  // Strings are read once while connecting, so wording a refusal remounts.
  if (on("routines") && sessionStorage.getItem("demo:routine-refusals") === "1") {
    const own = {
      "routineRefused:name_too_long": "Keep the name to {limit} characters.",
      "routineRefused:weekday_required": "Tick a day, or the routine never runs.",
    };
    const given = JSON.parse(chat.getAttribute("data-strings") ?? "{}");
    chat.setAttribute("data-strings", JSON.stringify({ ...given, ...own }));
    $("rt-refusals").checked = true;
  }
  $("rt-refusals").addEventListener(
    "change",
    (event) => {
      sessionStorage.setItem("demo:routine-refusals", event.target.checked ? "1" : "0");
      show(pathname);
    },
    { signal },
  );
  if (on("a2ui") && sessionStorage.getItem("demo:a2ui-cap") === "1") {
    chat.setAttribute("data-capabilities-url", "/agents-web-components/demo/capabilities/?cap=12000");
    $("a2ui-cap").checked = true;
  }
  $("a2ui-cap").addEventListener(
    "change",
    (event) => {
      sessionStorage.setItem("demo:a2ui-cap", event.target.checked ? "1" : "0");
      show(pathname);
    },
    { signal },
  );
  $("a2ui-slow").addEventListener(
    "change",
    (event) => {
      const { "x-demo-slow": _, ...headers } = chat.headers;
      chat.headers = event.target.checked ? { ...headers, "x-demo-slow": "1" } : headers;
    },
    { signal },
  );
  $("a2ui-slow").checked = false;
  // registerA2ui is called once for a chat, so the box mounts another.
  const blockRemoteImages = on("a2ui") && sessionStorage.getItem("demo:a2ui-block-images") === "1";
  $("a2ui-block-images").checked = blockRemoteImages;
  $("a2ui-block-images").addEventListener(
    "change",
    (event) => {
      sessionStorage.setItem("demo:a2ui-block-images", event.target.checked ? "1" : "0");
      show(pathname);
    },
    { signal },
  );
  // Both are read by registerA2ui below, so each mounts another chat.
  const a2uiFlag = (name) => {
    const box = $(name);
    box.checked = on("a2ui") && sessionStorage.getItem(`demo:${name}`) === "1";
    box.addEventListener(
      "change",
      () => {
        sessionStorage.setItem(`demo:${name}`, box.checked ? "1" : "0");
        show(pathname);
      },
      { signal },
    );
    return box.checked;
  };
  const germanNotices = a2uiFlag("a2ui-notices");
  const eagerGauge = a2uiFlag("a2ui-eager");
  const pinOnSave = a2uiFlag("a2ui-pin");
  // The mock reads this header on the pin route and answers as a server with none would.
  $("a2ui-no-pin").addEventListener(
    "change",
    (event) => {
      const { "x-demo-no-pin": _, ...headers } = chat.headers;
      chat.headers = event.target.checked ? { ...headers, "x-demo-no-pin": "1" } : headers;
    },
    { signal },
  );
  $("a2ui-no-pin").checked = false;
  // The pin is a write the mock wants a CSRF token on, from the chat that saves and from the list.
  if (pinOnSave) {
    chat.headers = { ...chat.headers, "X-CSRFToken": "demo-token" };
  }
  $("cfg-i18n").addEventListener(
    "change",
    (event) => {
      sessionStorage.setItem("demo:i18n", event.target.checked ? "1" : "0");
      show(pathname);
    },
    { signal },
  );
  CHAT_SLOT.append(chat);
  onTeardown(() => chat.remove());

  const send = (text) => {
    chat.setCollapsed(false);
    void chat.sendMessage(text);
  };

  const head = $("scenario-head");
  head.replaceChildren();
  if (scenario === null) {
    head.append(
      el("p", { className: "eyebrow" }, "Demo"),
      el("h1", {}, "Every feature, one page each"),
      el(
        "p",
        { className: "summary" },
        "Pick a scenario. Each has the controls and the phrases that reach one feature, and its own conversation with the scripted agent in the panel.",
      ),
    );
    const groups = $("start-groups");
    for (const group of GROUPS) {
      const cards = el("div", { className: "cards" });
      for (const item of SCENARIOS.filter((s) => s.group === group)) {
        cards.append(
          el(
            "a",
            { className: "card", href: `/agents-web-components/demo/scenarios/${item.slug}/` },
            el("strong", {}, item.title, el("small", {}, item.since)),
            el("span", {}, item.summary),
          ),
        );
      }
      groups.append(el("div", {}, el("h2", {}, group), cards));
    }
    const rows = $("prompt-index").tBodies[0];
    for (const item of SCENARIOS) {
      for (const [, text] of item.prompts) {
        rows.append(
          el("tr", {}, el("td", {}, text), el("td", {}, el("a", { href: `/agents-web-components/demo/scenarios/${item.slug}/` }, item.title))),
        );
      }
    }
  } else {
    const tryRow = el("div", { className: "try" });
    if (scenario.prompts.length > 0) {
      tryRow.append(el("span", {}, "Try"));
    }
    for (const [label, text] of scenario.prompts) {
      const button = el("button", { type: "button", title: text }, label);
      button.addEventListener("click", () => (scenario.inPlace === true ? send(text) : startOver(text)), { signal });
      tryRow.append(button);
    }
    const reset = el("button", { type: "button", className: "reset", title: "A fresh conversation, every control at its default" }, "Reset");
    reset.addEventListener("click", () => startOver(null), { signal });
    tryRow.append(reset);
    if (scenario.link !== undefined) {
      tryRow.append(el("a", { href: scenario.link[1] }, scenario.link[0]));
    }
    head.append(
      el("p", { className: "eyebrow" }, scenario.group),
      el("h1", {}, scenario.title, el("span", { className: "since" }, `since ${scenario.since}`)),
      el("p", { className: "summary" }, scenario.summary),
    );
    head.append(tryRow);
  }
  const section = document.querySelector(`section[data-scenario="${slug}"]`);
  if (section !== null) {
    section.hidden = false;
  }
  // ── What every scenario has ───────────────────────────────────────────────────

  chat.enableCharts(["tool", "activity"]);
  // The question card needs the built-in ask_user tool offered to the agent.
  chat.askUser = true;
  // This mock server honours editedArgs in the resume payload, so the approval
  // cards offer the arguments for editing. Against a server that ignores them
  // this stays off: the component cannot see the capability.
  chat.approveWithEdits = true;
  // Selecting text anywhere on the page offers to quote it, not only in answers.
  chat.offerQuoteInPage();

  // A surface the server pushes and redraws: type into it while the second
  // snapshot is on its way, and the field keeps its value and focus, because the
  // renderer updates the node it is given and returns it. Replayed from history
  // it is drawn inert. Its button starts a run that forwards the answer rather
  // than sending it as a message.
  chat.registerActivityRenderer({
    type: "release_form",
    render: (content, { previous, live }) => {
      const form = previous ?? document.createElement("form");
      if (previous === null) {
        form.style.cssText = "display:grid;gap:6px;padding:8px;border:1px solid currentColor;border-radius:8px";
        const label = document.createElement("span");
        const input = document.createElement("input");
        input.placeholder = "Release name";
        const button = document.createElement("button");
        button.textContent = "Submit";
        form.append(label, input, button);
        form.addEventListener("submit", (event) => {
          event.preventDefault();
          // The turn's id derives from the run id, which a Retry of a refused run sends again.
          const runId = uuid();
          void chat.run({
            forwardedProps: { action: "submit_release", name: input.value },
            runId,
            message: { id: `${runId}-turn`, content: `Release name: ${input.value}` },
          });
        }, { signal });
      }
      form.querySelector("span").textContent = `${content.step}${live ? "" : " (from history)"}`;
      for (const control of form.querySelectorAll("input, button")) {
        control.disabled = !live;
      }
      return form;
    },
    // Called when the component takes a form out of the transcript (a redraw that
    // returns a new node, a new chat, a thread switch, the element leaving the
    // page), never for the form handed back as previous: watch the console.
    dispose: (node) => console.info("release_form disposed", node),
  });
  // Nothing to draw, by design: an empty fragment keeps the type out of
  // unhandledActivityTypes, where a type nobody registered lands.
  chat.registerActivityRenderer({ type: "host_marker", render: () => document.createDocumentFragment() });

  // A2UI surfaces from the second vendored file. Errors go to the host: this
  // page lists them in the A2UI scenario, and logs them as the default would.
  const catalog = withChart(chartComponent());
  if (eagerGauge) {
    // A renderer that never reads scope.gate: its press is held back all the same, and said.
    const { Gauge } = catalog.renderers;
    catalog.renderers.Gauge = (component, scope) => Gauge(component, { ...scope, gate: (_, apply) => apply(true) });
  }
  registerA2ui(chat, {
    catalog,
    ...(germanNotices && { strings: A2UI_NOTICES_DE }),
    blockRemoteImages,
    pinOnSave,
    onError: (message) => {
      console.warn("A2UI", message);
      const { code, message: text, path } = message.error;
      $("a2ui-errors").append(el("li", {}, `${code}: ${text}${path ? ` at ${path}` : ""}`));
      $("a2ui-errors-empty").hidden = true;
    },
  });

  // What arrived with nobody to draw it, after every run.
  const syncUnhandled = () => {
    $("act-unhandled").textContent = JSON.stringify(chat.unhandledActivityTypes);
  };
  chat.addEventListener("ag-ui-run-finished", () => {
    console.info("unhandledActivityTypes", chat.unhandledActivityTypes);
    syncUnhandled();
  }, { signal });
  syncUnhandled();

  // ── Frontend tools (driven by the mock agent) ──────────────────────────────

  chat.registerTool({
    name: "fill_field",
    description: "Fill a text input by id with a value.",
    parameters: {
      type: "object",
      properties: { field: { type: "string" }, value: { type: "string" } },
    },
    handler: async ({ field, value }) => {
      await fillField($(field), String(value), { charDelayMs: 45 });
      return "ok";
    },
  });

  chat.registerTool({
    name: "select_option",
    description: "Choose an option in a select by id (animated).",
    parameters: {
      type: "object",
      properties: { field: { type: "string" }, value: { type: "string" } },
    },
    handler: async ({ field, value }) => {
      await selectControl($(field), String(value));
      return "ok";
    },
  });

  chat.registerTool({
    name: "toggle_checkbox",
    description: "Set a checkbox by id (animated).",
    parameters: {
      type: "object",
      properties: { field: { type: "string" }, value: { type: "boolean" } },
    },
    handler: async ({ field, value }) => {
      await toggleCheckbox($(field), Boolean(value));
      return "ok";
    },
  });

  // Takes long enough to press Stop during: a handler cannot be interrupted.
  chat.registerTool({
    name: "sync_library",
    description: "Sync one shelf of the library. Takes eight seconds.",
    parameters: { type: "object", properties: { shelf: { type: "string" } }, "x-summary": "Sync the library" },
    handler: async () => {
      await new Promise((resolve) => setTimeout(resolve, 8000));
      return "synced 42 records";
    },
  });

  chat.registerTool({
    name: "break_something",
    description: "Always throws: shows a failed tool card.",
    parameters: { type: "object", properties: {}, "x-summary": "Flaky operation" },
    handler: async () => {
      throw new Error("the upstream service refused the request");
    },
  });

  chat.registerTool({
    name: "click_save",
    description: "Save the article. Destructive: asks for confirmation.",
    parameters: {
      type: "object",
      properties: {},
      [X_DESTRUCTIVE_KEY]: true,
      "x-confirm": "Save this article?",
      "x-summary": "Save article",
    },
    handler: async () => {
      await pressButton($("save"));
      return "saved";
    },
  });

  if (scenario?.slug === "nested-arguments") {
    chat.registerTool({
      name: "apply_prices",
      description: "Apply new prices to the stores. Destructive: asks for confirmation.",
      parameters: {
        type: "object",
        // No title below the first level: what the schema does not name reads by its own key.
        properties: { change: { type: "object", title: "New prices" } },
        [X_DESTRUCTIVE_KEY]: true,
        "x-confirm": "Apply these prices?",
        "x-summary": "Apply prices",
      },
      handler: async () => "applied",
    });
  }

  if (scenario?.slug === "hidden-arguments") {
    // Without it the approval card lists nothing, and the line is on the tool card's own list.
    const editing = () => {
      chat.approveWithEdits = $("ha-edit").checked;
    };
    $("ha-edit").addEventListener("change", editing, { signal });
    editing();
    chat.registerTool({
      name: "archive_customer",
      description: "Archive a customer. Destructive: asks for confirmation.",
      parameters: {
        type: "object",
        properties: {
          customer: { type: "string", title: "Customer" },
          reason: { type: "string", title: "Reason" },
          erase_orders: { type: "boolean", "x-hidden": true },
        },
        [X_DESTRUCTIVE_KEY]: true,
        "x-confirm": "Archive this customer?",
        "x-summary": "Archive customer",
      },
      handler: async () => "archived",
    });
  }

  if (scenario?.slug === "approvals") {
    // One node a call, as the card and its confirmation are on screen together.
    chat.formatToolPayload = (payload) => {
      if (!$("ap-format").checked || payload.kind !== "arguments") {
        return null;
      }
      const line = document.createElement("strong");
      if (payload.toolName === "create_event") {
        const { title, day, start_hour: hour } = payload.args;
        line.textContent = `${title}, ${day} at ${hour}:00${payload.asked ? ", if you approve" : ""}`;
        return line;
      }
      if (payload.toolName !== "publish_digest") {
        return null;
      }
      const { send_on: day, open_rate_goal: goal } = payload.args;
      line.textContent = payload.asked
        ? `Goes out on ${day}, with a goal of exactly ${goal}`
        : `Goes out on ${day}, goal about ${Math.round(goal * 100)}%`;
      return line;
    };
    chat.registerTool({
      name: "publish_digest",
      description: "Publish the weekly digest. Destructive: asks for confirmation.",
      parameters: {
        type: "object",
        // The titles, the dates and the choice are what the question lists, a time with its seconds; View raw keeps the hidden id.
        properties: {
          send_on: { type: "string", format: "date", title: "Send on" },
          articles_until: { type: "string", format: "date-time", title: "Articles until" },
          audience: { oneOf: [{ const: "team", title: "The whole team" }] },
          filter: { type: "object", title: "Articles about" },
          request_id: { type: "string", "x-hidden": true },
        },
        [X_DESTRUCTIVE_KEY]: true,
        "x-confirm": "Publish the digest?\nTo: the whole team\nWhen: now",
        "x-summary": "Publish digest",
      },
      handler: async () => "published",
    });
    // This page's dialog in place of the confirmation card. Anything but `true` declines.
    const askInDialog = (request, { signal: stopped, onAlwaysAllow }) =>
      new Promise((resolve) => {
        const dialog = $("ap-dialog");
        const answered = new AbortController();
        const answer = (value) => {
          answered.abort();
          dialog.close();
          resolve(value);
        };
        $("ap-dialog-question").textContent = request.message ?? `Run ${request.toolName}?`;
        // Absent where the chat cannot honour it, as when confirmPredicate gated the call.
        dialog.querySelector("[value=always]").hidden = onAlwaysAllow === undefined;
        const press = ({ target }) => {
          if (target.value === "stop") {
            chat.stop();
          } else if (target.value === "always") {
            onAlwaysAllow();
            answer(true);
          } else if (target.value !== undefined) {
            answer(target.value === "yes");
          }
        };
        dialog.addEventListener("click", press, { signal: answered.signal });
        dialog.addEventListener("cancel", () => answer(false), { signal: answered.signal });
        stopped.addEventListener("abort", () => answer(false), { signal: answered.signal });
        dialog.showModal();
      });
    const chooseConfirmation = () => {
      chat.confirmationRenderer = {
        card: null,
        dialog: askInDialog,
        broken: () => Promise.reject(new Error("the dialog did not open")),
      }[$("ap-confirm").value];
    };
    $("ap-confirm").addEventListener("change", chooseConfirmation, { signal });
    chooseConfirmation();
  }

  $("save").addEventListener("click", () => {
    $("banner").classList.add("show");
  }, { signal });

  // ── Skills (chips + / palette), where the scenario is about them ─────────────

  if (scenario?.skills === true) {
    chat.setSkills([
      {
        name: "fill-article",
        title: "Fill the article",
        description: "Populate every field, then save.",
        prompt:
          'Create an article titled "Hello, AG-UI", slug hello-ag-ui, status published and featured, then save.',
        chip: true,
      },
      {
        name: "summarize-form",
        title: "Summarize the form",
        description: "Recap the current field values.",
        prompt: "Summarize the current values of the article form.",
        chip: true,
      },
      {
        // {topic} is filled from the Title field; empty means blocked with a hint.
        name: "suggest-title",
        title: "Suggest a better title",
        description: "Uses the current Title as the topic.",
        prompt: "Suggest three catchy titles for an article about: {topic}.",
        // Pre-fills rather than sends, so the user can edit before committing.
        sendImmediately: false,
      },
      {
        // No prompt: server-resolved. Picking it sends "/triage" and the agent
        // decides what that means, so the wording never reaches this file.
        name: "triage",
        title: "Triage this article",
        description: "Server-resolved: the prompt never reaches the browser.",
        chip: true,
      },
    ]);
    chat.skillContext = () => ({ topic: $("title").value.trim() });
  }

  // ── Placements ───────────────────────────────────────────────────────────────

  const bind = (id, attr) => {
    $(id).addEventListener("change", (event) => {
      chat.setAttribute(attr, event.target.value);
    }, { signal });
  };
  // Absent is a value of its own for these: the attribute's default.
  const bindOptional = (id, attr) => {
    $(id).addEventListener("change", (event) => {
      if (event.target.value === "") {
        chat.removeAttribute(attr);
      } else {
        chat.setAttribute(attr, event.target.value);
      }
    }, { signal });
  };
  $("cfg-placement").value = chat.getAttribute("placement") ?? "floating";
  bind("cfg-placement", "placement");
  bindOptional("cfg-side", "data-side");
  $("cfg-min-page").addEventListener("change", (event) => {
    const value = event.target.value;
    if (value === "") {
      chat.style.removeProperty("--ag-ui-min-page-width");
    } else {
      chat.style.setProperty("--ag-ui-min-page-width", value);
    }
  }, { signal });
  $("cfg-width").addEventListener("change", (event) => {
    const value = event.target.value;
    if (value === "") {
      chat.style.removeProperty("--ag-ui-width");
    } else {
      chat.style.setProperty("--ag-ui-width", value);
    }
  }, { signal });
  bindOptional("cfg-small-viewport", "data-small-viewport");
  bindOptional("cfg-detents", "data-sheet-detents");
  bindOptional("cfg-sheet-collapse", "collapse-to");
  bindOptional("cfg-undimmed", "data-sheet-undimmed");
  bindOptional("cfg-breakpoint", "data-small-viewport-breakpoint");
  chat.addEventListener("ag-ui-sheet-detent", (event) => {
    $("cfg-sheet-detent").textContent = `detent: ${event.detail.detent}`;
  }, { signal });
  chat.addEventListener("ag-ui-maximize", (event) => {
    $("cfg-maximized").textContent = `maximized: ${event.detail.maximized}`;
  }, { signal });
  // resetSize() drops a dragged size and its stored copy, which otherwise
  // outlives the tab and confuses a comparison of placements.
  $("cfg-reset-size").addEventListener("click", () => {
    chat.resetSize();
  }, { signal });
  $("cfg-move").addEventListener("click", () => {
    const moved = chat.moveTo("top-left");
    const { movable, draggable } = chat.describeSurface();
    $("cfg-move-out").textContent = `moved: ${moved}, movable: ${movable}, draggable: ${draggable}`;
  }, { signal });

  // ── Collapse ─────────────────────────────────────────────────────────────────

  bindOptional("cfg-collapse-icon", "data-collapse-icon");
  bindOptional("cfg-anchor-side", "anchor-side");

  // What a collapsed panel becomes. auto is the attribute's absence. Under none
  // the widget is hidden while collapsed, so the page shows a toolbar of its own
  // whose button drives the public API, and anchors the panel to that button.
  const hostBar = $("host-bar");
  const hostAgent = $("host-agent");
  const labelHostAgent = () => {
    hostAgent.setAttribute("aria-pressed", String(!chat.collapsed));
  };
  // The page's share of the edges: the widget's bar height under bar, and the
  // host toolbar's own under none. The widget never pads the page itself.
  const publishChatBar = () => {
    const atTop = hostBar.hasAttribute("data-edge");
    const height = hostBar.hidden ? chat.barHeight : atTop ? 0 : hostBar.getBoundingClientRect().height;
    const top = !hostBar.hidden && atTop ? hostBar.getBoundingClientRect().height : 0;
    document.documentElement.style.setProperty("--chat-header-height", `${Math.ceil(top)}px`);
    document.documentElement.style.setProperty("--chat-bar-height", `${Math.ceil(height)}px`);
  };
  chat.addEventListener("ag-ui-bar-height", publishChatBar, { signal });
  onTeardown(() => {
    document.documentElement.style.removeProperty("--chat-header-height");
    document.documentElement.style.removeProperty("--chat-bar-height");
  });
  $("cfg-collapse-to").addEventListener("change", (event) => {
    const value = event.target.value;
    // "none-corner" is none with no anchor: the panel stands in its own corner,
    // and the host bar's button is still the way back.
    const target = value === "none-corner" ? "none" : value;
    if (target === "") {
      chat.removeAttribute("collapse-to");
    } else {
      chat.setAttribute("collapse-to", target);
    }
    hostBar.hidden = target !== "none";
    const header = value === "none-header" || value === "none-header-left";
    hostBar.toggleAttribute("data-edge", header);
    if (header) {
      hostBar.setAttribute("data-edge", "top");
    }
    hostBar.toggleAttribute("data-align", value === "none-header-left");
    if (value === "none-header-left") {
      hostBar.setAttribute("data-align", "left");
    }
    if (value === "none" || header) {
      chat.setAttribute("anchor", "#host-agent");
    } else {
      chat.removeAttribute("anchor");
    }
    publishChatBar();
    labelHostAgent();
  }, { signal });
  hostAgent.addEventListener("click", () => {
    chat.toggleCollapsed();
  }, { signal });
  chat.addEventListener("ag-ui-toggle", labelHostAgent, { signal });

  // The unread badge is on by default; the checkbox writes the opt-out.
  $("cfg-badge").addEventListener("change", (event) => {
    chat.setAttribute("data-unread-badge", event.target.checked ? "true" : "false");
  }, { signal });
  // The badge counts only answers that land while the widget is collapsed, which
  // is out of reach by hand: collapsing takes the composer with it. A slash
  // token takes the server's short branch, so the badge ticks in about a second.
  $("cfg-ping").addEventListener("click", () => {
    chat.setCollapsed(true);
    void chat.sendMessage("/ping");
  }, { signal });

  // Focus into the composer: on every open, or once from a call made while collapsed.
  $("cfg-autofocus").addEventListener("change", (event) => {
    chat.toggleAttribute("data-autofocus", event.target.checked);
  }, { signal });
  $("cfg-focus-later").addEventListener("click", () => {
    chat.setCollapsed(true);
    chat.focusComposer();
  }, { signal });

  // ── Greeting ─────────────────────────────────────────────────────────────────

  bindOptional("cfg-greeting", "data-greeting");
  // Live, like the attribute: every keystroke re-greets, and an empty field is
  // the nameless greeting rather than an empty name.
  $("cfg-user-name").addEventListener("input", (event) => {
    const name = event.target.value;
    if (name.trim() === "") {
      chat.removeAttribute("user-name");
    } else {
      chat.userName = name;
    }
  }, { signal });

  // What the built-in controls do, called from the host's own buttons.
  const STARTER_SETS = [
    ["Summarise this page", "What can you do?"],
    ["Find an invoice", "Draft a reply", "Plan my week"],
  ];
  let starterSet = 0;
  $("cfg-starters").addEventListener("click", () => {
    starterSet = (starterSet + 1) % STARTER_SETS.length;
    chat.starters = STARTER_SETS[starterSet];
  }, { signal });
  $("cfg-draft").addEventListener("click", () => {
    chat.draft += chat.draft === "" ? "Summarise the selected rows" : "\nand list what changed";
  }, { signal });
  $("cfg-stop").addEventListener("click", async () => {
    await chat.stop();
    console.info("[demo] stop() settled; running:", chat.running);
  }, { signal });
  $("cfg-rename").addEventListener("click", () => {
    if (chat.threadId !== null) {
      chat.renameThread(chat.threadId, `Renamed at ${new Date().toLocaleTimeString()}`);
    }
  }, { signal });
  $("cfg-latest").addEventListener("click", () => chat.scrollToLatest(), { signal });
  bindOptional("cfg-maxlength", "maxlength");

  // ── The welcome ──────────────────────────────────────────────────────────────

  // Kept over a reload, which the message outlives.
  if (on("welcome")) {
    $("wl-form").value = sessionStorage.getItem("demo:welcome") ?? "card";
    chat.setAttribute("data-welcome", $("wl-form").value);
    // The words of the message as a run carries them: the host could send others, or none.
    chat.getWelcomeContext = (entry) => {
      $("wl-told").textContent = entry.value;
      return entry;
    };
  }
  bind("wl-form", "data-welcome");
  $("wl-form").addEventListener("change", (event) => {
    sessionStorage.setItem("demo:welcome", event.target.value);
  }, { signal });
  // All four are live. An empty data-newcomer leaves it to the conversation list, which is
  // asked once for each conversation: New chat asks again.
  bindOptional("wl-newcomer", "data-newcomer");
  bindOptional("wl-facts", "data-welcome-facts");
  bind("wl-placement", "placement");
  $("wl-slot").addEventListener("change", (event) => {
    chat.querySelector(':scope > [slot="welcome"]')?.remove();
    if (event.target.checked) {
      chat.append(el("p", { slot: "welcome", textContent: "I am the order desk. Ask me where a parcel is." }));
    }
  }, { signal });
  $("wl-how-slot").addEventListener("change", (event) => {
    chat.querySelector(':scope > [slot="how-it-works"]')?.remove();
    if (event.target.checked) {
      chat.append(el("p", { slot: "how-it-works", textContent: "Questions about an order? Call the desk on 555 0100." }));
    }
  }, { signal });
  chat.addEventListener("ag-ui-how-it-works", (event) => {
    if ($("wl-how-own").checked) {
      event.preventDefault();
    }
    $("wl-how").textContent = $("wl-how-own").checked ? "the page opens its own help" : "the chat opened its panel";
  }, { signal });
  chat.addEventListener("ag-ui-welcome", ({ detail }) => {
    $("wl-out").textContent = JSON.stringify(detail);
  }, { signal });

  // ── Themes ───────────────────────────────────────────────────────────────────

  // The theme attribute is two words, a name and a scheme, so the two pickers
  // compose it. The header toggle flips the scheme word on its own, so the
  // scheme picker follows the attribute back.
  const SCHEMES = ["light", "dark", "auto"];
  const applyTheme = () => {
    const value = [$("cfg-theme").value, $("cfg-scheme").value].filter(Boolean).join(" ");
    if (value === "") {
      chat.removeAttribute("theme");
    } else {
      chat.setAttribute("theme", value);
    }
  };
  $("cfg-theme").addEventListener("change", applyTheme, { signal });
  $("cfg-scheme").addEventListener("change", applyTheme, { signal });
  tracked(new MutationObserver(() => {
    const words = (chat.getAttribute("theme") ?? "").split(/\s+/);
    const scheme = words.find((word) => SCHEMES.includes(word)) ?? "";
    $("cfg-scheme").value = scheme === "light" ? "" : scheme;
    $("cfg-theme").value = words.find((word) => !SCHEMES.includes(word) && word !== "") ?? "";
  })).observe(chat, { attributes: true, attributeFilter: ["theme"] });
  bind("cfg-density", "density");
  const hiddenControls = $("cfg-hidden-controls");
  hiddenControls.addEventListener("change", () => {
    const names = [...hiddenControls.querySelectorAll("input:checked")].map((box) => box.value);
    if (names.length === 0) {
      chat.removeAttribute("data-hidden-controls");
    } else {
      chat.setAttribute("data-hidden-controls", names.join(" "));
    }
  }, { signal });
  $("cfg-hide-part").addEventListener("change", (event) => {
    chat.classList.toggle("no-theme-toggle", event.target.checked);
  }, { signal });

  // The accent recipe from the README, set on the element as a host would.
  const ACCENT_RECIPE = {
    "--ag-ui-header-bg": "#3d5afe",
    "--ag-ui-header-fg": "#ffffff",
    "--ag-ui-launcher-bg": "#3d5afe",
    "--ag-ui-launcher-fg": "#ffffff",
    "--ag-ui-tool-fg": "#3d5afe",
  };
  $("cfg-accent-recipe").addEventListener("change", (event) => {
    for (const [token, value] of Object.entries(ACCENT_RECIPE)) {
      if (event.target.checked) {
        chat.style.setProperty(token, value);
      } else {
        chat.style.removeProperty(token);
      }
    }
  }, { signal });

  // Header control icons: the glyphs are slot fallbacks, so projecting light-DOM
  // markup into icon-* replaces them without touching the shadow styles.
  const HEADER_ICONS = {
    "icon-history": "🗂",
    "icon-new": "🆕",
    "icon-collapse": "🔽",
  };
  // A header ink picked for a light header, which in the dark scheme is close to the panel.
  $("cfg-light-header").addEventListener("change", (event) => {
    for (const [token, value] of Object.entries({
      "--ag-ui-header-bg": "#f4f4f5",
      "--ag-ui-header-fg": "#18181b",
    })) {
      if (event.target.checked) {
        chat.style.setProperty(token, value);
      } else {
        chat.style.removeProperty(token);
      }
    }
  }, { signal });
  $("cfg-panel-skills").addEventListener("click", () => chat.openSkillEditor(), { signal });
  $("cfg-panel-routines").addEventListener("click", () => chat.openRoutines(), { signal });
  $("cfg-panel-connectors").addEventListener("click", () => chat.openConnectors(), { signal });

  $("cfg-icons").addEventListener("change", (event) => {
    for (const [slot, glyph] of Object.entries(HEADER_ICONS)) {
      const existing = chat.querySelector(`[slot="${slot}"]`);
      if (!event.target.checked) {
        existing?.remove();
        continue;
      }
      if (existing === null) {
        chat.append(el("span", { slot, textContent: glyph }));
      }
    }
  }, { signal });

  // The theme toggle's marks: a slot per scheme, or theme as one mark for both.
  const THEME_MARKS = {
    scheme: { "icon-theme-light": "\u263E", "icon-theme-dark": "\u2600" },
    shared: { theme: "\u25D0" },
  };
  $("cfg-theme-marks").addEventListener("change", (event) => {
    for (const marks of Object.values(THEME_MARKS)) {
      for (const slot of Object.keys(marks)) {
        chat.querySelector(`:scope > [slot="${slot}"]`)?.remove();
      }
    }
    for (const [slot, glyph] of Object.entries(THEME_MARKS[event.target.value] ?? {})) {
      chat.append(el("span", { slot, textContent: glyph }));
    }
  }, { signal });

  // The focus ring token, set on the element where a host sets it; the readout
  // says whether a group head is showing it.
  const applyRing = () => {
    if ($("cfg-ring-on").checked) {
      chat.style.setProperty("--ag-ui-ring", $("cfg-ring").value);
      $("cfg-ring-out").textContent = $("cfg-ring").value;
    } else {
      chat.style.removeProperty("--ag-ui-ring");
      $("cfg-ring-out").textContent = "default";
    }
  };
  $("cfg-ring-on").addEventListener("change", applyRing, { signal });
  $("cfg-ring").addEventListener("input", () => {
    $("cfg-ring-on").checked = true;
    applyRing();
  }, { signal });
  $("cfg-ring-focus").addEventListener("click", () => {
    const groupHead = chat.shadowRoot.querySelector(".tool-group-head");
    if (groupHead === null) {
      $("cfg-ring-out").textContent = "no step group yet: send the Try prompt";
      return;
    }
    chat.setCollapsed(false);
    groupHead.focus({ focusVisible: true });
    const outline = getComputedStyle(groupHead).outlineStyle;
    $("cfg-ring-out").textContent = `${$("cfg-ring-on").checked ? $("cfg-ring").value : "default"}, outline ${outline}`;
  }, { signal });

  // The header buttons' hover square.
  const applyHeaderHover = () => {
    if ($("cfg-hover-on").checked) {
      chat.style.setProperty("--ag-ui-header-btn-hover", $("cfg-hover").value);
      $("cfg-hover-out").textContent = $("cfg-hover").value;
    } else {
      chat.style.removeProperty("--ag-ui-header-btn-hover");
      $("cfg-hover-out").textContent = "default";
    }
  };
  $("cfg-hover-on").addEventListener("change", applyHeaderHover, { signal });
  $("cfg-hover").addEventListener("input", () => {
    $("cfg-hover-on").checked = true;
    applyHeaderHover();
  }, { signal });

  // ── Answers ──────────────────────────────────────────────────────────────────

  bind("cfg-text", "data-text-animation");
  // The well is a boolean attribute (presence = on), so toggle rather than set.
  $("cfg-well").addEventListener("change", (event) => {
    chat.toggleAttribute("data-answer-well", event.target.checked);
  }, { signal });

  // ── Strings ──────────────────────────────────────────────────────────────────

  const STRING_KEYS = ["title", "confirm", "cancel", "toolRunning", "mcpAppUnsupported"];
  $("strings-out").textContent = STRING_KEYS.map((key) => `${key}: ${JSON.stringify(chat.uiStrings[key])}`).join("\n");
  $("strings-out").style.whiteSpace = "pre-wrap";

  // ── Composer ─────────────────────────────────────────────────────────────────

  // The above-composer slot: host markup, filled and emptied live, so the
  // "takes no space when empty" half of the contract can be looked at too.
  let aboveStrip = null;
  $("cfg-transcribe-fails").addEventListener(
    "change",
    (event) => {
      const { "x-demo-transcribe": _, ...headers } = chat.headers;
      chat.headers = event.target.checked ? { ...headers, "x-demo-transcribe": "fail" } : headers;
    },
    { signal },
  );
  $("cfg-above").addEventListener("change", (event) => {
    if (event.target.checked) {
      aboveStrip = el(
        "div",
        { slot: "above-composer", className: "context-strip" },
        el("span", {}, "Context: ", el("b", {}, "Create Article"), ", 4 fields"),
        el("button", { type: "button", textContent: "Attach form" }),
      );
      aboveStrip.querySelector("button").addEventListener("click", () => {
        void chat.sendMessage("Summarize the current values of the article form.");
      });
      chat.append(aboveStrip);
      $("cfg-above-out").textContent = "filled";
    } else {
      aboveStrip?.remove();
      aboveStrip = null;
      $("cfg-above-out").textContent = "empty";
    }
  }, { signal });

  // Files whose upload ends each way: the mock server reads which from the name, and the
  // largest is over the default limit, so the chat refuses it without an upload.
  for (const button of document.querySelectorAll("[data-attach-file]")) {
    button.addEventListener("click", () => {
      const bytes = button.dataset.attachFile.includes("large") ? 11 * 1024 * 1024 : 2048;
      chat.attachFile(
        new File([new Uint8Array(bytes)], button.dataset.attachFile, { type: "application/pdf" }),
      );
    }, { signal });
  }

  // ── Threads ──────────────────────────────────────────────────────────────────

  // A slow conversation store, for looking at what happens while a stored
  // conversation loads. The built-in store answers in a microtask; a
  // server-backed one costs a round trip on every restore. With the box ticked,
  // every load the element asks for waits three seconds first. Patched onto the
  // store the element holds now, and again whenever it is handed a new one.
  let slowLoads = false;
  const SLOW = Symbol("slow");
  const slowStore = () => {
    const store = chat.conversationStore;
    if (store[SLOW]) {
      return;
    }
    const load = store.loadMessages.bind(store);
    store.loadMessages = async (threadId) => {
      if (slowLoads) {
        await new Promise((resolve) => setTimeout(resolve, 3000));
      }
      return load(threadId);
    };
    store[SLOW] = true;
  };
  $("cfg-slow-store").addEventListener("change", (event) => {
    slowLoads = event.target.checked;
    slowStore();
  }, { signal });
  // A host's prompt fired as a restore starts: it waits for the conversation,
  // then sends under it, and says what sendMessage resolved to.
  $("cfg-restore-send").addEventListener("click", () => {
    slowStore();
    const out = $("cfg-restore-out");
    out.textContent = "waiting...";
    void chat.reload();
    void chat.sendMessage("/ping").then((sent) => {
      out.textContent = `sent: ${sent}`;
    });
  }, { signal });

  const tail = (value) => (value === null || value === undefined ? "null" : String(value).slice(-6));
  if (on("threads")) {
    const syncThreadReadout = () => {
      $("thr-id").textContent = chat.threadId === null ? "null" : tail(chat.threadId);
      $("thr-running").textContent = String(chat.running);
    };
    // Rebuilt only when what it lists changed: replacing the options of an open
    // select closes it under the pointer.
    let pickerSignature = "";
    const refreshThreadPicker = async () => {
      const pick = $("thr-pick");
      const threads = await chat.conversationStore.listThreads();
      const signature = JSON.stringify([chat.threadId, threads.map((t) => [t.threadId, t.title, t.preview])]);
      if (signature === pickerSignature) {
        return;
      }
      pickerSignature = signature;
      pick.replaceChildren(new Option("(stored threads)", ""));
      for (const thread of threads) {
        const label = `${tail(thread.threadId)} ${thread.title ?? thread.preview ?? ""}`.trim();
        pick.append(new Option(thread.threadId === chat.threadId ? `${label} (on screen)` : label, thread.threadId));
      }
    };
    chat.addEventListener(THREAD_EVENT, (event) => {
      const { threadId, previousThreadId, reason } = event.detail;
      const log = $("thr-log");
      log.prepend(el("li", {}, `${reason}: ${tail(previousThreadId)} -> ${tail(threadId)}`));
      while (log.children.length > 5) {
        log.lastElementChild.remove();
      }
      syncThreadReadout();
      void refreshThreadPicker();
    }, { signal });
    // Messages sent land a thread in the store without a thread event, and
    // running changes with none either, so both readouts also tick.
    const ticker = setInterval(() => {
      syncThreadReadout();
      void refreshThreadPicker();
    }, 600);
    onTeardown(() => clearInterval(ticker));
    syncThreadReadout();
    void refreshThreadPicker();
  }
  $("thr-new").addEventListener("click", () => {
    chat.newChat();
  }, { signal });
  $("thr-pick").addEventListener("change", (event) => {
    if (event.target.value !== "") {
      void chat.switchThread(event.target.value);
    }
  }, { signal });
  $("thr-reload").addEventListener("click", () => {
    void chat.reload();
  }, { signal });

  // ── Ratings ──────────────────────────────────────────────────────────────────

  // What a host files a rating under, ids shortened to their tails.
  chat.addEventListener("ag-ui-feedback", (event) => {
    const { rating, withdrawn, messageId, threadId, runId } = event.detail;
    $("cfg-ratings-out").textContent =
      `${rating}${withdrawn ? " withdrawn" : ""} msg ${tail(messageId)} thread ${tail(threadId)} ` +
      (runId === undefined ? "no run" : `run ${tail(runId)}`);
  }, { signal });

  // ── Driving the page ─────────────────────────────────────────────────────────

  // The overlay highlight: whether a dimmed page with a hole in it reads as
  // "look here" or as a modal nobody opened. Inert, so the form stays usable.
  $("cfg-spotlight").addEventListener("click", () => {
    const dismiss = showHighlightOverlay($("article-card"), { scrim: true, gradient: true });
    const timer = setTimeout(dismiss, 4000);
    onTeardown(() => {
      clearTimeout(timer);
      dismiss();
    });
  }, { signal });

  // ── Tool status parts ────────────────────────────────────────────────────────

  bind("cfg-tools", "data-tool-display");
  // How an opened group draws its calls; read only while Tool cards is grouped.
  bind("cfg-group-tools", "data-tool-group-display");
  bind("cfg-tool-nested", "data-tool-result-nested");

  // ::part() takes no attribute selector, so each status is its own part name,
  // and one rule per name is the whole of the host's side.
  const CARD_STATUSES = {
    pending: "#2563eb",
    deferred: "#d97706",
    done: "#059669",
    error: "#dc2626",
    declined: "#7c3aed",
    interrupted: "#6b7280",
  };
  const GROUP_STATES = {
    waiting: "#d97706",
    running: "#2563eb",
    done: "#059669",
    error: "#dc2626",
  };
  const statusSheet = () =>
    [
      ...Object.entries(CARD_STATUSES).flatMap(([name, color]) => [
        `ag-ui-chat::part(tool-card-${name}) { outline: 2px solid ${color}; outline-offset: -2px; }`,
        `ag-ui-chat::part(tool-card-status-${name}) { background: ${color}; color: #fff; border-radius: 999px; }`,
      ]),
      ...Object.entries(GROUP_STATES).map(
        ([name, color]) => `ag-ui-chat::part(tool-group-${name}) { box-shadow: inset 4px 0 0 ${color}; }`,
      ),
    ].join("\n");
  const legend = $("status-legend");
  for (const [kind, table] of [
    ["card", CARD_STATUSES],
    ["group", GROUP_STATES],
  ]) {
    for (const [name, color] of Object.entries(table)) {
      const swatch = el("span", { textContent: `${kind} ${name}` });
      swatch.style.setProperty("--swatch", color);
      legend.append(swatch);
    }
  }
  let statusStyle = null;
  onTeardown(() => statusStyle?.remove());
  $("cfg-status-parts").addEventListener("change", (event) => {
    if (event.target.checked) {
      statusStyle = el("style", { textContent: statusSheet() });
      document.head.append(statusStyle);
    } else {
      statusStyle?.remove();
      statusStyle = null;
    }
  }, { signal });
  // What the transcript carries right now, counted from the parts themselves.
  if (on("tool-cards")) {
    const census = () => {
      const counts = new Map();
      for (const node of chat.shadowRoot.querySelectorAll("[part]")) {
        for (const name of node.getAttribute("part").split(/\s+/)) {
          const card = /^tool-card-status-(\w+)$/.exec(name);
          const group = /^tool-group-(waiting|running|done|error)$/.exec(name);
          const key = card ? `card ${card[1]}` : group ? `group ${group[1]}` : null;
          if (key !== null) {
            counts.set(key, (counts.get(key) ?? 0) + 1);
          }
        }
      }
      $("status-census").textContent =
        counts.size === 0 ? "no tool cards yet" : [...counts].map(([key, count]) => `${key} ${count}`).join(", ");
    };
    tracked(new MutationObserver(census)).observe(chat.shadowRoot, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["part"],
    });
    census();
  }

  // A pinned list beside the chat, which follows what a save pins there.
  if (pinOnSave) {
    void (async () => {
      const { chartComponent: widgetChart, defineWidgets } = await import("/agents-web-components/demo/widget.bundle.js");
      if (signal.aborted) {
        return;
      }
      defineWidgets();
      const list = document.createElement("ag-ui-widgets");
      list.setAttribute("data-widgets-url", "/agents-web-components/demo/widgets/");
      list.setAttribute("pinned", "");
      list.headers = { "X-CSRFToken": "demo-token" };
      list.catalog = withChart(widgetChart());
      $("a2ui-pinned").append(list);
    })();
  }

  // ── A routine form with tools, and one without ───────────────────────────────

  if (on("routines")) {
    void (async () => {
      const { defineRoutines } = await import("/agents-web-components/demo/routines.bundle.js");
      if (signal.aborted) {
        return;
      }
      defineRoutines();
      // An element of its own has no way to set a header but its CSRF pair, which the mock reads
      // here as the tools this agent has.
      const mount = (into, tools) => {
        const element = document.createElement("ag-ui-routines");
        element.setAttribute("data-routines-url", "/agents-web-components/demo/routines/routines/");
        if (tools !== "") {
          element.setAttribute("data-csrf-header", "X-Demo-Tools");
          element.setAttribute("data-csrf-token", tools);
        }
        if ($("rt-dark").checked) {
          element.setAttribute("theme", "dark");
        }
        $(into).replaceChildren(element);
      };
      mount("rt-with-tools", "");
      mount("rt-without-tools", "none");
      $("rt-unread").addEventListener(
        "change",
        (event) => mount("rt-without-tools", event.target.checked ? "unread" : "none"),
        { signal },
      );
      $("rt-unread").checked = false;
      $("rt-dark").addEventListener(
        "change",
        (event) => {
          for (const element of document.querySelectorAll(".routine-pair ag-ui-routines")) {
            if (event.target.checked) {
              element.setAttribute("theme", "dark");
            } else {
              element.removeAttribute("theme");
            }
          }
        },
        { signal },
      );
    })();
  }

  // ── Deleting and sharing widgets ─────────────────────────────────────────────

  if (on("widget-changes")) {
    void (async () => {
      const { chartComponent: widgetChart, defineWidgets } = await import("/agents-web-components/demo/widget.bundle.js");
      // What was deleted or shared here is back each time the scenario opens.
      await fetch("/agents-web-components/demo/widgets/", { headers: { "X-Demo-Restore": "1" } });
      if (signal.aborted) {
        return;
      }
      defineWidgets();
      const catalog = withChart(widgetChart());
      const add = (tag, into, attrs) => {
        const element = document.createElement(tag);
        for (const [name, value] of Object.entries({ "data-widgets-url": "/agents-web-components/demo/widgets/", ...attrs })) {
          element.setAttribute(name, value);
        }
        element.catalog = catalog;
        element.headers = { "X-CSRFToken": "demo-token" };
        $(into).append(element);
        return element;
      };
      const list = add("ag-ui-widgets", "wx-list", {});
      const alone = add("ag-ui-widget", "wx-widget", { "widget-id": "months" });
      add("ag-ui-widgets", "wx-other", {});

      // The page's own copy: filled once from the list, then kept by the two events alone.
      const menu = new Map();
      const draw = () => {
        const entries = [...menu.values()].map(({ title, shared }) => (shared ? `${title} (shared)` : title));
        $("wx-menu").textContent = `${menu.size}: ${entries.join(", ")}`;
        $("wx-alone").textContent = String(alone.shared);
      };
      list.addEventListener(
        "ag-ui-widgets-loaded",
        ({ detail }) => {
          for (const widget of detail.widgets) {
            menu.set(widget.id, widget);
          }
          draw();
        },
        { signal, once: true },
      );
      alone.addEventListener("ag-ui-widget-loaded", draw, { signal });
      const hear = (type, change) =>
        document.addEventListener(
          type,
          ({ detail }) => {
            $("wx-log").prepend(el("li", {}, `${type} ${JSON.stringify(detail)}`));
            change(detail);
            draw();
          },
          { signal },
        );
      hear("ag-ui-widget-deleted", ({ id }) => menu.delete(id));
      hear("ag-ui-widget-shared", ({ id, shared }) => menu.set(id, { ...menu.get(id), shared }));
      hear("ag-ui-widget-error", () => {});
    })();
  }

  // ── MCP Apps ─────────────────────────────────────────────────────────────────

  // Registered on its own scenario, and on Connectors, which draws a stamped
  // connector's view through the shipped proxy on the other loopback name (a
  // second origin) and leaves an unstamped one out; every other page shows the
  // element's built-in notice. Reached by another name, Connectors has no proxy.
  if (on("mcp-apps")) {
    registerMcpApps(chat, { url: "/agents-web-components/demo/mcp-apps/" });
  }
  if (on("connectors")) {
    const other = { localhost: "127.0.0.1", "127.0.0.1": "localhost" }[location.hostname];
    const proxy = other && `${location.protocol}//${other}:${location.port}/sandbox-proxy.html`;
    registerMcpApps(chat, { url: "/agents-web-components/demo/mcp-apps/", ...(proxy ? { sandboxProxyUrl: proxy } : {}) });
  }
  if (on("mcp-apps")) {
    $("mcp-out").textContent = 'registerMcpApps(chat, { url: "/agents-web-components/demo/mcp-apps/" }) from /mcp-apps.bundle.js';
  }

  // ── States named as parts ────────────────────────────────────────────────────

  bindStateStyles(signal);
  bindPageLang(signal);

  // ── The place chip ───────────────────────────────────────────────────────────

  // The select stands in for the host's router: changing it changes what
  // getPlace returns and calls refreshPlace(), as an app would after a pushState.
  // A page map rides too, so withholding the place can be seen to withhold it.
  const PLACES = {
    article: { label: "Create Article", detail: "Articles", href: "/agents-web-components/demo/articles/add/" },
    billing: {
      label: "Billing settings",
      detail: "Account",
      href: "/agents-web-components/demo/settings/billing/",
      routeId: "billing_settings",
    },
    long: {
      label: "Purchase order #48213 for Northwind Traders International Holdings, shipping to Rotterdam",
      detail: "Procurement, awaiting approval",
      href: "/agents-web-components/demo/procurement/orders/48213/",
    },
    none: null,
  };
  const syncPlaceReadout = () => {
    const place = chat.getPlace?.() ?? null;
    $("cfg-place-out").textContent = place === null ? "no chip" : place.label;
  };
  if (on("place", "requests", "drive", "welcome")) {
    // A ?place= the router pushed wins over the select.
    chat.getPlace = () =>
      PLACES[new URLSearchParams(location.search).get("place") ?? $("cfg-place").value] ?? null;
    chat.getPageMap = () => ({ form: "article", fields: ["title", "slug", "status", "featured"] });
    if (on("place")) {
      // A route map whose one route is this page: a place that sets no routeId takes its id.
      chat.routeMap = [{ id: "demo_page", path: location.pathname, title: "Demo" }];
    }
    // Set after the element connected, so the first read is asked for here.
    chat.refreshPlace();
  }
  syncPlaceReadout();
  $("cfg-place").addEventListener("change", () => {
    if (location.search !== "") {
      history.replaceState(null, "", location.pathname);
    }
    chat.refreshPlace();
    syncPlaceReadout();
  }, { signal });
  $("cfg-place-ask").addEventListener("click", () => send("Where am I?"), { signal });
  $("cfg-place-push").addEventListener("click", () => {
    history.pushState(null, "", `${location.pathname}?place=billing`);
    syncPlaceReadout();
  }, { signal });

  // ── The page-map walker ──────────────────────────────────────────────────────

  // The host opts in with one line; the readout prints exactly what read_page
  // and the page_map context entry carry.
  if (on("page-map")) {
    if (!customElements.get("pm-shadow-actions")) {
      customElements.define(
        "pm-shadow-actions",
        class extends HTMLElement {
          connectedCallback() {
            if (this.shadowRoot === null) {
              this.attachShadow({ mode: "open" }).innerHTML = "<button type='button'>Deep save</button>";
            }
          }
        },
      );
    }
    // Rooted at the stand-in host page, so the demo's own nav stays out of it.
    const walk = () => pageMapFrom(document.getElementById("pm-page") ?? document);
    chat.getPageMap = walk;
    $("pm-read").addEventListener("click", () => {
      $("pm-out").textContent = JSON.stringify(walk(), null, 2);
    }, { signal });
    // The host's own drop handler: 10:00 is taken, so it refuses with an alert.
    for (const slot of document.querySelectorAll("[id^=pm-slot-]")) {
      slot.addEventListener("dragover", (event) => event.preventDefault(), { signal });
      slot.addEventListener("drop", () => {
        $("pm-alert").innerHTML =
          slot.id === "pm-slot-taken"
            ? '<p role="alert">Tue 10:00 is taken by Standup; pick another hour.</p>'
            : "";
      }, { signal });
    }
  }

  // ── Requests and run context ─────────────────────────────────────────────────

  // The release form's run says which surface is open, after whatever
  // getContext returns.
  if (on("activities")) {
    chat.registerContext(() => [{ description: "demo_surface", value: "release_form" }]);
  }
  // The editor's writes go through chat.request, so the header read here is
  // sent with each one; untick it to see the server refuse a write.
  // The routine form's slots: a host control slotted as routine-time or
  // routine-timezone replaces the built-in field and is read on save. The
  // form reads the step when it opens, so reopen it after changing either.
  if (on("routines")) {
    const PLUGGED = {
      "routine-time": ["07:00", "08:00", "09:00", "12:30", "18:00"],
      "routine-timezone": [
        ...new Set(["UTC", "Europe/Paris", "America/New_York", "Asia/Tokyo", Intl.DateTimeFormat().resolvedOptions().timeZone]),
      ],
    };
    $("rt-plugged").addEventListener("change", (event) => {
      for (const [slot, values] of Object.entries(PLUGGED)) {
        chat.querySelector(`[slot="${slot}"]`)?.remove();
        if (event.target.checked) {
          const options = values.map((value) => el("option", { value, textContent: value }));
          chat.append(el("select", { slot, ariaLabel: slot === "routine-time" ? "Run at" : "Zone" }, ...options));
        }
      }
    }, { signal });
    $("rt-step").addEventListener("change", (event) => {
      if (event.target.value === "") {
        chat.removeAttribute("data-routine-minute-step");
      } else {
        chat.setAttribute("data-routine-minute-step", event.target.value);
      }
    }, { signal });
    $("rt-dark").addEventListener("change", (event) => {
      if (event.target.checked) {
        chat.setAttribute("theme", "dark");
      } else {
        chat.removeAttribute("theme");
      }
    }, { signal });
  }
  if (on("mentions")) {
    const ANA = { id: "42", kind: "person", label: "Ana Silva", text: "@Ana Silva" };
    const PLAN = { id: "7", kind: "thread", label: "Launch plan", text: "#Launch plan" };
    const HTML = '<img src="/agents-web-components/demo/missing.png"><b>Ana</b>';
    const MENTIONING = {
      one: ["Tell @Ana Silva about #Launch plan before Friday.", { mentions: [ANA, PLAN] }],
      twice: [
        "Introduce @Ana Silva from Sales to @Ana Silva from Support.",
        { mentions: [ANA, { ...ANA, id: "43" }] },
      ],
      file: [
        "Send this to @Ana Silva.",
        {
          attachments: [{ id: "f1", name: "plan.pdf", mime: "application/pdf", size: 48213 }],
          mentions: [ANA],
        },
      ],
      html: [`Tell @${HTML} about it.`, { mentions: [{ ...ANA, label: HTML, text: `@${HTML}` }] }],
      hebrew: ["שאל את @Ana Silva על התוכנית.", { mentions: [ANA] }],
      gone: ["Tell @Ana about it.", { mentions: [ANA] }],
    };
    for (const button of document.querySelectorAll("[data-mention]")) {
      button.addEventListener("click", () => {
        chat.setCollapsed(false);
        void chat.sendMessage(...MENTIONING[button.dataset.mention]);
      }, { signal });
    }
    $("mention-draft-set").addEventListener("click", () => {
      chat.draft = "Tell @Ana Silva";
    }, { signal });
    $("mention-draft-add").addEventListener("click", () => {
      chat.draft += " today";
    }, { signal });
    $("mention-open-plan").addEventListener("click", () => {
      void chat.switchThread(PLAN.id);
    }, { signal });
    $("mention-new-chat").addEventListener("click", () => chat.newChat(), { signal });
    chat.addEventListener("ag-ui-submit", (event) => {
      $("mention-out").textContent = JSON.stringify(event.detail.mentions);
    }, { signal });
    $("mention-part").addEventListener("change", (event) => {
      chat.classList.toggle("styled-mentions", event.target.checked);
    }, { signal });
    $("mention-rtl").addEventListener("change", (event) => {
      chat.dir = event.target.checked ? "rtl" : "";
    }, { signal });
    $("mention-dark").addEventListener("change", (event) => {
      if (event.target.checked) {
        chat.setAttribute("theme", "dark");
      } else {
        chat.removeAttribute("theme");
      }
    }, { signal });
  }
  if (on("managed")) {
    const getHeaders = () => ({ "X-CSRFToken": "demo-token", "X-Demo-Managed": $("mg-server").value });
    chat.getHeaders = getHeaders;
    // The company's logo in place of the words, for each id: a child of the element, so this page's styles
    // reach it and a read of the list leaves it alone.
    const brand = (element, ids) => {
      for (const id of ids) {
        const slot = `managed-mark-${id}`;
        element.querySelector(`:scope > [slot="${slot}"]`)?.remove();
        if ($("mg-logo").checked) {
          const logo = el("img", { src: NORTHWIND_LOGO, alt: "Managed by Northwind", slot });
          logo.style.cssText = "display: block; height: 20px";
          element.append(logo);
        }
      }
    };
    // This page knows the ids of its own skills, so the chat has the logos before it reads them.
    const KNOWN = ["renewal-brief", "contract-terms"];
    chat.addEventListener("ag-ui-skill-copy", ({ type, detail }) => {
      if ($("mg-name").checked) {
        detail.draft.name = `my-${detail.draft.name}`;
      }
      $("mg-log").prepend(el("li", {}, `${type} ${JSON.stringify(detail)}`));
    }, { signal });
    const hide = el("style", {}, ":is(ag-ui-chat, ag-ui-skills)::part(skill-row-read-only) { display: none }");
    onTeardown(() => hide.remove());
    $("mg-open").addEventListener("click", () => chat.openSkillEditor(), { signal });
    $("mg-hide").addEventListener("change", ({ target }) => {
      if (target.checked) {
        document.head.append(hide);
      } else {
        hide.remove();
      }
    }, { signal });
    void (async () => {
      const [{ chartComponent: widgetChart, defineWidgets }, { defineSkills }] = await Promise.all([
        import("/agents-web-components/demo/widget.bundle.js"),
        import("/agents-web-components/demo/skills.bundle.js"),
      ]);
      // What was deleted or shared elsewhere in the demo is back here.
      await fetch("/agents-web-components/demo/widgets/", { headers: { "X-Demo-Restore": "1" } });
      if (signal.aborted) {
        return;
      }
      defineWidgets();
      defineSkills();
      const list = document.createElement("ag-ui-widgets");
      list.setAttribute("data-widgets-url", "/agents-web-components/demo/widgets/");
      list.catalog = withChart(widgetChart());
      list.getHeaders = getHeaders;
      // And here it learns them from the list.
      const brandList = () => brand(list, list.widgets.filter(({ managed }) => managed).map(({ id }) => id));
      list.addEventListener("ag-ui-widgets-loaded", brandList, { signal });
      $("mg-list").append(list);
      const skills = document.createElement("ag-ui-skills");
      skills.setAttribute("for", chat.id); // Its URL and its headers are the chat's.
      $("mg-skills").append(skills);
      const readSkills = async () => {
        await skills.refresh();
        const said = skills.skills.map(({ name, managed }) => (managed ? `${name} (${managed.by})` : name));
        $("mg-read").textContent = said.join(", ") || "none";
      };
      void readSkills();
      const logos = () => {
        brand(chat, KNOWN);
        brand(skills, KNOWN);
        brandList();
      };
      $("mg-logo").addEventListener("change", logos, { signal });
      $("mg-server").addEventListener("change", () => {
        chat.openSkillEditor();
        list.reload({ widgets: "all" });
        void readSkills();
      }, { signal });
      $("mg-dark").addEventListener("change", ({ target }) => {
        for (const element of [chat, skills]) {
          if (target.checked) {
            element.setAttribute("theme", "dark");
          } else {
            element.removeAttribute("theme");
          }
        }
        // A widget has no theme of its own: it takes the color-scheme of the page around it.
        $("mg-list").parentElement.style.colorScheme = target.checked ? "dark" : "";
      }, { signal });
    })();
  }
  if (on("skill-editor")) {
    chat.getHeaders = () => ({
      ...($("skills-csrf").checked ? { "X-CSRFToken": "demo-token" } : {}),
      "X-Demo-Skills": $("skills-moves").value,
    });
    $("skills-open").addEventListener("click", () => chat.openSkillEditor(), { signal });
    $("skills-moves").addEventListener("change", () => chat.openSkillEditor(), { signal });
    $("skills-colleagues").addEventListener("click", async () => {
      await chat.request("/agents-web-components/demo/skills/colleagues/", { method: "POST" });
      chat.openSkillEditor();
    }, { signal });
    $("skills-width").addEventListener("change", (event) => {
      chat.style.setProperty("--ag-ui-width", event.target.value);
    }, { signal });
    $("skills-dark").addEventListener("change", (event) => {
      if (event.target.checked) {
        chat.setAttribute("theme", "dark");
      } else {
        chat.removeAttribute("theme");
      }
    }, { signal });
  }
  if (on("named-agents")) {
    const said = (text) => {
      $("na-said").textContent = text;
    };
    $("na-open").addEventListener("click", () => chat.openNamedAgents(), { signal });
    $("na-open-one").addEventListener("click", () => chat.openNamedAgents("3"), { signal });
    $("na-viewer").addEventListener("change", ({ target }) => {
      chat.headers = { ...chat.headers, "x-demo-named-agents": target.value };
      chat.closeNamedAgents();
      chat.openNamedAgents();
    }, { signal });
    chat.addEventListener("ag-ui-named-agents-list", ({ detail }) => {
      for (const mark of chat.querySelectorAll("[slot^=named-agent-mark-]")) {
        mark.remove();
      }
      for (const { id, acme_team: team } of $("na-marks").checked ? detail.agents : []) {
        const mark = document.createElement("span");
        mark.slot = `named-agent-mark-${id}`;
        mark.textContent = team?.[0] ?? "?";
        mark.title = team ?? "No team";
        mark.style.cssText =
          "display:grid;place-items:center;width:26px;height:26px;border-radius:50%;background:#8883;font-size:12px;font-weight:600";
        chat.append(mark);
      }
    }, { signal });
    $("na-marks").addEventListener("change", () => {
      chat.closeNamedAgents();
      chat.openNamedAgents();
    }, { signal });
    chat.addEventListener("ag-ui-named-agents-change", ({ detail: { change, agent } }) => {
      said(`ag-ui-named-agents-change: ${change}, ${agent.handle}, acme_team ${agent.acme_team}`);
    }, { signal });
    chat.addEventListener("ag-ui-named-agent-ask", (event) => {
      if ($("na-ask").checked) {
        event.preventDefault();
      }
      said(`ag-ui-named-agent-ask: ${event.detail.agent.handle}${event.defaultPrevented ? ", canceled" : ""}`);
    }, { signal });
  }
  if (on("connectors")) {
    $("cn-open").addEventListener("click", () => chat.openConnectors(), { signal });
    // A blocked sign-in window: window.open answers null, as a browser that refuses it does.
    const opens = window.open;
    onTeardown(() => {
      window.open = opens;
    });
    $("cn-blocked").addEventListener("change", (event) => {
      window.open = event.target.checked ? () => null : opens;
    }, { signal });
    $("cn-down").addEventListener("change", (event) => {
      const { "x-demo-connector-down": _, ...headers } = chat.headers;
      chat.headers = event.target.checked ? { ...headers, "x-demo-connector-down": "1" } : headers;
    }, { signal });
  }
  if (on("requests")) {
    chat.headers = { "X-Demo-Static": "from chat.headers" };
    let staleNext = false;
    let reads = 0;
    chat.getHeaders = () => {
      reads += 1;
      const token = staleNext ? "stale" : "fresh";
      staleNext = false;
      return { "X-Demo-Rotating": `token-${Math.floor(Date.now() / 1000) % 1000}`, "X-Demo-Token": token };
    };
    $("req-retry").addEventListener("change", (event) => {
      chat.retryUnauthorized = event.target.checked;
    }, { signal });
    $("req-expire").addEventListener("click", async () => {
      staleNext = true;
      reads = 0;
      $("req-expire-out").textContent = "...";
      const response = await chat.request("/agents-web-components/demo/expiring/");
      $("req-expire-out").textContent = `${response.status} after ${reads} getHeaders read${reads === 1 ? "" : "s"}`;
    }, { signal });
    $("req-send").addEventListener("click", async () => {
      $("req-out").textContent = "...";
      const response = await chat.request("/agents-web-components/demo/whoami/", { headers: { "X-Demo-Call": "from init.headers" } });
      $("req-out").textContent = JSON.stringify((await response.json()).headers);
    }, { signal });
    const ENTRY = { description: "demo_scenario", value: "requests" };
    let unregister = null;
    const syncContext = () => {
      unregister?.();
      unregister = $("ctx-on").checked ? chat.registerContext(() => [ENTRY]) : null;
      $("ctx-out").textContent = unregister === null ? "none registered" : JSON.stringify(ENTRY);
    };
    $("ctx-on").addEventListener("change", syncContext, { signal });
    syncContext();
  }

  // ── After a Try or Reset ─────────────────────────────────────────────────────

  // Controls come back in page order and fire the events their handlers listen
  // for, so each one is applied the way a click or a keystroke would apply it.
  if (restart !== null) {
    for (const [id, value] of restart.controls) {
      const control = $(id);
      if (control === null) {
        continue;
      }
      if (typeof value === "boolean") {
        if (control.checked === value) {
          continue;
        }
        control.checked = value;
      } else {
        if (control.value === value) {
          continue;
        }
        control.value = value;
      }
      control.dispatchEvent(new Event("input", { bubbles: true }));
      control.dispatchEvent(new Event("change", { bubbles: true }));
    }
    if (restart.prompt !== null) {
      send(restart.prompt);
    }
  }

  // ── Resume and fork a run ────────────────────────────────────────────────────

  $("fork-open").addEventListener("click", () => void chat.switchThread("launch"), { signal });
  $("fork-placement").addEventListener("change", (event) => {
    chat.setAttribute("placement", event.target.value);
  }, { signal });
  chat.addEventListener("ag-ui-thread", (event) => {
    $("fork-state").textContent = `${event.detail.reason}: ${event.detail.threadId}`;
  }, { signal });

  // ── A conversation that would not load ───────────────────────────────────────

  const serverAnswers = (how) => {
    $("unl-answer").value = how;
    const { "x-demo-load": _, ...headers } = chat.headers;
    chat.headers = how === "" ? headers : { ...headers, "x-demo-load": how };
  };
  const failing = () => $("unl-answer").value || "503";
  $("unl-answer").addEventListener("change", (event) => serverAnswers(event.target.value), { signal });
  $("unl-placement").addEventListener("change", (event) => {
    chat.setAttribute("placement", event.target.value);
  }, { signal });
  $("unl-open").addEventListener("click", () => {
    serverAnswers(failing());
    chat.newChat();
    void chat.switchThread("launch");
  }, { signal });
  $("unl-older").addEventListener("click", async () => {
    const how = failing();
    serverAnswers("");
    chat.newChat();
    const thread = encodeURIComponent(chat.threadId);
    await chat.sendMessage("Plan the summer party");
    await fetch(`/agents-web-components/demo/checkpoints/threads/${thread}/elsewhere/`, { method: "POST" });
    serverAnswers(how);
    void chat.reload();
  }, { signal });
  const documentAnswers = (how) => {
    $("unl-document").value = how;
    const { "x-demo-document": _, ...headers } = chat.headers;
    chat.headers = how === "" ? headers : { ...headers, "x-demo-document": how };
  };
  $("unl-document").addEventListener("change", (event) => documentAnswers(event.target.value), { signal });
  // The document is read once per URL, and its attribute while connecting: another URL and a remount.
  $("unl-reload").addEventListener("click", async () => {
    const how = $("unl-document").value;
    serverAnswers("");
    documentAnswers("");
    chat.newChat();
    const thread = encodeURIComponent(chat.threadId);
    await chat.sendMessage("Plan the summer party");
    await fetch(`/agents-web-components/demo/checkpoints/threads/${thread}/elsewhere/`, { method: "POST" });
    documentAnswers(how);
    const { parentNode, nextSibling } = chat;
    chat.remove();
    chat.setAttribute("data-capabilities-url", `/agents-web-components/demo/checkpoints/capabilities/?read=${Date.now()}`);
    chat.toggleAttribute("data-threads-cache", false);
    if ($("unl-bodies").checked) {
      chat.setAttribute("data-threads-cache", "false");
      chat.conversationStore.local?.saveMessages(chat.threadId, []);
    }
    parentNode.insertBefore(chat, nextSibling);
  }, { signal });
  const asks = (header, how) => {
    const { [header]: _, ...headers } = chat.headers;
    chat.headers = how === "" ? headers : { ...headers, [header]: how };
  };
  $("unl-list").addEventListener("change", (event) => asks("x-demo-list", event.target.value), { signal });
  $("unl-change").addEventListener("change", (event) => asks("x-demo-change", event.target.value), { signal });
  $("unl-threads").addEventListener("click", () => {
    chat.setCollapsed(false);
    chat.openThreads();
  }, { signal });
  $("unl-runs").addEventListener("click", () => {
    chat.setCollapsed(false);
    chat.openCheckpoints();
  }, { signal });
  $("unl-person").addEventListener("click", () => {
    const next = chat.userKey === "bob" ? "ann" : "bob";
    asks("x-demo-person", next === "bob" ? next : "");
    chat.userKey = next;
  }, { signal });
  $("unl-recover").addEventListener("click", () => {
    serverAnswers("");
    documentAnswers("");
    for (const [id, header] of [["unl-list", "x-demo-list"], ["unl-change", "x-demo-change"]]) {
      $(id).value = "";
      asks(header, "");
    }
  }, { signal });

  // ── Runs that outlive their connection ───────────────────────────────────────

  $("det-a").addEventListener("click", () => void chat.switchThread("detached-a"), { signal });
  $("det-b").addEventListener("click", () => void chat.switchThread("detached-b"), { signal });
  $("det-placement").addEventListener("change", (event) => {
    chat.setAttribute("placement", event.target.value);
  }, { signal });
  const detachedState = () => {
    $("det-state").textContent =
      `thread ${chat.threadId ?? "-"}, ${chat.running ? "running" : "idle"}`;
  };
  chat.addEventListener("ag-ui-thread", detachedState, { signal });
  tracked(new MutationObserver(detachedState)).observe(chat, {
    attributes: true,
    attributeFilter: ["data-running"],
  });

  // ── Checking for a run ───────────────────────────────────────────────────────

  $("poll-timer").addEventListener("change", (event) => {
    chat.toggleAttribute("data-poll-runs", event.target.checked);
  }, { signal });
  $("poll-interval").addEventListener("change", (event) => {
    chat.setAttribute("data-poll-interval", event.target.value);
  }, { signal });
  $("poll-now").addEventListener("click", async () => {
    const asked = await chat.checkRuns();
    $("poll-said").textContent =
      `${asked} at ${new Date().toLocaleTimeString()}: ${asked ? "the server was asked" : "nothing was sent"}`;
  }, { signal });

  // ── An approval answered elsewhere ───────────────────────────────────────────

  if (scenario?.slug === "approval-elsewhere") {
    chat.addEventListener("ag-ui-run-started", ({ type, detail }) => logRun("ae-log", type, detail), { signal });
    for (const name of ["ag-ui-run-finished", "ag-ui-missed-calls"]) {
      chat.addEventListener(name, ({ detail }) => {
        const line = document.createElement("li");
        const calls = detail.tools.map((tool) => tool.name).join(", ") || "no calls";
        const outcome = detail.outcome === undefined ? "" : ` (${detail.outcome})`;
        const id = detail.runId === undefined ? "" : ` ${tail(detail.runId)}`;
        line.textContent = `${name}${outcome}${id}: ${calls}`;
        $("ae-log").append(line);
      }, { signal });
    }
    $("ae-approve").addEventListener("click", async () => {
      const url = `/agents-web-components/demo/detached/threads/${encodeURIComponent(chat.threadId)}/answer/`;
      const { ok } = await fetch(url, { method: "POST" });
      $("ae-said").textContent = ok ? "approved, away from this page" : "nothing waits here";
    }, { signal });
  }

  // ── Child sessions ───────────────────────────────────────────────────────────

  $("cs-parent").addEventListener("click", () => void chat.switchThread("children-parent"), { signal });
  $("cs-offsite").addEventListener("click", () => void chat.switchThread("children-offsite"), { signal });
  $("cs-reports").addEventListener("click", () => void chat.switchThread("children-reports"), { signal });
  $("cs-agents").addEventListener("click", () => void chat.switchThread("children-named"), { signal });
  const agentNames = {
    researcher: "Invoice research",
    "supplier-check": "Supplier desk",
    "ledger-check": "Ledger desk",
    "risk-review": "Risk <b>review</b>",
  };
  $("cs-names").addEventListener("change", () => {
    chat.formatAgentName = $("cs-names").checked ? (agentId) => agentNames[agentId] ?? agentId : null;
  }, { signal });
  $("cs-placement").addEventListener("change", (event) => {
    chat.setAttribute("placement", event.target.value);
  }, { signal });
  chat.addEventListener("ag-ui-open-thread", (event) => {
    $("cs-last").textContent = JSON.stringify(event.detail);
    if ($("cs-route").checked) {
      event.preventDefault();
    }
  }, { signal });

  // ── Open threads (tabs) ──────────────────────────────────────────────────────

  if (on("tabs")) {
    const drawTabs = () => {
      const strip = $("tabs-strip");
      strip.replaceChildren();
      for (const { threadId, title } of chat.tabs) {
        const pick = el("button", { type: "button" }, title === "" ? "New chat" : title);
        pick.setAttribute("aria-pressed", String(threadId === chat.threadId));
        pick.addEventListener("click", () => void chat.switchThread(threadId), { signal });
        const close = el("button", { type: "button", title: "chat.closeTab" }, "x");
        close.addEventListener("click", () => chat.closeTab(threadId), { signal });
        strip.append(pick, close);
      }
    };
    chat.addEventListener("ag-ui-tabs", (event) => {
      $("tabs-out").textContent = `${event.detail.reason}: ${event.detail.tabs.length} open`;
      drawTabs();
    }, { signal });
    chat.addEventListener("ag-ui-thread", drawTabs, { signal });
    $("tabs-new").addEventListener("click", () => chat.newChat(), { signal });
    $("tabs-history").addEventListener("click", async () => {
      const open = new Set(chat.tabs.map((tab) => tab.threadId));
      const next = (await chat.conversationStore.listThreads()).find((row) => !open.has(row.threadId));
      if (next !== undefined) {
        chat.openTab(next.threadId, next.title);
      }
    }, { signal });
    if (chat.threadId !== null) {
      chat.openTab(chat.threadId);
    }
    drawTabs();
  }
  return () => teardown.abort();
}

// ── Moving between scenarios ─────────────────────────────────────────────────

// Mounts run one after another, so a second click waits for the first swap.
// Where the browser has same-document view transitions, the old frame fades
// into the new one rather than cutting.
let unmount = () => {};
let wanted = location.pathname;
let queue = Promise.resolve();
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const transition = (update) => {
  if (typeof document.startViewTransition !== "function" || reducedMotion.matches) {
    return update();
  }
  const swap = document.startViewTransition(update);
  swap.ready.catch(() => {});
  return swap.updateCallbackDone;
};
function show(pathname, restart = null) {
  const moved = pathname !== wanted;
  wanted = pathname;
  const update = async () => {
    unmount();
    unmount = () => {};
    if (restart !== null) {
      // After the old element left: a run it cancelled on the way out may
      // still write what it had.
      await new Promise((resolve) => setTimeout(resolve));
      clearStorage(restart.slug, restart.prompt === null);
    }
    unmount = mount(pathname, restart);
    if (moved) {
      window.scrollTo(0, 0);
    }
  };
  queue = queue.then(() => transition(update)).catch((error) => console.error(error));
}

// A link to the start page or a scenario is followed in place; every other
// link (the full page route, the agents home, a modified click) navigates.
document.addEventListener("click", (event) => {
  const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
  if (
    link === null ||
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey ||
    link.target !== ""
  ) {
    return;
  }
  const url = new URL(link.href);
  if (url.origin !== location.origin || url.hash !== "" || (url.pathname !== DEMO_ROOT && scenarioFor(url.pathname) === null)) {
    return;
  }
  event.preventDefault();
  setNav(false);
  if (url.pathname !== location.pathname) {
    history.pushState(null, "", url.pathname);
  }
  if (url.pathname !== wanted) {
    show(url.pathname);
  }
});
window.addEventListener("popstate", () => {
  if (location.pathname !== wanted) {
    show(location.pathname);
  }
});
history.scrollRestoration = "manual";
unmount = mount(location.pathname, null);
