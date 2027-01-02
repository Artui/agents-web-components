/** The named agents contract in memory: `/named-agents/`, its rows, and every refusal the page can meet. */

const GRANTABLE = [
  { name: "list_invoices", destructive: false },
  { name: "search_tickets", destructive: false },
  { name: "send_reminder", destructive: true },
];
const MOST = { name: 120, description: 300, instructions: 20_000 };
const AMOUNT = /^\d{1,8}(\.\d{1,4})?$/;
const GONE = "Nobody answers for this agent any more.";

const EDITOR = { canMention: true, canWrite: true, canSetLimits: true };
const ROWS = [
  {
    id: "1",
    handle: "release-manager",
    name: "Release manager",
    description: "Checks each night's release and says which region is behind.",
    instructions:
      "Start with the regions that failed.\nName the service, the version and how long it has been waiting.",
    steward: "Ana Silva",
    ownTools: ["search_tickets", "read_deploys"],
    limits: { runUsd: "0.5000", dayUsd: "5.0000" },
    acme_team: "Platform",
    ...EDITOR,
  },
  {
    id: "2",
    handle: "weekly-report-7f3a9c21b04e",
    name: "Weekly report",
    description: "Sums up the week for the team, from closed tickets and merged changes.",
    instructions: "Be brief. Name the three largest changes first.",
    steward: "Ana Silva",
    ownTools: [],
    limits: { runUsd: null, dayUsd: null },
    acme_team: "Finance",
    ...EDITOR,
  },
  {
    id: "3",
    handle: "invoice-chaser-2b9e",
    name: "Invoice chaser",
    description: "Finds invoices past their date and drafts a reminder for each.",
    instructions: "Never remind anybody twice in one week.",
    state: "paused",
    pausedReason: "It spent its daily limit three days in a row.",
    steward: "Marc Roux",
    ownTools: ["list_invoices", "send_reminder"],
    limits: { runUsd: "0.25", dayUsd: "2" },
    acme_team: "Finance",
    ...EDITOR,
  },
  {
    // Off with nobody to answer for it: turning it on asks whether the person will.
    id: "4",
    handle: "onboarding-guide-91c4",
    name: "Onboarding guide",
    description: "Answers a new colleague's questions in their first weeks.",
    instructions: "Link to the handbook page for everything you say.",
    state: "off",
    steward: "",
    ownTools: [],
    limits: { runUsd: "1", dayUsd: null },
    acme_team: "People",
    ...EDITOR,
  },
  {
    // The same, and this caller may not answer for it: the second 409 is shown and not asked again.
    id: "5",
    handle: "payroll-check-0d3f",
    name: "Payroll check",
    description: "Compares this month's payroll with the last.",
    instructions: "",
    state: "off",
    steward: "",
    ownTools: [],
    limits: { runUsd: null, dayUsd: "3" },
    acme_team: "Finance",
    ...EDITOR,
  },
  {
    // Read only, and it can be asked.
    id: "6",
    handle: "support-triage",
    name: "Support triage",
    shownName: "Support triage (Acme)",
    description: "Sorts new tickets by product and urgency.",
    instructions:
      "Read the whole ticket before you label it.\n\nUrgent is an outage, or money lost. Everything else is normal.",
    steward: "Marc Roux",
    ownTools: ["search_tickets"],
    canMention: true,
    acme_team: "Support",
  },
  {
    // Every optional key left out, and no name: it goes by its handle.
    id: "7",
    handle: "nightly-index",
    name: "",
    description: "",
    instructions: "",
  },
  {
    // May write its texts and see its limits, and not set them.
    id: "8",
    handle: "meeting-notes-55aa",
    name: "Meeting notes",
    description: "Turns a recording into decisions and who does what.",
    instructions: "Decisions first, then open questions.",
    steward: "Ana Silva",
    ownTools: ["search_tickets"],
    limits: { runUsd: "0.50", dayUsd: null },
    canMention: true,
    canWrite: true,
    acme_team: "People",
  },
  {
    id: "9",
    handle: "translator-77",
    name: "Übersetzung für die Kundenkommunikation in Österreich",
    description: "Übersetzt Antworten an Kundinnen und Kunden und hält sich an das Glossar.",
    instructions: "Siezen.",
    steward: "Marc Roux",
    canMention: true,
  },
  {
    id: "10",
    handle: "brand-voice",
    name: "Brand voice",
    description: "Reads a text and marks what does not sound like us.",
    instructions: "Quote the sentence, then say what is wrong with it.",
    steward: "Marc Roux",
    canMention: true,
  },
  {
    id: "11",
    handle: "incident-scribe",
    name: "Incident scribe",
    description: "Keeps the timeline while an incident is open.",
    instructions: "Times in UTC.",
    steward: "Ana Silva",
    canMention: true,
  },
].map((row) => ({ state: "on", pausedReason: "", ...row }));

