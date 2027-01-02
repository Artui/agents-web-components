// Every scenario the demo has, in navigation order. The nav, the start page
// and each scenario's header are drawn from this list; a scenario's controls
// are its <section data-scenario> in index.html.
//
// A new feature gets a row here (or a prompt on an existing row) and, if it has
// controls, a section. `since` is the release that brought it to this package;
// 0.1.0 marks what came over from the predecessor line.
//
// `prompts` are [label, text] pairs the scenario's Try buttons send. The text
// is what the mock agent (mock-server.mjs) matches on, so it is the
// documentation of that agent too: the start page lists every one. Try starts
// over with a freshly mounted chat, unless the row sets `inPlace`, whose walkthrough
// carries one conversation into the next: then Try sends into the chat as it is.

// The path the demo is served under: "/" from `make demo`, deeper where it is hosted.
export const DEMO_ROOT = new URL("../", import.meta.url).pathname;

export const GROUPS = [
  "Layout",
  "Look",
  "Conversation",
  "Tools and approvals",
  "Server-drawn content",
  "Host seams",
];

export const SCENARIOS = [
  // Layout
  {
    slug: "placements",
    group: "Layout",
    title: "Placements and size",
    since: "0.1.0",
    summary:
      "Where the panel lives: floating, sidebar, page, embedded and the three undocumented placements, with resize, maximize and the host's own move. Narrow the panel to watch the header move its optional controls into the More menu (0.11.0). On a narrow screen the phone shape can be a bottom sheet (0.33.0).",
    prompts: [
      ["Send a turn", "echo hello"],
      ["An open question", "ask me something"],
    ],
  },
  {
    slug: "collapse",
    group: "Layout",
    title: "Collapse, launcher and bar",
    since: "0.1.0",
    summary:
      "What a collapsed panel becomes: the round launcher, a bottom bar, or nothing behind the host's own button, plus the unread badge. Since 0.37.0 the host can move focus into the composer on every open (data-autofocus) or once (focusComposer()). While a question or an approval is open, the collapsed chat says that it waits for you (0.85.0).",
    prompts: [["An open question", "ask me something"]],
  },
  {
    slug: "greeting",
    group: "Layout",
    title: "Greeting and the full page",
    since: "0.1.0",
    summary:
      "The empty conversation greets the user by name with the composer centred. The full page route is the same chat as a host's own /chat page, in the page placement. Since 0.37.0 the host's own buttons swap the starters, put a draft in the composer, stop a run and wait for it to settle, rename the thread and scroll to the latest message, through the methods the built-in controls call, and cap a message's length with maxlength.",
    prompts: [["Send something", "echo hello"]],
    link: ["Open the full page", "/agents-web-components/demo/page/"],
  },
  {
    slug: "welcome",
    group: "Layout",
    title: "Welcoming a new person",
    since: "0.91.0",
    summary:
      "What data-welcome shows: hello, one sentence on what the agent does, what a new person should know, and the starters. As a card it leaves with the first message. As a ready-made message it stays above the conversation, and each run is told what it says. The conversation list says who is new, or the host does. How this works, in the More menu and on the welcome, tells it again beside what else the chat has. Nothing here asks a model.",
    prompts: [["Send the first message", "echo hello"]],
    attrs: {
      "data-welcome": "card",
      "data-welcome-text": "I find orders, explain what happened to them and draft replies to customers.",
      "data-newcomer": "true",
      "data-starters": '["Which orders are late?", "Summarise today", "Draft a reply"]',
    },
  },
  // Look
  {
    slug: "themes",
    group: "Look",
    title: "Themes and tokens",
    since: "0.1.0",
    summary:
      "The five themes in light, dark and auto, density, the brand-accent recipe and the tokens a host sets on the element. Any control can be left out of the header, by name or by its part (0.87.0).",
    prompts: [
      ["A turn with tools", "delegate this"],
      ["Three approvals", "import three rows"],
    ],
    attrs: {
      // The full-panel views, to see their bar beside the header's buttons.
      "data-skill-editor-url": "/agents-web-components/demo/skills/editor/",
      "data-skill-editor-button": "",
      "data-routines-url": "/agents-web-components/demo/routines/routines/",
      "data-connectors-url": "/agents-web-components/demo/connectors/",
    },
  },
  {
    slug: "text",
    group: "Look",
    title: "Answers and reasoning",
    since: "0.1.0",
    summary:
      "How an answer arrives: incoming-text animation, the answer well, markdown, and a model's reasoning folding away when the answer starts.",
    prompts: [
      ["Reason, then answer", "reason about a release checklist"],
      ["Reason silently", "think silently"],
      ["A plain echo", "echo hello there"],
    ],
  },
  {
    slug: "strings",
    group: "Look",
    title: "Strings and localisation",
    since: "0.1.0",
    summary:
      "Every label comes from one string table. Swap it for German, and read the table back through chat.uiStrings (0.5.0).",
    prompts: [
      ["Fail a tool", "break something"],
      ["Three approvals", "import three rows"],
    ],
  },
  {
    slug: "host-content",
    group: "Look",
    title: "Subtitle, avatars, loader, answer footers and buttons",
    since: "0.36.0",
    summary:
      "A host's own content: a subtitle under the title, an avatar beside each message, a note under every answer, a footer drawn per answer by renderMessageFooter, the host's own buttons in each answer's action row from messageActions (0.37.0), and a host's loader in the pending slot (0.38.0), and a click on an answer's link as ag-ui-link, which the page cancels for its own links and logs (0.39.0).",
    prompts: [
      ["A plain echo", "echo hello there"],
      ["An answer that cites", "cite the release notes"],
      ["A slow first token", "slow start, please"],
      ["An answer with links", "links, please"],
    ],
  },
  // Conversation
  {
    slug: "composer",
    group: "Conversation",
    title: "Composer and skills",
    since: "0.1.0",
    summary:
      "Prompt chips and the slash palette, a server-resolved skill, a template skill, attachments, voice input, the above-composer slot and quoting a selection. A starter, an attached file and a message queued behind a run are one height and look apart (0.77.0). A file that is not sent stays in the tray, and a line under it says why (0.85.0).",
    prompts: [
      ["Server-resolved skill", "/triage"],
      ["A run that goes on until you stop it", "go quiet"],
      ["An answer after 4 seconds", "slow start, please"],
    ],
    skills: true,
  },
  {
    slug: "mentions",
    group: "Conversation",
    title: "Mentions",
    since: "0.49.0",
    summary:
      "Type @ or # in the composer to name a person or a conversation the server finds (0.52.0), or the pushpin emoji to name a pinned page (0.60.0), or have the page send a message that names things, chat.sendMessage(text, { mentions }). Each is marked in the bubble, live and after a reload, and posted in the message's metadata.",
    prompts: [],
    attrs: {
      "data-mentions-url": "/agents-web-components/demo/mentions/",
      "data-skills-url": "/agents-web-components/demo/skills/",
      "data-slash-commands": "true",
    },
  },
  {
    slug: "skill-editor",
    group: "Conversation",
    title: "The skill editor",
    since: "0.7.0",
    summary:
      "A caller's own stored skills: the Skills button and the palette's Manage skills row open a full-panel editor, writes carry the live CSRF header, and a skill the agent saves reaches the palette without a reload (0.7.0). A skill's form shares it and takes it back, and a new one is personal or the company's (0.73.0).",
    prompts: [["Draft one with the agent", "/create-skill"]],
    attrs: {
      "data-skills-url": "/agents-web-components/demo/skills/",
      "data-skill-editor-url": "/agents-web-components/demo/skills/editor/",
      "data-skill-editor-button": "",
      "data-slash-commands": "true",
    },
  },
  {
    slug: "managed",
    group: "Conversation",
    title: "Skills and widgets others manage",
    since: "0.93.0",
    summary:
      "Three skills the person may use and not change, in the editor's list: two that say who manages them, and a colleague's. Each opens read only, with the reason and a link where the server gives them, and Copy as my own opens a new skill with its text, unless the server says not to. One widget below says who manages it under its title. The page can put a company's logo in place of the words, name the copy itself and hide the read-only rows. A server older than these skills answers the plain list.",
    prompts: [],
    attrs: {
      "data-skills-url": "/agents-web-components/demo/skills/",
      "data-skill-editor-url": "/agents-web-components/demo/skills/editor/",
      "data-skill-editor-button": "",
      "data-slash-commands": "true",
    },
  },
  {
    slug: "routines",
    group: "Conversation",
    title: "Routines",
    since: "0.12.0",
    summary:
      "A caller's scheduled prompts: the Routines button lists each with its schedule in words, the first line it asks, its next run in your time (Pacific digest says so, kept in Auckland) and its last result (with the time that run started), with Pause or Resume, Run now, whose result lands a few seconds later with no reload, and Delete, which asks first and is refused while a run is running. A last run says how it ended: Invoice export failed, in the danger colour, and Refund queue waits for an answer, so Run now and Delete are refused there. A routine whose prompt has the word fail, cancel, time out or wait ends that way (0.83.0). Release watch is a named agent's: its last result is plain text, before and after Run now, because its threads are not the caller's (0.56.0). The form offers only drop_table, the gated tool, plus look where a routine already holds it. A refused save says why under its field: leave the name or every day out, or type a timezone that does not exist; Word two refusals yourself gives a name over 120 characters and a week with no day this page's own words (0.83.0). Granting drop_table asks first, a run lands in the thread list badged with its routine, and Make this a routine, in the list's foot and in the header's More menu once a prompt is sent, starts one from the conversation. Two <ag-ui-routines> below the fields (0.86.0): the form of an agent with no tool to pre-approve has no box for tools, and says so only when the list of them cannot be read.",
    prompts: [["Send a turn", "echo check the overnight build"]],
    attrs: {
      "data-routines-url": "/agents-web-components/demo/routines/routines/",
      "data-threads-url": "/agents-web-components/demo/routines/threads/",
    },
  },
  {
    slug: "capabilities-document",
    group: "Conversation",
    title: "A capabilities document",
    since: "0.29.0",
    summary:
      "data-capabilities-url names what the server serves. This chat has routes for uploads, voice and routines, but its document names only tools and attachments: the paperclip shows, the mic and the Routines button do not, and no request goes to the routes left out. A missing document would hide all three. An <ag-ui-routines> bound to the chat follows the same document: empty until it names routines.",
    prompts: [["Send a turn", "echo hello"]],
    attrs: {
      "data-capabilities-url": "/agents-web-components/demo/capabilities/",
      "data-tools-url": "/agents-web-components/demo/tools/",
      "data-routines-url": "/agents-web-components/demo/routines/routines/",
    },
  },
  {
    slug: "editors",
    group: "Conversation",
    title: "Editor elements",
    since: "0.13.0",
    summary:
      "<ag-ui-routines>, <ag-ui-skills> and <ag-ui-connectors> (0.21.0) away from the chat: a settings page with all three bound to a chat whose editors are external, so its Routines and Skills buttons and More's Connectors row land on the page, and the same elements alone with only their URL. Capabilities unread there shows them on a chat that could not read what its server offers, with Try again, and a page that hears it and tries again itself with retryCapabilities() (0.86.0). There too: refresh() after a change made elsewhere, with a form open and with a server that fails, and the events a page hears for each write. Their lists can be slow or unreadable, in the elements and in the chat's own panels: each has its title and Back at once, then a loading line, or Try again (0.88.0). Their writes can take 4 seconds, or be refused after them: the button pressed is busy, the row's others wait, and a form is held until the answer (0.88.0).",
    prompts: [],
    link: ["Open the editors page", "/agents-web-components/demo/editors/"],
  },
  {
    slug: "answer",
    group: "Conversation",
    title: "One-click answers",
    since: "0.19.0",
    summary:
      "<ag-ui-answer> beside a subject: a click asks an answers mount for the stored answer, writes one on a miss and draws it as it streams, follows one another tab is writing, and Regenerate asks again. Hovering sends nothing, and a new version discards the answer shown. Stop keeps the text so far, and data-message-actions adds copy and rating (0.38.0). A failed answer has Try again (0.89.0). Where a run outlives its request, data-cancel-on-stop makes Stop cancel it too, and the page asks the server what became of it (0.90.0).",
    prompts: [],
    link: ["Open the answers page", "/agents-web-components/demo/answer/"],
  },
  {
    slug: "threads",
    group: "Conversation",
    title: "Threads and durability",
    since: "0.1.0",
    summary:
      "The thread API, the history drawer with its own icons and one height of button, its Delete question included (0.77.0), restoring a conversation after a reload, and a slow store.",
    prompts: [["Start a thread", "echo first message"]],
  },
  {
    slug: "resume-and-fork",
    group: "Conversation",
    title: "Resume and fork a run",
    since: "0.42.0",
    summary:
      "The checkpoint panel over a server's stored runs: Fork opens a new conversation from any run and leaves the one it came from whole, and Resume adds to the conversation on screen, from its newest run alone.",
    prompts: [["Add a turn", "And who writes the follow-up?"]],
    attrs: {
      endpoint: "/agents-web-components/demo/checkpoints/agent/",
      "data-runs-url": "/agents-web-components/demo/checkpoints/agent/runs/",
      "data-threads-url": "/agents-web-components/demo/checkpoints/threads/",
    },
  },
  {
    slug: "message-actions",
    group: "Conversation",
    title: "Message actions and ratings",
    since: "0.1.0",
    summary:
      "Copy, retry and the rating pair under an answer, what a rating names: the message, its thread and the run that streamed it, the sources a cited answer lists under it (0.16.0), and the model a fallback answer came from (0.17.0). The row comes once the run is over, not under each sentence on the way (0.84.0).",
    prompts: [
      ["Echo hello", "echo hello"],
      ["Talks between its steps", "do it step by step"],
      ["Cited answer", "cite your sources"],
      ["Fallback model answers", "answer from the fallback model"],
    ],
    attrs: { "data-message-actions": "copy,retry,feedback" },
  },
  {
    slug: "failures",
    group: "Conversation",
    title: "Failures, stops and usage",
    since: "0.2.0",
    summary:
      "A failed run's bubble by RUN_ERROR code (0.2.0), a refused POST (0.2.1), a run the server cancels ending as a stop (0.2.1), a run whose stream goes quiet ending as stalled under data-stall-seconds, the opt-in token-usage line (0.2.0), and the run-finished error with a host's own words from formatRunError. A 500 that says nothing of what failed, a send that gets no answer, and an answer whose connection drops, are worded by the chat (0.86.0). The log under the controls pairs each ag-ui-run-started (0.86.0) with its finish; a refused POST has a finish and no start.",
    prompts: [
      ["Time out", "time out"],
      ["Interrupted", "interrupted"],
      ["Crash", "crash"],
      ["Id too long", "too long"],
      ["Refused POST", "refuse"],
      ["Signed out", "signed out"],
      ["Server error", "server error"],
      ["No answer", "no answer"],
      ["Dropped answer", "hang up midway"],
      ["Server cancels", "cancel"],
      ["Goes quiet", "go quiet"],
      ["Usage line", "echo hello"],
    ],
    attrs: { "data-stall-seconds": "5" },
  },
  // Tools and approvals
  {
    slug: "drive",
    group: "Tools and approvals",
    title: "Driving the page",
    since: "0.1.0",
    summary:
      "Frontend tools fill a host form with the animated DOM primitives, and a destructive save stops for an inline confirmation. This page allows a send three rounds of tools (data-max-tool-rounds), so a form filled one field at a time stops before its last field, says so and offers to continue, and offers it again when the continued run fails, or the page is loaded again (0.84.0). This server keeps the conversation and that it stopped there, so a new tab offers to continue too (0.90.0).",
    prompts: [
      ["Fill and save", "Create an article titled \"Hello, AG-UI\", slug hello-ag-ui, status published and featured, then save."],
      ["Meet the step limit", "fill the form one field at a time"],
      ["Fail after the limit", "fill the form one field at a time, and fail once"],
    ],
    attrs: {
      endpoint: "/agents-web-components/demo/limit/agent/",
      "data-threads-url": "/agents-web-components/demo/limit/threads/",
      "data-max-tool-rounds": "3",
    },
    skills: true,
  },
  {
    slug: "tool-cards",
    group: "Tools and approvals",
    title: "Tool cards and step groups",
    since: "0.1.0",
    summary:
      "The five tool display modes, the step group a run's calls fold into, a failed tool, a call with nothing to open, records drawn as a readable list with View raw, a server tool's list result drawn as rows titled by the catalog's result roles (0.34.0), and the status parts a host styles. Press Stop while the eight-second page tool runs: it cannot be interrupted, so the button says Stopping and the card that it is finishing its last step (0.84.0). A call that hangs says Still working under its card after 30 seconds (0.84.0). A call written slowly has its card from the start (0.88.0): preparing for six seconds, then named from its arguments; press Stop before that and it is not finished.",
    prompts: [
      ["A group of approvals", "import three rows"],
      ["An open question", "ask me something"],
      ["A failing tool", "break something"],
      ["Nothing to open", "ping"],
      ["Readable arguments", "look up an invoice"],
      ["Sub-agents", "delegate this"],
      ["Labels from arguments", "search orders"],
      ["A list result as titled rows", "list invoices"],
      ["Stop a slow step", "sync the library"],
      ["A step that hangs", "hang on a step"],
      ["A call written slowly", "write a call slowly"],
    ],
    attrs: { "data-tools-url": "/agents-web-components/demo/tools/" },
  },
  {
    slug: "guide-notices",
    group: "Tools and approvals",
    title: "Guide and skill loads",
    since: "0.28.0",
    summary:
      "A run that offered guides says so first (ag_ui.guides_offered, django-ag-ui 0.100.0), and a load of one of them reads Reading the guide; a load of a stored skill in the same thread still reads Using skill. A guide offered on an earlier run of the thread still counts; a server that never offers guides draws every load as a skill.",
    prompts: [
      ["A guide and a skill", "read a guide and use a skill"],
      ["The guide again, a later run", "load the refund guide again"],
      ["An older server", "use a skill from an older server"],
    ],
  },
  {
    slug: "approvals",
    group: "Tools and approvals",
    title: "Approvals and questions",
    since: "0.1.0",
    summary:
      "Three server-side approvals in one run, each answered on its own and editable before approving in fields or as JSON, the built-in ask_user question card, a confirmation this page can ask in its own dialog (0.64.0), and calls a reviewer model or a routine approved with no one asked (0.7.0). Every button on a card that asks is 36px (0.77.0).",
    prompts: [
      ["Three approvals, edited in fields", "import three rows"],
      ["An approval asked on several lines", "create a weekly routine"],
      ["A confirmation on several lines, its arguments listed", "publish the digest"],
      ["Values that are blank or cannot be seen", "send the odd note"],
      ["A question", "ask me something"],
      ["Approved without asking", "approved without asking"],
      ["One pre-approved call", "one pre-approved call"],
    ],
    // The catalog's argument projection is what turns the approval's JSON field into a form.
    attrs: { "data-tools-url": "/agents-web-components/demo/tools/" },
  },
  {
    slug: "nested-arguments",
    group: "Tools and approvals",
    title: "Nested arguments",
    since: "0.52.0",
    summary:
      "A call whose arguments hold objects and lists reads as labelled groups before it is approved, with the catalog's nested titles, dates and choice labels; a tool's result opens its own the same way where the page sets data-tool-result-nested.",
    prompts: [
      ["Approve a nested call", "register the acme group"],
      ["Approve a call six levels deep", "reprice the stores"],
      ["Confirm a call six levels deep", "apply the new prices"],
      ["Approve one past twenty levels", "file the deep folder"],
      ["A nested result", "fetch the acme group"],
      ["Keys that read alike", "merge the two users"],
    ],
    attrs: { "data-tools-url": "/agents-web-components/demo/tools/", "data-tool-result-nested": "expand" },
  },
  {
    slug: "hidden-arguments",
    group: "Tools and approvals",
    title: "Arguments a card leaves out",
    since: "0.93.0",
    summary:
      "An argument the server marks x-hidden is left out of the list on a card that asks. The card says how many it leaves out, with View raw beside the line to see them.",
    prompts: [
      ["One hidden argument", "pay the invoice"],
      ["Several, some in a list", "send the parcels"],
      ["A confirmation", "archive the customer"],
      ["A call past five hundred levels", "file the endless folder"],
    ],
    attrs: { "data-tools-url": "/agents-web-components/demo/tools/" },
  },
  {
    slug: "named-agents",
    group: "Tools and approvals",
    title: "Named agents",
    since: "0.94.0",
    summary:
      "The agents people know by name: the Agents row in the header's More menu opens the list, one agent's page and New. Ask it puts a mention of the agent in the message box. <ag-ui-named-agents> alone is on the editors page.",
    prompts: [],
    link: ["Open the editors page", "/agents-web-components/demo/editors/"],
    attrs: {
      "data-named-agents-url": "/agents-web-components/demo/named-agents/",
      "data-routines-url": "/agents-web-components/demo/routines/routines/",
      "data-mentions-url": "/agents-web-components/demo/mentions/",
    },
  },
  {
    slug: "connectors",
    group: "Tools and approvals",
    title: "Connectors",
    since: "0.21.0",
    summary:
      "The caller's own MCP servers: the Connectors row in the header's More menu (or a header button) opens the panel to add one from a preset or a URL, sign in through a popup, and turn each tool on with Ask or Always allow. GitHub's tools changed since they were approved; a provider page that sends COOP still completes the sign-in as soon as you allow it. <ag-ui-connectors> alone is on the editors page. A connector's tool call names the connector on its card. Since 0.23.0 a connector's MCP App view that the server stamped is drawn through the sandbox proxy on the other loopback name, under a line naming its connector and the domain it was refused, asking the agent is refused and opening a link asks first; since 0.24.0 its Approve button runs GitHub's view-only tool after a card naming the connector, its host and the arguments, every time (GitHub's Review lists it under Used by this connector's view, beside a new one that starts off; Linear (team) lists the one its editor allowed, by name); Notion's view asks you to connect it; an unstamped view, as an older server sends it, is still left out with one line while another server's is framed. Sentry's search names a view nobody approved, so its row reads View changed with Review, and Save approves the view; Notion's stored sign-in cannot be used, so its row reads Sign in again. A connector's call that asks names the connector on its approval card with an Always allow box: ticked, listing pull requests is saved and the next ask runs straight through; merging is refused by the editor's policy, whose rule replaces the box. Since 0.22.0 the list also holds two connectors an editor added, read only: Linear (team), which you connect and sign out of as yourself, and Team wiki, connected for the team with one shared credential; a shared connector's call says so on its card, with no Always allow box. Since 0.26.0 a run that left a connector out because you have not connected it says so in the transcript: Linear (team)'s row offers Connect, which opens the panel on Linear (team), and the row goes once you sign in; Team drive, which the list shows not connected for the team, asks you to find an editor, with no button. Since 0.28.0 asking it again draws the rows again beside the second answer, and signing in to Linear (team) removes both. Since 0.69.0 an editor signs out on a connector's screen: GitHub at once, and Sentry, one credential for everyone, after a question. Since 0.83.0 a connector its host says may not be used gives the reason in its row and on its screen: Asana, which is yours, Team CRM, which is read only, and Figma once you turn it on. Since 0.83.0 an always allow that ended is renewed only by choosing it again: GitHub's get_check_runs no longer only reads, so its row under Review starts on Ask and its call asks, and ticking Always allow on that card renews it (django-ag-ui 0.139.0).",
    prompts: [
      ["A connector's tool call", "use a connector's tool"],
      ["A connector's app view", "show a connector's app view"],
      ["A stamped connector view", "show a stamped connector view"],
      ["A view needing sign-in", "show a stamped connector view needing sign-in"],
      ["Always allow a connector's call", "approve a connector's call"],
      ["A refused Always allow", "merge with a connector's call"],
      ["An Always allow that ended", "check with a connector's call"],
      ["A tool that always asks", "ask about a connector's call that always asks"],
      ["A shared connector's call", "ask about a shared connector's call"],
      ["An unconnected connector", "work with an unconnected connector"],
    ],
    link: ["Open the editors page", "/agents-web-components/demo/editors/"],
    attrs: {
      "data-connectors-url": "/agents-web-components/demo/connectors/",
      "data-connector-presets": JSON.stringify([
        { name: "Linear", url: "https://mcp.linear.app/mcp" },
        { name: "Wiki (token)", url: "https://wiki.example/mcp", token: true },
      ]),
    },
  },
  {
    slug: "subagents",
    group: "Tools and approvals",
    title: "Delegated sub-agents",
    since: "0.1.0",
    summary:
      "A delegate_task card grows a live row for the child agent's work; open it for the child's own calls. The second delegation fails.",
    prompts: [["Delegate", "delegate this"]],
  },
  {
    slug: "task-control",
    group: "Tools and approvals",
    title: "Delegated tasks",
    since: "0.16.0",
    summary:
      "Three background tasks: one steered and asked a question, one retried then cancelled, one still running when the run ends.",
    prompts: [["Manage tasks", "manage a task"]],
  },
  {
    slug: "task-controls",
    group: "Tools and approvals",
    title: "Task controls",
    since: "0.17.0",
    summary:
      "Steer, answer and cancel a background task from its row: each control POSTs to the task route, and the row changes only when the server's step for the act arrives. The filled button is the next one to press: Answer, then Send once the reply is open (0.77.0).",
    prompts: [["Start a task", "start a task"]],
    attrs: {
      endpoint: "/agents-web-components/demo/tasks/agent/",
      "data-threads-url": "/agents-web-components/demo/tasks/threads/",
    },
  },
  {
    slug: "subagent-stop",
    group: "Tools and approvals",
    title: "Stop a sub-agent",
    since: "0.50.0",
    summary:
      "Stop beside the folded row while a sub-agent runs: two at once, one in the background, one the server cannot stop, and a stop it refuses.",
    prompts: [
      ["Two at once", "delegate to two"],
      ["In the background", "run one in the background"],
      ["No Stop offered", "delegate on an older server"],
      ["A refused stop", "refuse a stop"],
    ],
    attrs: {
      endpoint: "/agents-web-components/demo/stop/agent/",
      "data-threads-url": "/agents-web-components/demo/stop/threads/",
    },
  },
  // Server-drawn content
  {
    slug: "charts",
    group: "Server-drawn content",
    title: "Charts",
    since: "0.1.0",
    summary:
      "A chart drawn from a tool call and from an activity, every kind side by side, then follow-up suggestions.",
    prompts: [["Draw charts", "Draw a chart of weekly signups"]],
  },
  {
    slug: "activities",
    group: "Server-drawn content",
    title: "Activity renderers",
    since: "0.3.0",
    summary:
      "A surface redrawn in place that keeps your typing (0.3.0), a run started from its button with chat.run (0.3.0), the activity types an agent framework sends for its own bookkeeping (0.3.0), a renderer that draws nothing by design (0.3.0), the pictures and files a model makes (0.49.0), one handed on among the messages a run took in (0.53.0), and the text of an answer handed on the same way (0.54.0).",
    prompts: [
      ["Release form", "release form"],
      ["Built-in activity types", "built-in activity types"],
      ["Nothing to draw", "nothing to draw"],
      ["The model's picture", "Show the model's picture"],
      ["The model's files", "Show the model's files"],
      ["A picture handed on", "Hand on a picture mid-run"],
      ["An answer handed on", "Hand on an answer mid-run"],
    ],
  },
  {
    slug: "a2ui",
    group: "Server-drawn content",
    title: "A2UI surfaces",
    since: "0.4.0",
    summary:
      "A form drawn from A2UI 1.0 components by the ./a2ui entry, its action sent back as forwarded props, a component of this page's own beside the basic ones (0.41.0), and a broken surface reported to the host. Under a drawn surface, Save as a widget keeps it outside the chat (0.43.0): pick who sees it and whether it stays live. What you save is then on the Saved widgets page. A title with the word lost in it loses the answer (0.44.0): Save again at once and it is still being saved, after 8 seconds and it is saved, once. Slow to check and to save (0.84.0) holds both answers for 4 seconds: a spinner turns beside the words and inside Save, which takes no second press. The host component's surface has nothing to keep live. Block remote images (0.45.0) keeps a surface from loading an image of another server's. A chart drawn with the package's Chart component (0.48.0) can be saved as a widget too, which the charts of the Charts scenario cannot. A link in a surface, and a button that calls openUrl, fire ag-ui-link first (0.82.0), which the page can cancel for its own pages. A form that takes seconds to write says Preparing a form from the start of its call (0.88.0), and a server that goes silent adds Still working after 30 seconds (0.84.0). While the chat runs or waits for you a surface takes no press, and your bubble of one says what you did, never the JSON (0.85.0). Pin what is saved (0.86.0) is registerA2ui's pinOnSave: the widget is pinned as it is saved, into the pinned list below the controls, and The server cannot pin shows the line for a pin that failed.",
    prompts: [
      ["A2UI form", "a2ui"],
      ["Form in a long answer", "a2ui busy"],
      ["Form beside a question", "a2ui ask"],
      ["Button's label", "a2ui label"],
      ["Gauge in a long answer", "a2ui gauge busy"],
      ["Nothing to draw it with", "a2ui undrawn"],
      ["Slow form", "a2ui slow"],
      ["Silent server", "a2ui silent"],
      ["Host component", "a2ui gauge"],
      ["Chart component", "a2ui chart"],
      ["Basic catalog", "a2ui basic"],
      ["Formatted values", "a2ui formats"],
      ["Broken surface", "a2ui broken"],
      ["Remote image", "a2ui images"],
      ["Links and openUrl", "a2ui links"],
    ],
    attrs: { "data-widgets-url": "/agents-web-components/demo/widgets/" },
  },
  {
    slug: "widget",
    group: "Server-drawn content",
    title: "Saved widgets",
    since: "0.43.0",
    summary:
      "<ag-ui-widget> draws one saved surface by its id, with no chat on the page: a live one that refreshes by itself and on its button, asks before an action that writes and says which data it could not read, and a shared snapshot with who saved it and when. Above them, <ag-ui-widgets> lists the ones the viewer pinned, and follows each pin. Each card in the list can be deleted, after a question that says when others see it too (0.46.0), and shared or taken back where the server allows it, after one that says who will see it (0.50.0). A shared card is marked, one the viewer may not delete has no Delete, and one that cannot be shared says why (0.57.0). The page puts its own mark, initials and a link, on one of the shared cards (0.62.0). An empty list shows the page's own words and button (0.65.0). A widget that was saved again is loaded again at once, a snapshot too (0.90.0). Chat about this hands a widget to the chat on that page (0.44.0), which shows it as a chip and tells the agent which widget, never its data. One of them has an image of another server's, with a box that blocks it (0.45.0), and one is made of charts, read again on its button (0.48.0). Each prints on its own, as a page or a PDF (0.48.0), and Print all prints the whole list as one report (0.51.0). Pin is beside its title and its other buttons under it, or where the page says (0.51.0). A card with a chart or this page's own table exports its rows as CSV, TSV or a format of the page's (0.51.0). A list that got no answer reads itself again, and says when the sign-in expired (0.51.0). Whatever is loading or working has a turning ring, a print says it is being prepared, and a failed refresh says when the data shown was read (0.89.0).",
    prompts: [],
    link: ["Open the widgets page", "/agents-web-components/demo/app/widget.html"],
  },
  {
    slug: "widget-changes",
    group: "Server-drawn content",
    title: "Deleting and sharing widgets",
    since: "0.64.0",
    summary:
      "A page hears what a viewer does in a list of widgets: ag-ui-widget-deleted once a widget is deleted and ag-ui-widget-shared once it is shared or taken back, each once and only when the server kept it. Here the page keeps a menu of its own in step with the list. A second list and a widget that stands by itself follow with nothing from the page.",
    prompts: [],
  },
  {
    slug: "mcp-apps",
    group: "Server-drawn content",
    title: "MCP Apps",
    since: "0.5.0",
    summary:
      "The ./mcp-apps entry frames a view in a sandbox and answers its bridge: the view initialises, shows its tool input and result, calls a tool and sends a message, each once you allow it in a card under the view.",
    prompts: [
      ["A view with a server", "mcp app"],
      ["A view that calls on load", "mcp app that calls on load"],
      ["A view without one", "mcp app without a server"],
      ["A view that loads slowly", "mcp app that loads slowly"],
      ["A view that never says it runs", "mcp app that runs in silence"],
    ],
  },
  // Host seams
  {
    slug: "place",
    group: "Host seams",
    title: "The place chip and page map",
    since: "0.1.0",
    summary:
      "getPlace names where the user is; the chip in the composer draws it and the next run sends it, with the page map, unless the user withholds it. Since 0.25.0 the entry names the route the user is on as route_id: Create Article takes it from the route map's matching route, Billing settings sets its own routeId, and Where am I? quotes it.",
    prompts: [["Where am I?", "Where am I?"]],
  },
  {
    slug: "page-map",
    group: "Host seams",
    title: "The page-map walker",
    since: "0.15.0",
    summary:
      "pageMapFrom() reads the page's headings, landmarks, tabs, fields, buttons, links, table headers and open dialogs, with no field value, and stamps each with a handle the default resolvePageTarget resolves. Since 0.28.0 it lists the alerts the page shows: Move the retro drags it onto a taken slot, the page refuses the drop with an alert, and read_page hands the refusal back to the agent.",
    prompts: [
      ["What is on this page?", "what is on this page"],
      ["Move the retro", "move the retro to Tue 10:00"],
      ["Point at Save", "point at save"],
      ["Point at the shadow button", "point at deep save"],
    ],
    attrs: { "data-page-actions": "scroll,drag" },
  },
  {
    slug: "requests",
    group: "Host seams",
    title: "Requests and run context",
    since: "0.3.0",
    summary:
      "chat.request sends the element's headers on a host's own fetch (0.5.0); chat.registerContext adds entries to every run (0.3.0); data-retry-unauthorized sends a read refused with 401 once more with fresh headers (0.18.0).",
    prompts: [["Show the context", "show context"]],
  },
  {
    slug: "unloaded-thread",
    group: "Conversation",
    title: "A conversation that would not load",
    since: "0.86.0",
    summary:
      "When data-threads-url cannot give a conversation, because the server fails, the sign-in has expired or a page comes in place of JSON, the chat says so with a Try again button and sends nothing into it: a run posts the whole conversation, so the server would store it without the turns that did not load. Open one with no copy in the tab, or one with an older copy, then let the server recover. The same holds while data-capabilities-url is unread, since the document says whether the server keeps the conversation: a message waits in its row until the document has answered, for ten seconds at most. The answer says how many of your turns were sent. The history and Continue a run say that they load or could not be read, keep their rows when a refresh fails, and put back a row whose rename or delete was refused (0.89.0).",
    prompts: [["Send a turn in a new conversation", "Plan the summer party"]],
    attrs: {
      endpoint: "/agents-web-components/demo/checkpoints/agent/",
      "data-threads-url": "/agents-web-components/demo/checkpoints/threads/",
      "data-runs-url": "/agents-web-components/demo/checkpoints/agent/runs/",
      "user-key": "ann",
    },
  },
  {
    slug: "detached-runs",
    group: "Conversation",
    title: "Runs that outlive their connection",
    since: "0.8.0",
    summary:
      "With data-detach-runs and data-threads-url, a thread switch lets go of a run instead of stopping it, opening the thread again joins it, Stop posts the thread's cancel, and a Send the server refuses while the run holds the thread waits for it. Ask for a slow or a failed rejoin, then switch away and back mid-answer: the replay comes four seconds late, or not at all the first time, and the conversation stays on screen (0.71.0). Press Stop and send another message at once: it waits under the Stopped note for the few seconds the server needs to end the run, and is then answered (0.84.0).",
    prompts: [
      ["Ask for a slow answer", "Tell me something slowly"],
      ["Ask for a slow rejoin", "Tell me something, and rejoin slowly"],
      ["Ask for a failed rejoin", "Tell me something; the first rejoin fails"],
    ],
    attrs: {
      endpoint: "/agents-web-components/demo/detached/agent/",
      "data-threads-url": "/agents-web-components/demo/detached/threads/",
      "data-detach-runs": "",
    },
  },
  {
    slug: "detached-queued-start",
    group: "Conversation",
    title: "A start a queued mount takes off its request",
    since: "0.9.0",
    summary:
      "A mount with a firing_queue= answers a detached start with 200 {thread_id, run_id} and runs it on a worker; the element follows the run through its log and streams it as it would have streamed the start, with the turn kept in the history.",
    prompts: [["Ask for a slow answer", "Tell me something slowly"]],
    attrs: {
      endpoint: "/agents-web-components/demo/detached/queued/agent/",
      "data-threads-url": "/agents-web-components/demo/detached/threads/",
      "data-detach-runs": "",
    },
  },
  {
    slug: "server-started-runs",
    group: "Conversation",
    title: "A run the server starts, joined by the thread watch",
    since: "0.16.0",
    summary:
      "With data-detach-runs and data-thread-status, a chat already showing a thread joins a run the server starts on it, such as a parent a child's report woke, once the list says the thread is running. Ask to be reported back to, then wait: about four seconds after the answer the server starts a second run, which streams in here.",
    prompts: [
      ["Ask to be reported back to", "Answer, then report back"],
      ["Ask for a report too short to see start", "Answer, then report in brief"],
    ],
    attrs: {
      endpoint: "/agents-web-components/demo/detached/agent/",
      "data-threads-url": "/agents-web-components/demo/detached/threads/",
      "data-detach-runs": "",
      "data-thread-status": "poll",
    },
  },
  {
    slug: "server-started-runs-poll",
    group: "Conversation",
    title: "A run the server starts, found by data-poll-runs or checkRuns()",
    since: "0.16.0",
    summary:
      "The same server run, with no thread watch: data-poll-runs asks the open thread's run log every five seconds, or as often as data-poll-interval says, and joins a run it did not start. chat.checkRuns() asks at once, with the timer or without it.",
    prompts: [
      ["Ask to be reported back to", "Answer, then report back"],
      ["Ask for a report too short to see start", "Answer, then report in brief"],
    ],
    attrs: {
      endpoint: "/agents-web-components/demo/detached/agent/",
      "data-threads-url": "/agents-web-components/demo/detached/threads/",
      "data-detach-runs": "",
      "data-poll-runs": "",
    },
  },
  {
    slug: "approval-elsewhere",
    group: "Conversation",
    title: "An approval answered elsewhere, and the calls no run's end lists",
    since: "0.66.0",
    summary:
      "The server writes a note, then asks before it deletes an invoice. Answer it from the panel, as another tab or the inbox would: the approval leaves the chat by itself and the run that goes on is drawn. ag-ui-run-finished lists the calls of the run that ended; ag-ui-missed-calls lists the ones it does not. The log also writes ag-ui-run-started (0.86.0) with the run id its finish carries.",
    prompts: [["Ask for the deletion", "Please delete invoice 7"]],
    attrs: {
      endpoint: "/agents-web-components/demo/detached/agent/",
      "data-threads-url": "/agents-web-components/demo/detached/threads/",
      "data-detach-runs": "",
      "data-thread-status": "poll",
    },
  },
  {
    slug: "child-sessions",
    group: "Conversation",
    title: "Child sessions",
    since: "0.10.0",
    summary:
      "A start_session card links to the child session it started, read from the receipt in its result, so the link survives a reload, and a delegate_to card links the same way to work that is still queued, whose thread opens empty, named by the agent's name, or its handle where it has none, with the handle beside a name two agents share; chat.formatAgentName puts a host's own names in place of agent ids; a child parked on a person reads needs-you in the parent and is answered only in its own thread; a child thread opens with a breadcrumb back to its parent; the drawer nests children under their parents. A child's report is drawn as an answer is, and a long one is cut behind Show more.",
    prompts: [
      ["Start a child session", "Compare the supplier prices"],
      ["Have the children report", "Report back on the quarter"],
    ],
    attrs: {
      endpoint: "/agents-web-components/demo/children/agent/",
      "data-threads-url": "/agents-web-components/demo/children/threads/",
      "data-thread-status": "poll",
      "data-threads-search": "always",
      "data-tool-display": "full",
    },
  },
  {
    slug: "tabs",
    group: "Conversation",
    title: "Open threads (tabs)",
    since: "0.10.0",
    summary:
      "chat.tabs, openTab and closeTab keep the open conversations apart from history; the element draws nothing, so the strip here is the host's own, drawn from ag-ui-tabs.",
    prompts: [
      ["Send a turn", "echo hello"],
      ["Send another", "echo a second thread"],
    ],
    inPlace: true,
  },
];

/** The scenario a path names, or null for the start page. */
export function scenarioFor(pathname) {
  if (!pathname.startsWith(DEMO_ROOT)) {
    return null;
  }
  const match = /^scenarios\/([a-z0-9-]+)\/$/.exec(pathname.slice(DEMO_ROOT.length));
  return match === null ? null : (SCENARIOS.find((s) => s.slug === match[1]) ?? null);
}
