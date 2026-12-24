/** What the demo's composer can mention: `GET /mentions/`, as the mentions contract states it. */

const TRIGGERS = [
  { name: "people", trigger: "@", label: "People" },
  { name: "threads", trigger: "#", label: "Conversations" },
  { name: "pinned", trigger: "\u{1F4CC}", label: "Pinned pages" },
];

const OFFERED = {
  people: [
    { id: "42", kind: "person", label: "Ana Silva", description: "Sales" },
    { id: "43", kind: "person", label: "Ana Silva", description: "Support" },
    { id: "44", kind: "person", label: "Anders Berg", description: "Finance" },
    { id: "45", kind: "person", label: "נועה לוי", description: "מכירות" },
    { id: "46", kind: "person", label: "Wilhelmina van der Berg-Oosterhuis of the Rotterdam office" },
    { id: "7", kind: "team", label: "Analytics", description: "Six people" },
  ],
  threads: [
    { id: "7", kind: "thread", label: "Launch plan", description: "Yesterday" },
    { id: "8", kind: "thread", label: "Quarterly numbers", description: "Last week" },
  ],
  pinned: [
    { id: "12", kind: "page", label: "Travel policy", description: "Handbook" },
    { id: "13", kind: "page", label: "Release calendar", description: "Handbook" },
  ],
};

const MANY = Array.from({ length: 50 }, (_, at) => ({
  id: `many-${at + 1}`,
  kind: "person",
  label: `Person ${at + 1}`,
}));

/** `many`, `slow` and `fail` are answered as their names say, whatever is offered. */
export function mentionsRoute(res, query) {
  const json = (status, body) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(body));
  };
  const name = query.get("trigger");
  const open = query.get("thread");
  // The open conversation is left out: the id is the browser's word, so it only takes away.
  const offered = OFFERED[name]?.filter(({ kind, id }) => kind !== "thread" || id !== open);
  const asked = (query.get("q") ?? "").toLowerCase();
  if (name === null) {
    json(200, TRIGGERS);
  } else if (offered === undefined) {
    json(404, { error: "no such trigger" });
  } else if (asked === "fail") {
    json(503, { error: "the directory is down" });
  } else if (asked === "many") {
    json(200, MANY);
  } else if (asked === "slow") {
    setTimeout(() => json(200, offered), 2000);
  } else {
    json(200, offered.filter(({ label }) => label.toLowerCase().includes(asked)));
  }
}
