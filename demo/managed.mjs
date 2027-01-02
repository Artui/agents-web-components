// The rows a vendor's team manages, for the managed scenario: three skills the person may only read and who
// manages one of the saved widgets. The page says by header what this server does:
//
// X-Demo-Managed: "on" or "long" (a company whose name is very long) adds them to the skills, and "older" is a
// server that answers 400 to a parameter it does not know. Without the header the skill editor has none.
const NAMES = {
  on: "Northwind",
  long: "Northwind Traders International Customer Success and Renewals Operations, Europe, Middle East and Africa",
};
const askedFor = (req) => req.headers["x-demo-managed"];

/** What a row says of who manages it: `reason` and `link` are shown where a skill opens read only. */
export function managedBy(req) {
  return {
    by: NAMES[askedFor(req)] ?? NAMES.on,
    reason: "Customer Success keeps it up to date with each release. Write to them to have it changed.",
    link: { url: "https://example.com/templates", label: "About Northwind's templates" },
    custom: { templateId: "renewals-3" },
  };
}

const SKILLS = [
  {
    id: "renewal-brief",
    name: "renewal-brief",
    description: "Prepare a renewal call: what the customer uses, what is at risk and what to offer.",
    body: [
      "# Renewal brief",
      "",
      "1. Read the account and its last three invoices.",
      "2. List the open risks, the oldest first.",
      "3. Suggest one offer, and say why.",
      "",
      "Keep it to one page. Never promise a discount.",
    ].join("\n"),
    modelInvocable: true,
    managed: true,
  },
  {
    id: "contract-terms",
    name: "contract-terms",
    description: "Answer what a contract says. Its text may be read and not copied.",
    body: "Quote the clause, then explain it in one sentence.",
    modelInvocable: false,
    managed: true,
    copyable: false,
  },
  {
    id: "standup-summary",
    name: "standup-summary",
    description: "A colleague's skill, which nobody is said to manage.",
    body: "Three bullets: done, next, blocked.",
    modelInvocable: true,
  },
];

/** The skills this person may only read, as `?include=readonly` adds them; none where the page asked for none. */
export function readOnlySkills(req) {
  return askedFor(req) in NAMES
    ? SKILLS.map(({ managed, ...skill }) => ({
        ...skill,
        userInvocable: true,
        enabled: true,
        scope: "shared",
        scopes: [],
        editable: false,
        ...(managed ? { managed: managedBy(req) } : {}),
      }))
    : [];
}

/** Whether this is a server that refuses a parameter it does not know, as the page asked. */
export const refusesInclude = (req) => askedFor(req) === "older";