let made = ROWS.length;

/** A row as `viewer` gets it: a reader writes nothing, and sees no limits. */
function shown(row, viewer) {
  if (viewer !== "reader") {
    return row;
  }
  const { canWrite: _write, canSetLimits: _set, limits: _limits, ...rest } = row;
  return rest;
}

/** What is wrong with a draft, as `[status, body]`, or null. */
function draftRefusal(draft) {
  for (const [field, limit] of Object.entries(MOST)) {
    if (typeof draft[field] !== "string") {
      return [400, { error: `Send '${field}' as a string.`, field }];
    }
    if ([...draft[field]].length > limit) {
      const error = `An agent's ${field} has at most ${limit} characters.`;
      return [400, { error, field, code: `${field}_too_long`, params: { limit } }];
    }
  }
  return /ignore all/i.test(draft.instructions)
    ? [400, { error: "The content scanner refused these instructions.", field: "instructions" }]
    : null;
}

function limitsRefusal(limits, row) {
  for (const field of ["runUsd", "dayUsd"]) {
    const amount = limits?.[field];
    if (amount !== null && !(typeof amount === "string" && AMOUNT.test(amount))) {
      const error = "Write an amount in US dollars, such as 5 or 0.50.";
      return [400, { error, field, code: "bad_amount" }];
    }
  }
  const known = [...row.ownTools, ...GRANTABLE.map(({ name }) => name)];
  const other = limits.ownTools.find((name) => !known.includes(name));
  return other === undefined
    ? null
    : [400, { error: `There is no tool named ${other}.`, field: "ownTools" }];
}

function patch(row, body) {
  if (("enabled" in body) === ("limits" in body)) {
    return [400, { error: "Send exactly one of 'enabled' and 'limits'." }];
  }
  if ("limits" in body) {
    const refused = limitsRefusal(body.limits, row);
    if (refused !== null) {
      return refused;
    }
    const { ownTools, ...limits } = body.limits;
    Object.assign(row, { limits, ownTools });
    return [200, row];
  }
  if (body.enabled === false) {
    row.state = row.state === "on" ? "off" : row.state;
    return [200, row];
  }
  if (row.steward === "") {
    if (body.answerForIt !== true || row.id === "5") {
      return [409, { error: GONE, code: "needs_steward" }];
    }
    row.steward = "You";
  }
  Object.assign(row, { state: "on", pausedReason: "" });
  return [200, row];
}

/** Answer `/named-agents/`, as `x-demo-named-agents` asks: `reader`, `none`, `down`, or as an editor. */
export function namedAgentsRoute(req, res, path) {
  const viewer = req.headers["x-demo-named-agents"];
  const json = (status, body) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(body));
  };
  const id = decodeURIComponent(path.slice("/named-agents/".length).replace(/\/$/, ""));
  if (viewer === "down") {
    json(503, { error: "down" });
    return;
  }
  if (req.method === "GET") {
    const agents = viewer === "none" ? [] : ROWS.map((row) => shown(row, viewer));
    json(200, viewer === "reader" ? { agents } : { agents, canCreate: true, grantable: GRANTABLE });
    return;
  }
  const row = ROWS.find((each) => each.id === id);
  let text = "";
  req.on("data", (chunk) => {
    text += chunk;
  });
  req.on("end", () => {
    const body = JSON.parse(text);
    if (viewer === "reader" || (row !== undefined && row.canWrite !== true)) {
      json(403, { error: "You may not change this agent." });
    } else if (id !== "" && row === undefined) {
      json(404, { error: "There is no such agent." });
    } else if (req.method === "PATCH") {
      json(...patch(row, body));
    } else {
      const refused = draftRefusal(body);
      if (refused !== null) {
        json(...refused);
        return;
      }
      const texts = {
        name: body.name.trim(),
        description: body.description.trim(),
        instructions: body.instructions.trim(),
      };
      if (row !== undefined) {
        Object.assign(row, texts);
        json(200, row);
        return;
      }
      made += 1;
      const created = {
        id: String(made),
        handle: `agent-${made}-${Date.now().toString(16)}`,
        ...texts,
        state: "on",
        pausedReason: "",
        steward: "You",
        ownTools: [],
        limits: { runUsd: "0.50", dayUsd: null },
        ...EDITOR,
      };
      ROWS.push(created);
      json(201, created);
    }
  });
}
