# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.94.0] — 2027-01-02

### Added

- **Named agents: the agents people make, name and ask.** A panel in the chat, and the new element
  `<ag-ui-named-agents>` for a page of your own. A person sees the agents they may see, asks one, reads how it works, who
  answers for it and what it does on a schedule. Where the server lets them, they also create one, change its texts, turn
  it on and off, and set what it may spend and use on its own:
  [Named agents](https://artui.github.io/agents-web-components/named-agents/).

  Opt in with `data-named-agents-url` on the chat, which adds an **Agents** row to the header's More menu, or with the
  element, from `./named-agents` or `./named-agents/bundle`. It requires django-ag-ui 0.152.0, or any server that serves
  [the contract](https://artui.github.io/agents-web-components/contract/named-agents/).

  **A page that sets nothing can change too.** Under `<ag-ui-agents>`, a directory entry that sends `named_agents_url`
  now turns the panel on, and a server that serves named agents may send it already. Its chat then shows the Agents row, and
  a More button where its header had none. To leave it out, set `data-hidden-controls="named-agents"` on the chat. A page
  without that key and without the attribute shows nothing new and sends no new request. What a host may want to do:

  - **Open a chat of its own on Ask it**: cancel the new event `ag-ui-named-agent-ask`, and the panel does nothing
    more. Otherwise Ask it puts a mention of the agent in the message box.
  - **Show a mark or picture of its own** beside each agent: a child in the slot `named-agent-mark-<id>`, filled from the
    new event `ag-ui-named-agents-list`, which has each agent with the server's own keys.
  - **Hear what was changed**, from the new event `ag-ui-named-agents-change`.
  - **Show scheduled work** on an agent's page: set `data-routines-url` too.
  - **Open it on its own page**: under `data-editors="external"` the row fires `ag-ui-open-editor` with the new value
    `namedAgents` as `editor`. A listener that handles each value by name needs this one.
  - **Translate it**: the new strings are `namedAgents` and every key that starts with `namedAgent`, in the chat's
    `strings` and in the element's. A string `namedAgentRefused:<code>` words a refusal.

  New too are the methods `openNamedAgents(id?)` and `closeNamedAgents()`, the slots `icon-named-agents` and
  `icon-new-named-agent`, the part `named-agents-button`, and the parts that start with `named-agent-`.
- **`chat.mention()` puts a mention in the message box.** Call it with `{ id, kind, label }`, for a button of your own
  such as "Ask about Ana". The mention goes after what is already typed, and nothing is sent. The message then carries the
  same reference as one chosen from the menu:
  [A mention from your page](https://artui.github.io/agents-web-components/mentions/#a-mention-from-your-page).

  Nothing to opt in to, and it needs no `data-mentions-url`. Your server has to read mentions for it to mean more than its
  text. The type of what it takes is exported as `MentionMatch`.

### Changed

- **The link to a task and the card of its report show an agent's name.** Where a `delegate_to`
  receipt carries `shown_name`, or a report's `metadata.task` carries `shownName`
  (django-spec-agents 0.82.0 with django-ag-ui 0.151.0), they read the name instead of the handle,
  and a report is named even when no link to it is on screen. A report also reads its `agentHandle`.
  Where two agents in the conversation would read the same, each name takes its handle beside it,
  as `Weekly report (weekly-report-7f3a)`. `formatAgentName` is still given configuration ids only,
  and `data-agent-id` and what a click opens are unchanged. A payload without these keys draws as
  before. Nothing is owed by a host.
- **The named agents contract's answers are recorded.** Each response example on the contract page is
  what django-ag-ui 0.152.0 answered, held by a test, where it was written by hand. The pages no longer
  say that nothing reads the surface, and say that a routine's `actor` is read. No schema or contract
  version changes, and nothing is owed by a host or a server.

### Fixed

- **Back points to the right in a right-to-left page.** The chevron that steps back in the routines, skills, connectors
  and How this works panels, and in the editor elements, pointed the left-to-right way in either direction. An icon of
  your own in the slot `icon-back` is drawn as you gave it. No host has to opt in.

## [0.93.0] — 2027-01-02

### Added

- **How this works: what the welcome says, there again at any time.** A chat with `data-welcome` has an item of that name
  in the header's More menu, and a link to it on the start card and on the message a new person sees. Its panel shows the
  lines a new person is told, then a line with an Open button for each of skills, routines, widgets and connectors that
  the chat has: [How this works](https://artui.github.io/agents-web-components/welcome/#how-this-works).

  No opt-in beyond `data-welcome`, so a page that has it shows the item and the link after the upgrade, and a More button
  where its header had none. A chat without `data-welcome` is as it was. What a host may want to do:

  - **Name the page of saved widgets** in the new attribute `data-widgets-page`. Without it the widgets line, there with
    `data-widgets-url`, has no Open button, because the chat has no list of widgets to open.
  - **Open help of its own**: cancel the new event `ag-ui-how-it-works`, and the chat opens nothing. Or add a line to the
    panel in `slot="how-it-works"`.
  - **Leave it out**: `data-hidden-controls="how-it-works"` for the item, and `::part(welcome-how)` for the link.
  - **Translate it**: the new strings are `howItWorks`, `howItWorksLoading`, `howItWorksUnavailable`, `howItWorksSkills`,
    `howItWorksRoutines`, `howItWorksWidgets`, `howItWorksConnectors`, `howItWorksOpen` and `widgets`.

  New too are the method `openHowItWorks()`, the slot `icon-how-it-works`, and the parts `how-it-works-button`,
  `welcome-how`, `how-rows`, `how-row`, `how-words`, `how-name`, `how-text` and `how-open`.
- **Who manages a skill or a widget.** Where your server says that somebody made one for others to use, such as a
  vendor's team for its customers, a line reads "Managed by Northwind": under a skill's description in the skill
  editor, and under a widget's title in `<ag-ui-widget>` and `<ag-ui-widgets>`. Nothing to opt in to, and nothing changes
  on a server that sends no `managed` ([the contract](https://artui.github.io/agents-web-components/contract/skill-editor/#who-manages-a-row)).
  It is a label and locks nothing. The whole of it, your server's own keys included, is in the new property `managed` of
  `<ag-ui-widget>`, in the list's `widgets` and `ag-ui-widgets-loaded`, and in the new property `skills` of `<ag-ui-skills>`.
- **Skills a person may use and not change are in the skill editor's list, where the server serves them.** Each opens
  read only, with who manages it, the reason and a link where the server gives them, and its text. **Copy as my own**
  opens a new skill with that text, and saves nothing by itself:
  [A skill you may use and not change](https://artui.github.io/agents-web-components/skills/#a-skill-you-may-use-and-not-change).

  Nothing to opt in to, for `<ag-ui-skills>` and the chat's own panel alike. Three things to know before you adopt it:

  - **The list may be longer than it was.** To keep it to the skills a person may change, hide the others:
    `::part(skill-row-read-only) { display: none }`. The count beside the title still has them.
  - The list is asked for with `?include=readonly`. A server that answers that with 400, 404 or 405 is asked again without
    it, so an older one needs no change, and a strict one logs one more request for each read.
  - **A page with `data-editors="external"`** gets no new `ag-ui-open-editor`, and its `detail` is what it was: a copy
    opens in the panel that showed the skill. To take it elsewhere, cancel the new event `ag-ui-skill-copy` and read its
    `detail.draft`. A listener that does not cancel it may change the draft, such as its name, before the form opens.
- **Your own logo in place of "Managed by Northwind".** Opt in with a child of the element: in the slot
  `managed-mark-<id>` of `<ag-ui-skills>`, `<ag-ui-chat>` or `<ag-ui-widgets>`, or `managed-mark` of an `<ag-ui-widget>`.
  New parts: `managed-mark`, `managed-reason`, `managed-link`, `skill-row-read-only`, `skill-view`, `skill-view-notice`,
  `skill-view-text` and `skill-copy`. New strings, if you translate them: `managedBy`, `viewSkillTitle`, `skillReadOnly`,
  `skillCopyHint` and `copySkill` of the chat and `<ag-ui-skills>`, and `managedBy` of the widgets.

### Changed

- **Named agents contract: a `sponsor` is now a `steward`.** The row's key `sponsor` is `steward`, the code
  `needs_sponsor` of the `409` is `needs_steward`, and the schema's `needsSponsor` definition is `needsSteward`.
  The old names are gone, with no alias: [Named agents](https://artui.github.io/agents-web-components/contract/named-agents/).
  A server built from the contract of 0.91.0 or 0.92.0 renames both the key and the code. `contractVersion` stays 1, since
  no released server serves named agents yet. An element's host owes nothing.
- **A card that asks says how many arguments it leaves out.** This is a visible change for every server that
  marks an argument `x-hidden`, at any level. The list still leaves such an argument out, and now a line says
  "1 argument is not shown" or "3 arguments are not shown", with View raw beside it. Until now nothing on the
  card told a person that there was more to what they approved. The line is on the approval card, also while it
  is edited in fields, on the tool card of a call a person is asked about, on the confirmation, and on the
  question `<ag-ui-widget>` and `<ag-ui-widgets>` ask before an action, whose list your `argumentDisplays`
  mark. It also describes the button that runs the call, for a screen reader. A card that leaves nothing out is
  unchanged. `WidgetStrings` takes `argumentNotShown` and `argumentsNotShown`: a host that translates a
  widget's `strings` adds the two, or the line reads in English.
  How they are counted:
  [Arguments a card leaves out](https://artui.github.io/agents-web-components/tool-calls/#arguments-a-card-leaves-out).

  Nothing to opt in to, and no setting: a page that could turn the line off could hide what is approved. What a
  host can change:

  - whether an argument is left out at all: one your server does not mark is in the list;
  - the words, with the strings `argumentNotShown` and `argumentsNotShown`, which a translated chat should add;
  - the look, with the parts `arguments-not-shown`, `arguments-not-shown-row` and `approval-raw-toggle`.

### Fixed

- **`<ag-ui-answer>` no longer shows a cancelled run's cut text as the answer.** django-ag-ui 0.151.0 and later end the
  stream of a run that was cancelled, or that passed its run timeout, with a `cancelled` outcome. The element now fails
  the answer on it: one it followed, such as a run cancelled in another tab, and one its own `POST` wrote. A failed
  regenerate shows the answer the server kept. Against 0.150.0 and older nothing changes:
  [A run that was cancelled or timed out](https://artui.github.io/agents-web-components/answer/#a-run-that-was-cancelled-or-timed-out).

  No host opt-in. It takes effect with django-ag-ui 0.151.0 or later.
- **A chat moved between two `<ag-ui-agents>` talks to the agent of the provider that has it.** It kept the URLs of the
  agent it was last mounted on, so a provider could name one agent while its chat talked to another. A chat moved into a
  provider, or back into it, is now mounted on that provider's agent, and `ag-ui-agent-change` fires there. So is a chat
  that a second provider borrowed through its `chat` property and let go of, which ends a run in flight. A chat already
  on that agent is not mounted again. A provider that has left the page does not take it back. Its open-thread requests are answered by the provider that has it, and taking its
  own `conversationStore` away gives that agent's store, where it could give the plain one, filed under no agent:
  [Several agents under one provider](https://artui.github.io/agents-web-components/agents/#several-agents-under-one-provider).

  No host opt-in. A page that set `agent` or `chat` again after such a move to correct it can stop.
- **Picking the theme from the More menu keeps the keyboard's place.** With a long label on the item the focus was lost;
  it now goes back to More, as it did with a short one. No opt-in.
- **The closed More menu is out of a screen reader's reach under any style of the page.** A rule such as
  `ag-ui-chat::part(header-button) { visibility: visible }` put its items back. No opt-in.

- **An approval card for a very deep call keeps its question and its buttons together.** What is past the twenty
  levels it opens is written as JSON, which ran on for thousands of pixels above Approve. It now scrolls in a box
  of its own, with a shade while there is more.

  No host has to opt in.

## [0.92.0] — 2027-01-01

### Added

- **`data-welcome="message"`: the welcome as a message that stays.** It says what the start card says, as the first
  message of every conversation, marked Ready-made and without Copy, Retry or rating. It is there after a reload and in a
  second tab, above the replies. It is drawn and never stored: your server receives no message, and nothing is listed
  before the person writes. A conversation that a routine or another conversation started has none:
  [The message](https://artui.github.io/agents-web-components/welcome/#the-message).

  Host opt-in: set `data-welcome="message"`. Until now that value drew nothing and logged a warning. The card and a chat
  without the attribute draw and send what they did. With it:

  - Each run carries the message's words as an entry of its `context`, so the model knows what the person may be
    answering. Your server has to pass the context on: django-ag-ui does, unless `CLIENT_CONTEXT` is off. The person's
    name is left out. The property `getWelcomeContext` changes the entry, or leaves it out by returning `null`.
  - The centred greeting of a page is off, since the message says hello.
  - The card's attributes, its slot `welcome`, `ag-ui-welcome` and `welcomeShown` serve both forms, with `form` saying
    which. New are the parts `welcome-message` and `welcome-mark`, and the string `welcomeMark` if you translate the chat.

### Changed

- **Words and a mark that a new person can read.** No opt-in, and the string keys keep their names, so a page's own
  words still apply.
  - `connectorNoneBody`, on an empty connectors list, no longer says "MCP server": "Let the agent use another tool
    your team has, such as your issue tracker or wiki. You choose what it may do there." The address field still does.
  - `noWidgets`, on an empty widgets list, says how a widget gets there: "No widgets yet. Where an answer in the chat
    has a "Save as a widget" button, use it to make one." A page that renames that button with `saveOpen` should give
    the list its own `noWidgets`.
  - `noPinnedWidgets`, on an empty list of pinned widgets, says it too: "No pinned widgets yet. Use Pin on a widget to
    keep it here." A page that renames that button with `pin`, or hides it, should give the list its own.
  - The mark of **Continue a run** is a stop bar and play, where it was an arrow turning back that read as Undo.
- **A card that asks for a decision shows every level of the arguments.** The approval card, the tool card of a call
  waiting on an approval, the confirmation, and the consent cards of a widget and of an embedded view opened three
  levels of fields and three lists inside one another; a fourth read "Fields (3)", and its content was only under View
  raw. They now open every level. A value inside more than twenty objects and lists is written out as JSON in its
  place, so no level is left out. Other tool cards and results still open three levels, where nothing is decided:
  [Nested objects and lists](https://artui.github.io/agents-web-components/tool-calls/#nested-objects-and-lists).

  Nothing to opt in to, and no setting: a page that could set the depth could hide what is approved. New part
  `tool-card-field-value-json` for the value written as JSON. Titles, formats, choices and `x-hidden` are read from a
  tool's schema at every level too, where they stopped at three. A schema that refers back to itself gives
  `ArgumentDisplays` that do too, so code that walks one needs an end of its own.
- **A card that asks says when its arguments go on below the edge of their box**, with a shade on the lower edge that
  leaves at the end. Nothing to opt in to. A `background` you set on `confirm-args` or `tool-card-args` replaces it.
- A list inside a list is set in under its heading, on every card that opens one.

### Fixed

No host has to opt in.

- **An empty address attribute reads as not set.** `data-threads-url=""` asked the page's own site for conversations,
  and several other `data-…-url` attributes, empty or holding only whitespace, drew their control or sent requests to
  the page's own address. Every one of them now behaves as if it were absent. A blank address in an entry of the
  `<ag-ui-agents>` directory reads as `null` does: for `connectors_url`, `widgets_url` and `mentions_url` the page's own
  address gives way to it, where an entry without the key keeps it. An empty `data-launcher-icon-url` now falls back to
  `data-icon-url`.
- **An inbox opened before it is on the page** listens for nothing on the document until it is attached, and then
  focuses its first row.
- **Sign in again no longer spins for good** when the server never answers the test of the tools: after a minute the
  waiting screen says the sign-in could not be checked, with Open again and Cancel. Where the sign-in window reported
  success and is still open, a connector's server that cannot be reached is now said at once, not when the window closes.
- **A connector's tools that are never answered for** stop being waited for after a minute, in the list and on the
  connector's screen: it reads as not reachable, with Test again.
- **A widget's `reload()` called in the same moment as a change of its `widget-id`** tries again once by itself when
  the server says to wait, as a `reload()` alone does.
- **Taking `conversationStore` away from a chat under `<ag-ui-agents>`** keeps the agent's conversation. The chat took
  the store of a chat on its own, which showed none of it until the next switch of agent. This holds where a store of
  the host's own was in place too, and a chat that has left its provider gets the store of a chat on its own.
- **A host's `::part()` rule no longer brings back what an element has hidden.** A rule that set `display` on a part
  showed that node even while it was hidden: a thread row's buttons under the delete question, for one. The chat, the
  thread list, the inbox, the answer and the editor elements now keep their hidden parts hidden. The history drawer, the
  checkpoints panel, the header menu and the sheet's backdrop are hidden as before, by visibility, so they still animate.
  A page that used a part rule to show one of these nodes against the element can no longer do so.
- **A start card no longer leaves a listener behind for each new conversation.** With `data-welcome`, every empty
  conversation added one that stayed until the chat left the page.
- **`registerA2ui` can be called without a DOM**, in server rendering or a test under Node. It threw
  `ReferenceError: MutationObserver is not defined`. Drawing a surface still takes a page.
- **An embedded view is asked about its next call after one that cannot be shown.** A `tools/call` whose arguments hold
  themselves drew no card and stayed in line, so every later request failed, and one behind another card was never
  answered.
- A call with a hundred thousand arguments or more in one object, or thousands of levels deep, made its card throw before
  it was drawn, so the person was never asked. Both are drawn now. Past a hundred levels, View raw and Edit as JSON write
  the call on one line. Past five hundred the approval card offers no edit, and refuses one typed that deep: it said
  "approved" and sent nothing.
- A result whose row title is an object thousands of levels deep made its card throw as the call settled. The title is
  written out like any other deep value.
- Safari stood still for about twenty seconds on a list of fifty thousand arguments or values. Lists of a thousand or
  more are laid out row by row, which takes it about four.

## [0.91.0] — 2027-01-01

### Added

- **`data-welcome="card"`: a person who is new sees what the agent does.** The empty chat shows a card with hello, one
  sentence on what the agent does, up to three lines on what to know about this chat, and your starters under it. A
  person who has other conversations sees hello and the sentence only. The words are ready-made: no model is asked, and
  nothing is stored. The card leaves with the first message:
  [Welcoming a new person](https://artui.github.io/agents-web-components/welcome/).

  Host opt-in: set `data-welcome="card"`. Without it a chat draws and requests what it did. With it, and all optional:

  - Attributes, all live: `data-welcome-text` is the sentence, which is otherwise the `identity.description` of your
    capabilities document. `data-welcome-facts` is a JSON list in place of the chat's own lines. `data-newcomer`, `true`
    or `false`, says who is new. Without it the chat asks the conversation list, and waits half a second at most. Set it
    on a page without `data-threads-url`, where every new tab looks like a new person.
  - Slot `welcome` for words of your own. A filled `slot="empty"` replaces the card, as it replaces the starters.
  - Parts `welcome`, `welcome-newcomer`, `welcome-hello`, `welcome-text`, `welcome-facts` and `welcome-fact`.
  - Event `ag-ui-welcome` (`WELCOME_EVENT`, `WelcomeDetail`) with `form` and `newcomer`, and the property `welcomeShown`
    for a page that listens later.
  - Strings `welcomePlace`, `welcomeApproval` and `welcomeStop`, if you translate the chat.

  An `embedded` chat that nothing limits grows by the card. Put it in a box with a height, or set `--ag-ui-height`, to
  keep the message box in view.

- **A contract for named agents, for who writes a server.** [The named agents contract](https://artui.github.io/agents-web-components/contract/named-agents/)
  describes a route that lists the agents people create, and lets them create and edit one, turn it on and off and set
  its limits. Its schema is `named-agents.schema.json`, and `agui-conformance --data-named-agents-url` checks a server:
  the list, and under `--writes` each write, what it leaves as it was, and the requests it has to refuse. An
  [agents directory](https://artui.github.io/agents-web-components/contract/agents/#the-named-agents-url) entry may carry
  `named_agents_url`. A server without the surface conforms as before, and `contractVersion` stays 1.

  Nothing to opt into on a page. No element reads the route yet, and `data-named-agents-url` does nothing on a chat.

- **For servers: a skill and a widget can say who manages them, and the skill editor can list skills that the caller may
  only read.** This is the contract alone. No element asks for these skills, shows any of it or hands it to your page
  yet.

  - `managed` on a skill, in the editor and in the catalog, and on a widget's row and fetch: `by`, and if you like a
    `reason`, a `link` of `url` and `label`, and `custom` for your app's own keys. It is a label and locks nothing:
    [Who manages a row](https://artui.github.io/agents-web-components/contract/skill-editor/#who-manages-a-row).
  - `GET <data-skill-editor-url>?include=readonly` adds the skills that the caller may read and not write, body included,
    each with `editable: false`, and with `copyable: false` where no copy should be offered:
    [Skills the caller may only read](https://artui.github.io/agents-web-components/contract/skill-editor/#skills-the-caller-may-only-read).
  - `agui-conformance` sends that request too. A `400`, `404` or `405` passes. A plain list that holds a skill with
    `editable: false` now fails, because a component that does not know the key offers Edit on it.

  Host opt-in: none, and nothing changes on your page. Server opt-in: send the keys, and answer the parameter. A server
  that does neither conforms as before, and the contract version stays 1.

### Fixed

- **`stop()` while a conversation is still loading no longer lets the next message go out early.** A page that called
  `stop()` to drop a message waiting for the load, then sent another, had that one sent from an older or empty copy, and
  a server that stores what it is sent lost the turns the copy did not have. `stop()` still drops the waiting message;
  the load goes on, and what is sent next waits for it, or is refused while the load is resuming a run. The same holds
  while the chat redraws the conversation after a run the server ran. Nothing to opt into.

- **`data-threads-cache="false"` now keeps a new conversation out of the browser while the capabilities document is
  unread or could not be read.** With `data-capabilities-url` set too, the chat wrote the messages, the title, and the
  tool results behind *Continue* to `sessionStorage` until the document listed `threads`. It now holds them in the
  page's memory until a read answers. If the document lists `threads`, the chat goes on with the server's conversation, and
  a turn the server never stored is still there and goes out with the next message.

  If the document answers `404`, or lists no `threads`, the tab has the only copy, so it stores the conversation as before,
  what was held until then included, and a reload brings it back. Until the document is read the text goes with the
  element: a reload loses it, and so does removing the chat and creating a new one, as a single-page app does on a change
  of route. Moving the same element keeps it. A page that must keep the text out of the browser there too assigns a
  `MemoryStore`:
  [what the tab stores](https://artui.github.io/agents-web-components/durability/#who-the-stored-conversation-belongs-to-user-key).

  Host opt-in: none for a page that sets `data-threads-cache="false"`. Without it nothing changes. What an earlier version
  wrote stays until the tab is closed, the conversation is deleted, or its next message is sent with the server's threads in use.

## [0.90.0] — 2027-01-01

### Added

- **`data-cancel-on-stop` on `<ag-ui-answer>`: Stop also cancels the run on the server.** Stop only closed the element's
  request, which does not end a run that outlives it, so a stopped answer was still paid for. With the attribute it also
  POSTs the subject to `answers/<skill>/cancel/`. A refused or failed cancel shows nothing, and a run that completes
  before it acts on the cancel still stores its answer. Asked again while a cancelled run is ending, the element shows
  that run's text only where it was stored, and otherwise fails with Try again:
  [Cancelling the run too](https://artui.github.io/agents-web-components/answer/#cancelling-the-run-too).

  Host opt-in: set the attribute where the mount serves that route, which django-ag-ui 0.141.0 and later does under
  `AnswersServer(detach=True)`. Without it Stop sends nothing, as before. For a server, the route is an optional part of
  [the answers contract](https://artui.github.io/agents-web-components/contract/answers/#cancel).

- **`reload()` on `<ag-ui-widget>`** fetches the widget again at once, drawing and data, when your page knows that it
  was saved again. It does so inside `minRefreshSeconds`, and for a snapshot, where `refresh()` waits or does nothing.
  On `<ag-ui-widgets>` the `reload()` you have takes `{ widgets }`, the ids of the cards to load again or `"all"`.
  Where the server told a refresh to wait with `Retry-After`, the data waits and the widget does not. Where it tells the
  fetch itself to wait, the card says "Could not load the widget. Trying again..." and the fetch is made once more when
  the time is over. What is typed in the card is lost: [Loading a widget again](https://artui.github.io/agents-web-components/widget/#loading-a-widget-again).

  Host opt-in: call it, for example on `ag-ui-invalidate`. Nothing calls it for you, and `reload()` on the list without
  an argument does what it did.

- **Continue after the round limit works in another tab and on another device.** At `data-max-tool-rounds` the chat now
  sends a server that keeps the threads the results of the last round and says that it stopped there. Whoever opens the
  conversation then finds the cards as they ended and **Continue**, after a reload with `data-threads-cache="false"` too,
  and no page tool runs again. Before, only the same tab offered it, and elsewhere those calls came back as not finished.
  The next run (not that of an `agentFactory` agent without `fetch`), and this page opening the conversation again, wait
  for the server's answer, for ten seconds at most. In any thread, a stored result with an `error` and no outcome now
  reads as failed after a reload, unless the `error` is itself an outcome word.

  Host opt-in: none. It follows `data-threads-url` and needs django-ag-ui 0.145.0 or later. Three cases stay with the tab
  the run was in, as before: no server history, a server that does not take the request, which an older django-ag-ui
  answers with a `400`, and a continued run that failed after it started, which no other tab or device offers to
  continue:
  [Continue after a reload](https://artui.github.io/agents-web-components/concepts/#continue-after-a-reload). For a server,
  the request is an optional part of
  [the threads contract](https://artui.github.io/agents-web-components/contract/threads/#a-run-that-met-the-round-limit).

### Fixed

- **The page stays where it is scrolled while an open widget is updated.** When a refresh of `<ag-ui-widget>`, or of a
  card in `<ag-ui-widgets>`, found the widget saved again, the card shrank until the new drawing was in, and a page
  scrolled near its end jumped, at worst to the top. With the focus in the card the page also scrolled to the card. Now
  the emptied card keeps its height until the new drawing is in or the card says that the load failed, it takes the
  focus without scrolling, and the browser's scroll anchoring does not follow what moves inside it meanwhile:
  [When the widget was updated](https://artui.github.io/agents-web-components/widget/#when-the-widget-was-updated).

  Nothing to opt into. Meanwhile the part `widget` has an inline `min-height`, which wins over one your styles give it.
- **An updated widget has the data your page holds at once.** After an update, what a widget reads with a tool that you
  registered on it stayed empty until the next refresh the server allows, by default a minute. The element now asks that
  tool as soon as the new drawing is in, with no more refreshes than before. Where data has to wait all the same, the
  card says "It refreshes again in 12 seconds." in place of empty places with no line.

  Nothing to opt into.
- **A widget whose fetch is answered `429` with `Retry-After` is not fetched again before that time.** Try again,
  `refresh()` and a changed `catalog` fetched at once. Now, asked by one of them meanwhile, the card says "Could not load
  the widget. Trying again..." and the fetch is made when the time is over. Another `widget-id` is fetched at once.

  Nothing to opt into.
- **Closing a connector's sign-in window ends the spinner.** The waiting screen went on turning after the window was
  closed, beside the line of a sign-in that had failed, and beside the line of a blocked popup. Once the list is read
  and holds no sign-in, the spinner goes and a line says that the window seems to be closed; a reported failure ends the
  spinner too, and a blocked popup has none. Under any of those lines, and under a sign-in that could not be checked, the
  heading *Waiting for ...* and the sentence saying the panel carries on by itself are hidden too, for a screen reader as
  well; the bar still says which connector this is, and all of it comes back when Open again opens a window. The panel
  goes on listening, so a sign-in in a popup the browser cut off still completes:
  [Connectors](https://artui.github.io/agents-web-components/connectors/).

  A **Sign in again** also said *Signed in* when its test could not be made or was refused, and the chat dropped its
  Connect row. Now only a test that lists the tools does. While the test cannot be made, the panel goes on waiting and,
  once the popup reads closed, says that the sign-in could not be checked. A test the URL policy refuses shows the
  connector's screen with the server's reason.

  Nothing to opt into. A host that translates the connectors panel adds the strings `connectorWindowClosed` and
  `connectorUnchecked`; until then they read in English.

## [0.89.0] — 2027-01-01

### Changed

- **Saved widgets and answers show when they are waiting, and a failed answer can be tried again.**

  - *Loading the widget...*, *Loading the answer...* and the widget list's loading line have the shared spinner and come
    after 300 ms, in room kept for them. Refresh, Export, Share, Delete and a widget's own actions show the spinner
    while they work.
  - Print and Print all are busy while images or cards are on their way, and say *Preparing to print...*. None of it is
    on the printed page.
  - A failed answer has **Try again**, which repeats the request that failed:
    [Trying a failed answer again](https://artui.github.io/agents-web-components/answer/#trying-a-failed-answer-again).
  - A refresh that failed says when the data on the card was read: *This is the data read Nov 30, 2026, 5:30 PM.*

  New: the widget strings `printPreparing` and `readBefore`, the answer string `retry`, and the parts `print-status`,
  `widgets-print-status`, `retry` on the answer, and `spinner` on all three elements.

  Host opt-in: none. A page that translates the strings owes the three new ones. Its own `refreshFailed`,
  `refreshRetrying` and `refreshSignInExpired` stay as they are, and name the time once they have `{time}`:
  [Text and styling](https://artui.github.io/agents-web-components/widget/#text-and-styling).

### Fixed

- **The conversation lists tell loading and failed from empty.** The history drawer said *No conversations yet.* until
  its list arrived and when it could not be read, *Continue a run* said *Nothing to continue yet.* for any failure, and a
  failed refresh emptied `<ag-ui-threads>`. Now each says that it is loading, once that takes a moment, or that it could
  not be loaded, with Try again. A failed refresh keeps the rows there were.
- **A change of `user-key` clears the earlier person's conversations at once** from the history drawer, *Continue a run*
  and `<ag-ui-threads>`. Their titles stayed on screen until the next person's list came, and for good in *Continue a run*
  when it failed. A list still on its way, a rename being typed and a line about a refused change go with them. A
  `RemoteConversationStore` you assigned yourself forgets them too. Any other store that outlives the change has to do
  so itself. The first `user-key` of a page clears nothing.
- **A rename or a delete that the server refuses is put back, and says why.** The status was ignored, so a conversation
  that was not deleted left the list and came back after a reload. Its row now returns, in the drawer and in
  `<ag-ui-threads>`, whichever of them it was changed in. The server's `error` is under it in the drawer, and in
  `<ag-ui-threads>` for a change made there. A delete answered `404` still counts as made.

  Nothing to opt into with `data-threads-url` and `data-runs-url`. A store of your own joins in with two optional methods,
  `listFailed()` and `changeRefused(threadId)` (type `ThreadRefusal`), and behaves as before without them. A
  `RunIndex` you call yourself still resolves `[]` on a failure, which its new `listFailed()` tells from an empty list.
  While the server cannot be read, `RemoteConversationStore.listThreads()` now resolves the last list it read, and this tab's own only
  before any. A store whose `listThreads` rejects is now drawn as a failed list with its rows kept, in the drawer and in
  `<ag-ui-threads>`. The list is asked for with `cache: "no-store"`, since the browser otherwise holds each of several
  requests until the one before has answered. A page that translates the strings owes `threadsLoading`, `threadsUnavailable`, `threadsOutdated`,
  `threadRenameFailed`, `threadRenameRefused`, `threadDeleteFailed`, `threadDeleteRefused`, `checkpointsLoading`,
  `checkpointsUnavailable` and `checkpointsOutdated`, and on `<ag-ui-threads>` `loading`, `unavailable`, `outdated`,
  `tryAgain`, `renameFailed`, `renameRefused`, `deleteFailed` and `deleteRefused`. The new parts are `list-notice`,
  `drawer-row-refused` and, on `<ag-ui-threads>`, `row-refused`; a failed list draws the `load-failure` parts:
  [A list that could not be read](https://artui.github.io/agents-web-components/durability/#a-list-that-could-not-be-read).
- **The history drawer keeps what you are doing in a row when its list is read again.** A rename being typed was sent
  half typed in Chromium, and a delete question went. Both now stay, with the focus and the selection. Nothing to opt
  into.
- **Opening a conversation shows that it is loading.** A slow load, after a pick, a page load or `reload()`, left the
  transcript blank. After 300 ms it now says "Loading conversation..." at its top, until the messages are drawn or the
  line that it could not be loaded is. The row picked in `<ag-ui-threads>` has a spinner for as long:
  [While a conversation loads](https://artui.github.io/agents-web-components/durability/#while-a-conversation-loads).

  Nothing to opt into. A host that translates the chat adds the string `conversationLoading`, and on the list `opening`;
  until then they read in English. The new parts are `conversation-loading` and `row-opening`. Starter prompts and your
  `empty` slot are now hidden while a conversation loads, as the greeting was, and all three stay hidden until the
  approvals its run waits for are read too, where the greeting used to show for that moment.
- **An MCP App says that it is loading.** Its place was empty while the view was read, and then a blank frame until the app
  drew. Now a box as high as the frame is there from the start of the read, and after 300 ms it says "Loading the app
  view...". Once the frame is there the line stands under it until the app runs, and for an app that never says that it
  runs it goes after five seconds: [MCP Apps views](https://artui.github.io/agents-web-components/server-pushed-ui/#mcp-apps-views).

  Host opt-in: none. The words are the new string `mcpAppLoading`, and the box is the new part `mcp-app-loading`.
- **Voice input says why it failed, and shows that it is working.** A failure changed only the microphone's tooltip, and a
  refused microphone read "Transcription failed". The line over the composer now says it and a screen reader hears it,
  with words of its own for a microphone that was refused, is missing or cannot record (the string
  `microphoneUnavailable`). While a clip is transcribed the spinner turns in the button, which was dimmed, and the button
  keeps the focus: it is `aria-disabled` and no longer `disabled`. The line also says that a recording stopped at its
  two-minute limit. What your `transcribeHandler` throws was the
  microphone's tooltip, and is now a warning in the console: the page says `transcriptionFailed`. The `error` of your
  endpoint's answer is text on the page, so word it for the person: [Voice input](https://artui.github.io/agents-web-components/theming/#voice-input).
- **The mentions menu says that it is searching, and that it found nothing.** A slow first search showed nothing, and one
  that found nothing closed the menu. After 300 ms the menu says "Searching...", and "No matches" where there are none (the
  strings `mentionsSearching` and `mentionsNone`, the part `mention-note`). Enter still sends the message over either
  line. Escape closes it first, and stops a run only when pressed again.

  Host opt-in: none for either. A table in `strings` or `data-strings` has three new keys to translate.
- **A name chosen in the mentions menu is followed by a space**, so typing on does not run into it: `@ana`, Enter and "in"
  gave "@Ana Silvain". Closing punctuation typed right after takes the place of that space ("@Ana Silva?"), also after Undo
  and Redo, while a space the person typed or that was already there is kept. A space typed right after the
  added one stands for it, and is not a second. Backspace takes out the space first and the whole mention next. The space
  is in neither the reference nor the message sent:
  [A chosen mention](https://artui.github.io/agents-web-components/mentions/#a-chosen-mention).

  Host opt-in: none. A test of yours that reads the composer after a choice finds the space there.

## [0.88.0] — 2027-01-01

### Changed

- **A tool call's card is there from the call's start**, before its arguments are written, in every `data-tool-display`
  mode. It says *preparing...*, and the same card takes the arguments once they are complete. A `render_a2ui` call reads
  *Preparing a form* until then, unless `toolSummaries` or the `data-tools-url` catalog names the tool. A run that ends
  first settles the card as *not finished*, and `ag-ui-run-finished` does not list that call. The row of a step group
  now notes *1 not finished* for any call a run's end left open, where it had only its check mark. A skill's load and a
  sub-agent's call draw no early card, and a page tool still runs only once its call is complete. New: the strings
  `toolPreparing`, `toolPreparingForm` and `toolGroupInterrupted`, the parts `tool-card-preparing`, `tool-card-status-preparing` and
  `tool-card-icon-preparing`, the optional `AgUiClientHandlers.onToolCallStart` and its type `AgUiToolCallStart`:
  [While a call is being written](https://artui.github.io/agents-web-components/tool-calls/#while-a-call-is-being-written).

  Nothing to opt into. A page that translates the strings owes the three new ones. The three dots no longer show while a
  call's arguments stream, since its card does.

### Fixed

- **Routines, Skills and Connectors open at once.** The chat went blank until the list answered, and the elements took up
  no room until then. Now the title is there from the start, in the chat with Back beside it, and after 300 ms a line
  says "Loading routines..." (or skills, or connectors). Back works meanwhile, and a late answer does not open the panel
  again. An element bound to a chat shows its title while the capabilities document is read too, and closes if that leaves
  its surface out: [While a list loads](https://artui.github.io/agents-web-components/editors/#while-a-list-loads-and-when-it-does-not).
- **A list that fails has Try again**, and so has a chat panel whose own code could not be fetched, which only logged a
  warning. A list with no answer in 60 seconds counts as failed. The button keeps the focus, and while it reads it has the
  spinner in place of being dimmed, the one for an unread capabilities document included.

  Nothing to opt into. A host that translates the chat or an editor element adds `routinesLoading`, `skillsLoading` and
  `connectorsLoading`, and on the chat `tryAgain`; until then they read in English. The new line is the part
  `editor-loading`, and `editor-unavailable` and `editor-retry` are now drawn by the chat too. `closeRoutines()`,
  `closeSkillEditor()` and `closeConnectors()` no longer cancel the opening of one of the other two panels.
- **A button that writes in the editors is busy until the answer, and sends once.** Two presses of Create made two
  routines, skills or connectors. Create, Save, Pause, Resume, Run now, Turn on, Turn off, Sign out and Remove now have
  the spinner and keep the focus, and the other buttons of the same routine, skill or connector wait, so a skill cannot
  be saved while it is turned off or shared. Closing the panel and coming back does not free them, and neither does
  setting `strings` on an editor element: only the answer does, or a connection that fails. A refusal, or a lost
  connection, that lands once the panel is open again is said in its status line, by name; it was said nowhere, so the
  write looked saved. A write still has no time limit:
  [While something is saved](https://artui.github.io/agents-web-components/editors/#while-something-is-saved).
- **Nothing typed after Save is lost.** The form closed on the answer with whatever was typed meanwhile. It now takes no
  typing until then, and a refusal gives it back as it was. A form opened while its routine or skill was being written
  is drawn again with what was saved; its Save put the old values back. So is a connector's screen, whose tool choices
  are held while it is written: a tool just turned on showed off, and Save turned it off again.

  Nothing to opt into, in either. A host that styles a busy or waiting button by `aria-disabled` or `aria-busy` now finds
  them on these buttons, and a held form or field is the new part `editor-held`, drawn at `--ag-ui-disabled-opacity`.
- **An approval card's Always allow gives the server's reason** for a connector that may not be used (a `409`), where it
  said only that it was not saved. Nothing to opt into.
- **A folded step group in which no step succeeded no longer shows the green check.** A row whose steps had all
  settled, none of them failed and none successful, now draws the mark the tool card draws, muted: not finished when
  any step did not finish, else declined. A row with one success or a failure is as it was.

  Host opt-in: none. A host that matched these rows by `data-state="done"` or the parts `tool-group-done` and
  `tool-group-icon-done` now finds `interrupted` or `declined` in their place.
- **The mark of what did not finish is plain to see**, on a tool card, a step group and a sub-agent's task. It was a
  dotted circle from whichever font had one, small and faint. It is now drawn, as large and as heavy as the declined
  mark. Nothing to opt into: a glyph set in `--ag-ui-tool-icon-interrupted` is drawn in its place, as before, and the new
  `--ag-ui-ico-interrupted` takes an image of your own.

## [0.87.0] — 2027-01-01

### Added

- **`data-hidden-controls` on `<ag-ui-chat>`** lists the controls the header leaves out: `skills`, `routines`,
  `connectors`, `history`, `checkpoints`, `new`, `theme`, `maximize`, `collapse` and `make-routine`. Each is then in
  neither the row nor the More menu, and its method still does what it did. The attribute is live, and another word is
  ignored with a console warning. `HEADER_CONTROLS` exports the names and `HeaderControl` is their type:
  [Leaving controls out of the header](https://artui.github.io/agents-web-components/header-and-panel/#leaving-controls-out-of-the-header).

  Host opt-in: set the attribute. Without it the header has the controls it had.
- **TypeScript knows each element by its tag.** `document.querySelector("ag-ui-chat")` is an `AgUiChat | null` and
  `document.createElement("ag-ui-chat")` an `AgUiChat`, with no cast, from every npm entry that reaches the class and
  from the two vendored declaration files.

  A host that declared a tag itself in `HTMLElementTagNameMap`: a declaration that names this package's class still
  compiles. One that names any other type is now a TS2717 error, and deleting that line fixes it.

  With or without such a declaration, annotating a looked-up element with a type of your own that disagrees with the
  class is now a TS2322 error, and casting it to one can be a TS2352 error, as with a hand-written interface whose
  `routeMap` is mutable: use the package's class, or go through `unknown`.
- **The elements in JSX, typed**: the types-only entry `@artooi/agents-web-components/jsx` declares all ten elements for
  React 19, with their attributes and their `onag-ui-...` events:
  [The elements in JSX](https://artui.github.io/agents-web-components/install/#the-elements-in-jsx).
  `@types/react` is a new optional peer dependency, of any version. No other entry needs it.

  Host opt-in: add `import type {} from "@artooi/agents-web-components/jsx"` once. Then delete your own
  `IntrinsicElements` declarations of these tags, which would be a TS2717 error beside it. Without the import they keep
  working.

### Changed

- **A host's faint accent or red is readable as text and as an icon in every element.** 0.79.0 did this for the chat,
  the answer and the editors. `<ag-ui-threads>`, `<ag-ui-inbox>`, `<ag-ui-widget>`, `<ag-ui-widgets>` and the error
  messages of an A2UI surface still wrote in the colour as you gave it. Once you set `--ag-ui-accent` or
  `--ag-ui-danger`, a host will notice a darker shade of it on a light panel, and a lighter one on a dark panel, on:

  - a conversation's mark (running, failed, unread) and *Delete* under the pointer in the thread list;
  - *destructive* and an answer that failed in the inbox;
  - *View raw*, *Delete* with its line, and a failed refresh, delete, share or action on a widget;
  - a field's error and a Save that failed on an A2UI surface.

  Host opt-in: none. A colour clearly deep enough for a light panel, or light enough for a dark one, is drawn as you gave
  it, and so are fills, other lines and checkboxes. The limits are the chat's:
  [The accent and the status colours as text](https://artui.github.io/agents-web-components/theming/#the-accent-and-the-status-colours-as-text).
  If you gave one of these parts a colour of its own to make it readable, you can drop that rule; until you do, it wins.

### Fixed

- **Setting `credentials` on `<ag-ui-agents>`, `<ag-ui-routines>`, `<ag-ui-skills>` and `<ag-ui-connectors>`**
  writes the attribute, as on `<ag-ui-chat>`, where it threw: the property had no setter, so
  `<ag-ui-agents credentials="include">` in React 19 failed. `null` or `undefined` removes the attribute, and another
  word throws a `TypeError`. The JSX typings now take `credentials` on the four. No host change is needed; a host that
  called `setAttribute` from a `ref` can write the prop instead.
- **A property that React 19 takes away is removed, on every element.** When a prop goes away React assigns
  `undefined`. On `<ag-ui-chat>`, `credentials`, `starters`, `draft` and `extraStyles` threw, `endpoint`, `userKey`,
  `userName`, `toolDisplay` and `toolGroupDisplay` wrote the word `"undefined"`, `detachRuns`, `retryUnauthorized` and
  `retryUnauthorizedRun` flipped their flag, and `anchor` then read `undefined`. The other elements did the same:
  `agent` on `<ag-ui-agents>` and `variant` on `<ag-ui-threads>` and `<ag-ui-inbox>` wrote `"undefined"`;
  `retryUnauthorized`, `rowDetail` and `rename` flipped; a `chat` taken away left `<ag-ui-routines>`, `<ag-ui-skills>`
  and `<ag-ui-connectors>` throwing and `<ag-ui-threads>` deaf to its provider; and `renderRow`, `open` on
  `<ag-ui-inbox>` and the properties of `<ag-ui-widget>` and `<ag-ui-widgets>` kept `undefined`. Each now removes its
  attribute or restores its default, for `null` too, and `collapsed` reports a boolean in `ag-ui-toggle`. A plain
  field reads `undefined` as its default as well, where it threw or did something else: `trustedOrigins` on the chat,
  the answer and the widget, and on the chat `conversationStore`, `uploadHandler`, `autoInjectPageMap`, `getPlace` and
  the other hooks, providers and maps. No host change is needed.
- **A header control hidden with `::part(...) { display: none }` no longer leaves an unseen item in the More menu.** The
  menu could hold it, the arrow keys could not move past it, and with nothing else to hold More opened an empty box. A hidden
  control now stays out of the menu, whether the rule is there from the start or arrives later, and More leaves the row
  with its last item. Focus on a control that goes this way moves to More, or else to the first control in the row. To
  notice a late rule, the closed menu is now laid out and invisible, where it was `display: none`.

  Nothing to opt into. A hidden control also no longer counts toward the most controls the row holds, so a header that
  hides one, or a `page` chat (which has no Collapse), may show in the row a control it used to keep in More.
- **A right-to-left page has its lines, indents and text on the side its text starts at.** They stayed on the left, or
  the right, whatever the page. This covers the quotes, lists, tables and sources of an answer, *Copy* on a code block,
  a bubble's small corner, the Thoughts, the steps, a delegated task and a child's report, the message box with its
  counter and *Send*, a select's arrow, the starters, the skills, the lists of an A2UI text, the inbox's answers and the
  history drawer, which now also slides out by the edge it stands at. It covers too the header's padding under the
  `quiet` theme, the place and saved widget chips with their select's arrow, and the tooltips of an answer's buttons,
  which grew out of the panel. A closed Details, Thoughts, delegated task or group of steps, and the drawer's link to the
  parent conversation, have arrows that point the other way. Code in an answer or a child's report is laid out from the
  left, as code is read, and its block starts below *Copy*. So are the exact arguments of a tool card, a confirmation, an
  approval and a widget's consent, and the code of an A2UI text, whose long lines wrap there; a skill's `/name` keeps its
  slash first. A tool's result that is a JSON object or array is laid out from the left wherever it shows as text, and
  one that is a sentence follows the page. A left-to-right page is unchanged.

  Host opt-in: none. A page that corrected one of these itself under `dir="rtl"` can drop its rule. A mark you gave with
  `--ag-ui-disclosure-collapsed` is drawn as you gave it, so give a right-to-left page one that points left.
- **A code block's *Copy* under the `ledger` theme has 2px corners and 11px semi-bold monospace capitals.** 0.82.0 gave
  them to every text button and left this one out, and *Jump to latest* and the button that quotes a selection too,
  which now have them as well. *Copy* keeps its 44px on a touch screen.

  Host opt-in: none. `--ag-ui-control-radius` now sets the corner of the three, and the tokens that sized their text
  still do. The string has not changed: a page that wants normal letters back sets `text-transform: none` on the part
  `code-copy`.

## [0.86.0] — 2026-12-31

### Added

- **`refresh()` on `<ag-ui-routines>`, `<ag-ui-skills>` and `<ag-ui-connectors>`** reads the list again after a change
  made elsewhere, and keeps the scroll position, the focus and the status line. An open form stays with everything typed
  in it, and the list is read on the way back. The promise never rejects. With a form open it resolves at once, before
  the list is read: [Keeping a list fresh](https://artui.github.io/agents-web-components/editors/#keeping-a-list-fresh).

  Host opt-in: call it when something else on your page changed a routine, a skill or a connector. The element does not
  see changes made elsewhere by itself.
- **The page hears what a person changes in the routines and the skills**, as `ag-ui-routines-change` and
  `ag-ui-skills-change`, each with `{ id, change }`. They fire once for each write the server kept and never for a refused
  one, from the element, and from `<ag-ui-chat>` for its own panels. Run now fires nothing, and neither does a change to a
  connector. New exports: `ROUTINES_CHANGE_EVENT`, `RoutinesChange` and `RoutinesChangeDetail`, also from `./routines`;
  `SKILLS_CHANGE_EVENT`, `SkillsChange` and `SkillsChangeDetail`, also from `./skills`.

  Host opt-in: listen for them. Calling `refresh()` from a listener does not loop.
- **A store of your own can say that a load failed**: the optional `loadFailed(threadId)` of
  `ClientConversationStore`, which `RemoteConversationStore` has. It gives your store what the entry under *Fixed*
  describes.

  Host opt-in: add the method to a store that reads from a server. A store without it works as before.

- **The page hears that the chat could not read what the server offers, and can try again without a reload.** A
  capabilities document (`data-capabilities-url`) that could not be read hides history, attachments, routines and the
  other optional surfaces, and only the console said so. `<ag-ui-chat>` now fires `ag-ui-capabilities-error` for each
  read that failed, with `{ url, status }`, and `retryCapabilities()` reads the document again after a failure. The
  surfaces come back with the draft, a run in flight, the reader's place and the focus kept. After a good read it does
  nothing: [When the document could not be read](https://artui.github.io/agents-web-components/agents/#when-the-document-could-not-be-read).
  New exports: `CAPABILITIES_ERROR_EVENT` and `CapabilitiesErrorDetail`.

  Host opt-in: listen for the event and offer to try again. The chat itself draws no error for the surfaces it hides; it
  says only that a conversation that already exists could not be loaded, as the entry under *Fixed* describes. A page
  that listens too late can await `getCapabilities()`, which answers `undefined` after a failed read.
- **The page hears when a run starts**, as `ag-ui-run-started` with `{ threadId, runId }`, the `runId` being the one the
  server gave in `RUN_STARTED`. It fires before anything of the answer is drawn, for a send, a Retry, a Continue and a
  run the chat joins, once for each interaction, and each start gets exactly one `ag-ui-run-finished` with the same ids.
  That event now carries an optional `runId`, absent when nothing started: a request refused or stopped before the server
  answered, or a run the chat only found over. New exports: `RUN_STARTED_EVENT` and `RunStartedDetail`. A client of your
  own hears each round through the optional `onRunStarted(runId)` of `AgUiClientHandlers`, and through its
  optional `onTakesUp()` that an interaction takes up a run that had started before:
  [Host seams](https://artui.github.io/agents-web-components/host-seams/#host-seams-the-spa-story).

  Host opt-in: listen for the event. A page that reads the run id some other way, or watches `data-running` to learn that
  a run began, can use it in their place.
- **A saved widget can be pinned as it is saved**: `registerA2ui(chat, { pinOnSave: true })`. It sends the request a
  widget's own Pin button makes, then fires `ag-ui-widget-pinned` on the chat, which a pinned `<ag-ui-widgets>` list
  follows. A pin that fails leaves the widget saved and says so under the surface. A translated host adds `savePinFailed`
  to the `strings` it gives `registerA2ui`; the line is the part `a2ui-save-pin-failed`. `./a2ui` now also exports
  `WIDGET_PINNED_EVENT` and `WidgetPinnedDetail`.

  Host opt-in: set `pinOnSave`. Without it a save does what it did.

### Changed

- **A list of routines, skills or connectors that is read again stays where it was.** When a run saves a skill or a
  connector, an open list keeps its scroll position, its focus and its status line; it used to jump to the top and take
  the focus. When that read fails, the list on screen stays, where the line that it could not be loaded took its place.

  Host opt-in: none.
- **An ellipsis is three dots in every default string**: `...`, never the single character. It was
  mixed, so routines said `Deleting…` where widgets said `Deleting...`.

  Host opt-in: none. A test or a script that matches a default string by its text, such as
  `Ask anything…` or `running…`, matches it with three dots now.
- **The header's menu, the `/` and `@` menus and the list of checkpoints follow the shadow tokens.**
  Each had a shadow of its own. They now cast the frame's, `--ag-ui-frame-shadow` under
  `--ag-ui-shadow`, which is deeper in the dark scheme. The dim behind the history drawer is a token,
  `--ag-ui-drawer-backdrop`, and looks as before.

  Host opt-in: none. A host that sets `--ag-ui-shadow` sees it on these too, `none` included.
- **A 500 and a send that reached no server say so in words.** The bubble showed
  `HTTP 500: Internal Server Error`, or a whole error page, and `Failed to fetch`,
  `NetworkError when attempting to fetch resource.` or `Load failed` by browser. It reads *The server
  ran into a problem. Try again in a moment.* (`runErrorServer`) and *Could not reach the server.
  Check your connection and try again.* (`runErrorUnreachable`). A 500 whose JSON body has a `code`,
  or an `error`, `detail` or `message` string, shows what it showed, as does every other failure.
  A request with no answer now carries `code: "unreachable"` in `RunErrorDetail`, with the browser's
  words still its `message`. A connection lost while an answer was arriving showed `network error`,
  `Error in input stream` or `Load failed`; it reads *The connection was lost before the answer was
  finished. Check your connection and try again.* (`runErrorDisconnected`) and carries
  `code: "disconnected"`, and what was drawn of the answer stays. A stream that closed properly without ending the run
  carries that code too, where it had none. It still reads `connectionLost` (*Connection lost*), so a host's own words
  for it stay; `RunErrorInfo` marks such a message with `worded`.

  Host opt-in: none. Translate the three strings if you translate the others. A `formatRunError` or
  an `ag-ui-run-finished` listener that took a missing `code` for a lost connection reads
  `unreachable` and `disconnected`.
- **The routine form has no box for tools when the agent has none to pre-approve.** It showed the box with a line saying
  so. When the list's `grantable` cannot be read, the box stays and says that, in the new string `routineToolsUnread`,
  where it used to say there were no tools. A translated host adds `routineToolsUnread` to its `strings`.

  Host opt-in: none. A test that looks for `routine-tools` in the form of an agent with no tools finds nothing now.

### Removed

- **The string `routineNoTools`** is gone from `UiStrings`, since the form no longer says it.

  Host opt-in: a table of strings typed as `UiStrings`, or a part of it, must delete the entry or it no longer compiles.
  An untyped table that still has it does no harm.

### Fixed

- **The last words that arrived are on screen.** A streaming answer was drawn one delta behind, and only its end caught
  it up, so an answer cut off by a lost connection, a stall or a Stop never showed the last delta it received, though the
  stored conversation held it. Reasoning was drawn the same way. Each delta of both is now drawn as it arrives. With `data-text-animation="word"`, an answer that
  came in one delta and was already on screen is not animated again when it ends.

  Host opt-in: none. `onTextDelta` of `AgUiClientHandlers` is now given the text with the current delta, as it says, and
  `onReasoningDelta` the reasoning with it.
- **A stream that closes during a later run on it is not read as completed.** A join can replay one run and go on
  to the next on one stream. Closed properly in the middle of the second, it passed for finished: no failed bubble,
  and `ag-ui-run-finished` said `completed`. It now fails as `disconnected`.

  Host opt-in: none.
- **A connection that fails after the run ended leaves the run as it ended.** A connection dropped, or gone silent past
  `data-stall-seconds`, after `RUN_FINISHED` but before the response closed drew a failed bubble saying the answer was
  not finished, and `ag-ui-run-finished` said `failed`. After `RUN_ERROR` it drew a second bubble, and the event carried
  the connection's failure in place of the server's.

  Host opt-in: none.

- **A property set on an element before its `defineX()` has run is kept**, on `<ag-ui-chat>` and on `<ag-ui-agents>`,
  `<ag-ui-answer>`, `<ag-ui-inbox>`, `<ag-ui-threads>`, `<ag-ui-routines>`, `<ag-ui-skills>`, `<ag-ui-connectors>`,
  `<ag-ui-widget>` and `<ag-ui-widgets>`. `getHeaders`, `headers`, `confirmPredicate` and every other public field went
  back to its default when the element was defined, so a page that set `getHeaders` first had its writes refused with a
  `403`. A property with a setter (`endpoint`, `maxLength`, the `chat` of a list, the `catalog` of a widget, ...) never
  reached the element, and later assignments did not either. The element now takes each of them when it is defined, before
  its first request. One it refuses, or only reads, is named in the console.

  Host opt-in: none. A page that waited for `customElements.whenDefined()` to set them can stop, and works as before.
- **The reader's place and the focus survive the capabilities document.** Its answer is applied by a remount, which put
  a reader back at the foot of the conversation and dropped the focus from anything but the composer.

  Host opt-in: none.
- **A message sent on a conversation that could not be loaded no longer costs it its earlier turns.** When
  `data-threads-url` could not give a conversation (no connection, a `401`, a `503`, a page in place of JSON), the chat
  looked empty, or showed the older copy the tab held, and the next message was stored as the whole conversation. The
  chat now says that the conversation could not be loaded, with a *Try again* button, and sends nothing into it until it
  has: what was typed stays in the composer, a message already waiting keeps waiting, and `sendMessage`, `run` and
  `retryLastTurn` resolve `false`. A new conversation, and one the server answers `404` for, are not affected:
  [A conversation that could not be loaded](https://artui.github.io/agents-web-components/durability/#a-conversation-that-could-not-be-loaded).

  Host opt-in: none. **A translated host adds three strings**: `conversationUnavailable`, `conversationOutdated` and
  `conversationTryAgain`. The new parts are `load-failure`, `load-failure-text` and `load-failure-retry`. A server that
  answers another status than `404` for a thread it does not have now blocks sending there.
- **A conversation cannot be continued from the tab's copy while the capabilities document is unread.** With
  `data-capabilities-url` and `data-threads-url`, a message sent before the document answered, or after its read failed,
  went out with the turns this tab held, and the server's conversation was overwritten with them. A conversation that
  already exists now sends nothing until the document has been read. A message sent during the first read waits in the row
  of waiting messages, and goes out by itself once the conversation has loaded. After a failed read the chat says that the
  conversation could not be loaded, and *Try again* reads the document first, then the conversation, as
  `retryCapabilities()` now does too. **A read that gives no answer within 10 seconds has failed**; nothing ended it
  before. New conversations send at once, and so does every one when the document answers `404` or does not name
  `threads`. `reload()` and `switchThread()` resolve once the conversation has then loaded, or could not be. A document
  whose URL is set or changed after the chat connected is read by the load that needs it:
  [A conversation that already exists](https://artui.github.io/agents-web-components/agents/#a-conversation-that-already-exists).

  Host opt-in: none, and it reaches every page that sets both attributes: while the document cannot be read, the people
  using it cannot continue a conversation that already exists. It used to switch only the optional features off. **A
  server without a document has to answer `404` for it**: another status, or a page in place of JSON, now holds those
  conversations. A page that gets its token after the chat is on the page calls `retryCapabilities()` then: it keeps a
  message that waits and sends it, while `reload()` clears it.
  A store of your own without `isUnsent` has every conversation it restores treated as existing. An
  `<ag-ui-routines>`, `<ag-ui-skills>` or `<ag-ui-connectors>` bound to the chat says after those 10 seconds that it could
  not be loaded, where it stayed blank.
- **The run a navigating tool left is no longer lost when the chat is moved while its conversation loads.** With
  `data-threads-url`, a move in the page during the load deleted what the run is resumed from. When the load that
  followed failed, or the page was left before it answered, the tool's result was never sent and the agent stopped
  halfway. It is now kept until the run is resumed, once, or the person starts a new chat or opens another conversation.

  Host opt-in: none.
- **A save that is answered late no longer closes the form opened since.** Save a routine or a skill, or turn a skill on or
  off, go back and open another form: the answer replaced that form with the list, and what was typed in it was lost. The
  form now stays, and the list has the write on the way back. A late refusal of a save, which was shown nowhere, is now in
  the status line. A refusal that lands once its form or row is off screen names the routine or the skill, so that it is
  not read as the open form's. A refused delete of a routine that lands while a form is open is said the same way; it
  showed on the row only on the way back.

  Host opt-in: none. To translate or reword the named refusal, set `routineRefusedElsewhere`, `skillRefusedElsewhere` and
  `newSkillRefusedElsewhere` (tokens `{name}` and `{reason}`; the last takes `{reason}` alone).
- **Turn off on a skill's form loses nothing that was typed.** A refused one went back to the list; the form now stays and
  shows the server's reason above its fields, and scrolls to it, as it now does for a refused save that names no field. An
  accepted one dropped unsaved edits, so the button is now off while the form holds them, as Share is, under the same
  words to save first (`skillMoveUnsaved`).

  Host opt-in: none.
- **A row's button keeps your place in the list.** Pausing, resuming or deleting a routine, turning a skill or a
  connector on from its row, and signing out of a connector from its row drew the list from the top and moved focus to the
  bar. The list now stays where it is scrolled to, with focus on that row. After a delete, focus goes to the next row,
  else the one before, else New routine. A delete answered after you moved elsewhere leaves focus where you put it.

  Host opt-in: none.
- **A connector write answered after you left its screen is no longer dropped.** A refusal was not shown, and the list
  could miss an accepted write until it was read again. A refusal is now in the status line, naming the connector, the
  list is read again where it shows, and no other screen is replaced. A preset's token is still sent once its connector
  is saved, and the blank popup of Save and connect closes when the form is left.

  Host opt-in: none. To translate or reword the named refusal, set `connectorRefusedElsewhere` (tokens `{name}` and
  `{reason}`).
- **`<ag-ui-agents>` asks for its directory once when its class is defined after its tag.** An element already on the
  page when `defineAgents()` ran, or one written as markup into a page that had run it, asked twice.

  Host opt-in: none.
- **An `<ag-ui-inbox>` opened while off the page is placed as one opened on it.** Its `open` set before it was attached
  left the popover unshifted, so a badge near a viewport edge drew it past that edge, until the window was resized.

  Host opt-in: none.
- **The mark of a failed run sits level with the first line of its words.** It sat about 8px above it, beside the empty
  space over the first paragraph. The mark moved down and the words did not. Its box is now one line tall, so the mark
  stays centred in a larger host font, line height or `--ag-ui-glyph-size`.

  Host opt-in: none. A host that pushed the mark down with a margin of its own on `::part(message-failed-icon)` should
  drop it.

## [0.85.0] — 2026-12-31

### Added

- **The chat says when it is waiting for the person.** `asking` is true, and `data-asking` is on the element, while an
  approval, a question or a confirmation is open. A sub-agent's open question is not counted. `running` and
  `data-running` stay on meanwhile, as before.

  Host opt-in: none. To mark the wait in your own page, style on `ag-ui-chat[data-asking]`.
- **The notices of an A2UI surface can be translated.** `registerA2ui`'s `strings` takes `noticeCatalog`,
  `noticeComponent`, `noticeCycle` and `noticeUnsent` beside the words of the save control:
  [The words of an A2UI surface](https://artui.github.io/agents-web-components/i18n/#the-words-of-an-a2ui-surface).
  `<ag-ui-widget>` takes all of them but `noticeUnsent` in its own `strings`, which are keys of `WidgetStrings`.

  Host opt-in: pass them in `strings`, to `registerA2ui` and to a widget or a list of widgets. Without them the
  notices are in English, as before.
- **A collapsed chat says that it waits for you.** The round launcher and the sidebar's rail show a still dot; the bottom
  bar and the sheet's strip show it with *Waiting for you*, in place of their moving mark. A screen reader hears the
  words as the button's description. Before, a chat that waited behind its launcher looked idle, and behind its bar
  looked busy.

  Host opt-in: none. **A translated host adds one string**: `chatWaiting`. The new parts are `launcher-waiting`, on the
  launcher, the rail and the bar, and `sheet-strip-waiting`; `launcher-waiting-mark` and `sheet-strip-waiting-mark` are
  the boxes that place them. If your page draws its own mark over the launcher from
  `data-asking`, there are now two:
  [A collapsed chat that waits for you](https://artui.github.io/agents-web-components/header-and-panel/#a-collapsed-chat-that-waits-for-you).

- **More states have a part of their own**, so that a page's `::part()` rule can change how each is drawn:
  `tool-card-icon-<status>` and `tool-group-icon-<state>` for the mark of a tool card and of a step group,
  `tool-group-held` for a group whose approved calls wait for another group's, `attachment-chip-error` and
  `attachment-chip-size-error` for a file that did not upload and its reason, and `a2ui-notice-unsent` for the line of
  a press that was not sent.

  Host opt-in: none. Each stands beside the part the element had, so a rule you have still applies, but for one: a
  group that is only held has `tool-group-held` where it had `tool-group-running`.

### Changed

- **An approval you gave says that it waits for the others.** One request carries every answer, so with three approvals
  open the first one approved read *running...* and its spinner turned while nothing ran. It now reads *waiting for the
  others*, and its mark is a closed ring that stands still, until the last is answered. The step group counts only the
  ones you have not answered.

  Host opt-in: none. **A translated host adds one string**: `toolHeld`. The `classic` and `code` themes write it on the
  card, and the others say it to a screen reader, as they do every status. Such a card has the attribute `data-held` and
  the parts `tool-card-held` and `tool-card-status-held`, where it had `tool-card-pending` and
  `tool-card-status-pending`; its `data-status` is `pending` as before.
- **A card with an open question or confirmation reads *waiting for you*, in every tool display mode.** It read
  *running...* beside a turning spinner. Its mark, its words and its parts are now those of a card with an open
  approval.

  Host opt-in: none, but **a `::part()` rule may move**: while the prompt is open the card has the parts
  `tool-card-deferred` and `tool-card-status-deferred` in place of `tool-card-pending` and `tool-card-status-pending`.
  Its `data-status` is `pending` and `data-asking` is on it, as before.
- **An answered approval keeps the decision and drops the controls.** Its disabled buttons stayed on the card. *approved
  by you* or *declined by you* now stands in their place. Answered from the keyboard, the card keeps the focus, so Tab
  goes on to the next approval; it used to fall to the page.

  Host opt-in: none, but **a rule or a test that looks for the disabled buttons finds none**. The new part is
  `approval-decision`. Gone from an answered card are `approval-actions`, `approval-button` with `approval-approve` and
  `approval-deny`, `approval-modes`, `approval-error`, and `approval-always` unless it was ticked and the call approved.
  `data-resolved` on the card is as before.

### Fixed

- **A button on an A2UI surface no longer looks usable while the chat is busy.** A press during a run did nothing and said
  nothing. The buttons that send an action are now disabled while the chat runs or waits for the person, and work again
  once the run has settled. The keyboard's focus returns to the button pressed. A press that the chat refuses all the same
  is said under the surface.

  Host opt-in: none for the basic components. **A component of your own that sends an action** should draw its control
  disabled while `scope.gate(action, apply)` passes `false`, which it now does in a chat as well as in a saved widget. One
  that does not sends nothing while the chat is busy, and the surface says so.
- **The bubble of a press on an A2UI surface no longer shows the action's JSON.** It says the action's `userMessage`, else
  the button's label, else the action's name in words, live and after a reload, and so do the conversation's title and
  preview and the prompt of *Make this a routine*. The title and preview here are the ones the element derives: with
  `data-threads-url`, the list shows the title and preview your server sends. What is posted, what is stored and the
  text in `ag-ui-submit` are unchanged.

  Host opt-in: none. For the label of a component of your own to be read, mark its control `data-a2ui-control`.
- **A question you stopped is not answered with an empty text.** Stop while an `ask_user` question was open settled its
  card as done, and told the agent in the next request that the answer was `""`. The card now reads *not finished*, the
  agent is told that the call did not finish, and a reload shows the same. An answer given just before the Stop is kept.

  Host opt-in: none. An `askUserRenderer` that resolves with `""` once its signal has fired is a stopped question too;
  one that resolves with `""` before that is still an answer.
- **Answering a second question no longer clears what you picked in the first.** Two questions with as many options and
  as long a text shared one radio group.

  Host opt-in: none. The `name` of the radio inputs is now `question-` and a number.
- **A file in the composer is sent, or stays in the tray with a line that says why.** One line under the tray, the new
  part `attachment-note`, goes away when it is no longer true, and is announced when a file or a press of Send brings it
  up. During a run it says that files stay for now, since only text is queued (`filesWaitForRun`). After Send or Enter
  with no text it says to wait for the upload (`filesStillUploading`), or that no file uploaded (`filesNotUploaded`).
  Those presses did nothing before.

  Host opt-in: none. Translate the three new strings, and style `::part(attachment-note)` if you draw the tray your own way.
- **A file that did not upload is no longer dropped by the next message.** It stays in the tray as failed. The tray also
  keeps its files where it used to be emptied without a word: a new chat, another thread, `reload()`, Retry, a move of the
  element in the page (an unfinished upload starts again), and a file handed to `attachFile()` when the tray's code did
  not load. The files of a waiting message come back to the tray when it is stopped, taken back, or left with its thread,
  as do those of a message from the composer that no run started for, such as one a `submit` listener stopped. The tray
  is emptied when `user-key` changes from one user to another or to none, and by a connect that finds no uploads
  configured; a first `user-key` on an anonymous chat keeps the files.

  Host opt-in: none. **A page that relied on `newChat()` to empty the tray** no longer gets that.
- **A tray of many files scrolls.** It is at most 30% of the panel's height, so that the composer stays in the panel.

  Host opt-in: none. If you draw the tray your own way, `::part(attachment-tray)` takes another `max-height`.
- **Retry is offered only for an upload that can pass.** A file that is too large, of a type not allowed, or refused by the
  server with `400`, `410`, `413`, `415` or `422` offers only Remove. `ag-ui-attachments` is now also dispatched when
  Retry starts an upload, when a message's files come back to the tray and when a new user empties it, and once rather
  than twice when an upload is removed.

  Host opt-in: none. An error from an `uploadHandler` of your own can always be retried, as before.
- **The note about a file still uploading stands under the message it is about**, not above it, and is announced. Its
  words changed, to stay true once the upload is done: *Not in this message: files that were still uploading (1).*

  Host opt-in: none. If you translate `attachmentsStillUploading`, check that yours still reads true later.
- **Messages that wait say so on screen.** The row over the composer starts with *Waiting to send* (`queued`), in the new
  part `queued-label`. In the page placement the row lines up with the composer.

  Host opt-in: none.
- **A skill the server resolves goes through the composer's queue.** Picked during a run it did nothing; it now waits its
  turn. Picked with files ready, it takes them along.

  Host opt-in: none.
- **The upload bar moves at `--ag-ui-motion`.** It was drawn anew at each step, so it jumped. It is
  also 48px wide, which leaves the file's name in view, and a long failure message wraps inside its chip, which keeps the
  name and the buttons in view at 240px.

  Host opt-in: none.

## [0.84.0] — 2026-12-31

### Added

- **Saving a widget shows that it is working.** *Checking what can be saved...* and *Saving. This can take up to a
  minute.* were still text. Each now has a small spinner turning before it, and so has *Save*, which keeps its width, its
  words, the focus and its full colour while it takes no second press. *Checking* comes only once the check has taken
  300 ms, so a fast server's answer no longer flashes it. A connector's sign-in turns the same spinner. Under reduced
  motion it stands still, and under forced colours it keeps the gap that shows it is one.

  Host opt-in: none, and no new strings. The spinner has the part `spinner` in every element that draws one, and the
  sign-in's keeps `connector-spinner` beside it. `--ag-ui-spinner-size` sets its size, and `0px`, with the unit, leaves
  the words alone; `--ag-ui-tool-spin-duration` sets its speed:
  [The spinner](https://artui.github.io/agents-web-components/theming/#the-spinner). If a `::part(a2ui-save-submit)`
  rule of yours sets the inline padding, leave 16px of it for the spinner, which stands there.
- **One token for how faint a disabled control is, `--ag-ui-disabled-opacity`.** It is read by the chat, the editors, the
  connectors, the inbox and a saved widget.

  Host opt-in: none, but **some disabled controls are fainter**: the attach and voice buttons, a question's field and
  the buttons of the approval, confirmation and question cards, a sub-agent's and a tool group's *Stop*, the inputs of a
  surface, the fields of the save form and the buttons of the inbox and of a saved widget were drawn at 0.6, and are now
  at 0.5 as Send and the editors were. `--ag-ui-disabled-opacity: 0.6` gives them the old look, and Send and the
  editors with them.
- **`<ag-ui-agents>` says when it could not read its directory or its inbox.** A read that failed was dropped, and
  `refresh()` returned with no event, so a page could not tell it from an empty list. It now fires
  `ag-ui-agents-error` (`AGENTS_ERROR_EVENT`, detail `{ during, status }`): for each failed read of the directory, and
  for the inbox once for an outage and again when its status changes. `inboxState` is `off` with
  no `data-inbox-url`, and otherwise `loading`, `read` or `failed`.
  A polled inbox and a streamed one (`data-inbox-transport="stream"`) both say so: a stream that is refused or
  cannot be reached has failed, and one the server ends, or a proxy cuts after a list came, only if it cannot be reopened. After a failure a stream asks for the whole list,
  with no `Last-Event-ID`. `refresh()` reads the inbox again too, which is one more conditional `GET` where you call it,
  and one that fails while the stream is open reopens the stream for the whole list.

  Host opt-in: listen for the event to tell the person, or to send them to sign in on a `401`. Nothing on the page
  changes without it:
  [Several agents under one provider](https://artui.github.io/agents-web-components/agents/#several-agents-under-one-provider).
- **A run that has been silent for 30 seconds says *Still working*.** The words stand beside the dots at the foot of the
  answer, with the part `pending-quiet`, and go at the next event. A connection that hung showed the dots alone for as
  long as it hung. A tool call that hangs, or reasoning that stopped arriving, showed only its own movement: after the
  30 seconds the dots and the words stand under it too, also for a tool of your page that runs that long. Not under a
  card that says *Finishing its last step*. To end such a run instead, set `data-stall-seconds`, as before.

  Host opt-in: none. **A translated host adds one string**: `stillWorking`. A loader of your own in the `pending` slot
  replaces the line along with the dots, so it is not shown there.
- **`AgUiClientHandlers.onStreamEvent`, called for every event of a run's stream with its type.** It is for a host that
  drives `AgUiClient` itself: a call's streaming arguments reach no other handler.

  Host opt-in: none. The handler is optional, and a table without it works as before. `onRunStart` is now passed
  `joined`, true where the request is for a run that had started before it; a table that takes no argument is unchanged.
- **A run that uses all its rounds of page tools says so, and offers to continue.** After 10 rounds, or
  `data-max-tool-rounds`, it ended as if it had answered: the last card said done, no answer came, and a screen reader
  heard *Assistant answered*. A notice now says *The agent stopped at its limit of 10 steps*, with a *Continue* button
  that starts the next run from the results already there, so no call runs again. It goes when any run starts. If
  the run it starts fails, *Continue* stands under the failure and goes on from all the results there are by then. While
  *Continue* is offered, either way, no answer has *Retry*, which would run every page tool again.

  A reload in the same tab, or a switch of thread and back, brings *Continue* back either way, if the history still ends
  at that turn. For this the chat keeps the last round's results in `sessionStorage`: a server's store was never sent
  them. They go when a run starts, on Stop, with the thread, and when `user-key` changes. A request refused before its
  run started leaves them, as does a page loaded again before the server answered. In another tab (unless duplicated
  from this one) or on another device, and with `data-threads-cache="false"`, there is no *Continue* after a reload,
  and with a server's store the last round's calls come back as not finished. **A conversation store of your own**
  that extends `SessionStorageStore` or `MemoryStore` inherits `saveContinue`, so it keeps the last round's tool
  results in the browser with nothing added. If yours changes what `saveMessages` keeps, to redact or encrypt it,
  override `saveContinue` too; an empty method turns it off. A store that only implements the interface has it once it
  adds the optional `loadContinue(threadId)` and `saveContinue(threadId, record)`, and forgets the record in
  `clear(threadId)`; without them it works as before. The new type is `ContinueRecord`: [Continue after a
  reload](https://artui.github.io/agents-web-components/concepts/#continue-after-a-reload).

  Host opt-in: none, but **`ag-ui-run-finished` has a new `outcome`, `"round-limit"`**, for a run that read
  `"completed"` before. If you act only on `"completed"`, decide what this one means to you. In TypeScript an exhaustive
  `switch` over `RunFinishedDetail["outcome"]` needs a case for it. **A translated host adds two strings**:
  `roundLimitReached`, which takes `{n}`, and `continueRun`. The parts are `run-notice-round-limit` and
  `run-notice-continue`, and `run-error-continue` for the button under a failure. A host that drives `AgUiClient` itself
  can add the optional handler `onRoundLimit(limit)`, and goes on with `resume()`; after a failure it calls
  `truncateToLastResult()` first, which drops the half-written answer and keeps every result:
  [A run that meets the round limit](https://artui.github.io/agents-web-components/concepts/#a-run-that-meets-the-round-limit).

### Fixed

- **An approval given in the last round a run may take is sent.** The answer was dropped at the limit and the approved
  call was shown as not finished. Answers to an approval or a question now go out whatever `data-max-tool-rounds` says.

  Host opt-in: nothing to turn it on. **A host that answers approvals in code, without a person, has something to do, as
  the limit does not hold it**: with such an `approvalRenderer` on `<ag-ui-chat>` (`async () => true`, for one), or such
  a `resolveInterrupts` on `AgUiClient`, a run goes on for as long as each round ends in an answered approval. Count the
  answers there yourself.
- **Something at the foot of the answer moves for as long as a run goes on.** The dots left at the first word of an answer
  and came back only after a tool's result, so an agent that wrote a sentence and then a long tool call looked finished
  until the call was complete. The same happened after a skill was loaded and after the reasoning ended. The dots now
  show whenever the run is going and nothing at the foot of the answer moves, reasoning that starts again at the top of
  the answer included. They stay below an activity, a notice or a card drawn while they show, and are gone while a
  confirmation waits for you.

  Host opt-in: none.
- **Copy, the rating and Retry come under an answer once its run is over.** A sentence the agent wrote before a tool
  call got its row at once, with a Retry that did nothing while the run went on. The rows of a run's answers now come
  together when it ends, however it ends, with Retry on the last. A run that waits for an approval is still going. After
  a reload, a run that goes on keeps the rows of its turn back in the same way. Earlier turns keep theirs,
  with Retry hidden until the run ends. A keyboard that was on one is moved to the composer as the run starts.

  Host opt-in: none, but **a script or a test that looked for `message-actions` during a run finds it later**: wait for
  `ag-ui-run-finished`, by which time every row is there. Your own `messageActions` buttons share the row and come with
  it, and the hook is called then, still once for each answer:
  [Message actions](https://artui.github.io/agents-web-components/messages/#message-actions-copy-retry-feedback).
- **The inbox no longer says *Nothing needs you* before it was read, or when it could not be.** `<ag-ui-inbox>` showed
  its empty text while the first read was out, and for good when the server answered 500, so an approval could be
  missed. It now says that it is checking, or that it could not check, with a *Try again* button. Rows already on
  screen stay, under a line saying they may be out of date. A closed badge says the same as its accessible name, and
  shows *!* when the read failed with no rows.

  Host opt-in: none. **A translated host adds four strings** to the inbox's `strings`: `loading`, `failed`, `stale` and
  `retry`. The slots `loading` and `failed` take your own content, as `empty` does; the new parts are `loading`,
  `failed`, `stale` and `retry-button`. **`data-empty` is now set only when the inbox was read and is empty**, so a style
  or script that took it for "no rows" reads `data-count="0"`. A `provider` object of your own is taken as read, as
  before; give it `inboxState` and `refresh()` to have these states. An inbox with no provider, or one with no
  `data-inbox-url`, has nothing to read and says none of this, *Nothing needs you* included.
- **A row answered in the inbox says what was decided.** It stayed dimmed with no words until the next read. It reads
  *Approved* or *Denied* from the press until it leaves, or *No longer waiting for an answer* when someone else answered
  first. A conversation that stops on another approval before its row left can be answered again; its buttons stayed off.

  Host opt-in: none. **A translated host adds three strings**: `approved`, `denied` and `answeredElsewhere`. The new
  part is `decision`.
- **`<ag-ui-agents>` no longer loses its inbox to a reconnect, a new URL or a `getHeaders` that throws.** Moved in the
  page while a read was out, it was told *unchanged* from then on and had no rows. A new `data-inbox-url` kept the last
  one's rows until it answered, and asked with their ETag. A `getHeaders` that threw ended the polling, or the stream.

  Host opt-in: none.
- **Under forced colours the save form's *Save* looks like the main button it is.** It was drawn as *Close* is. It is
  now `HighlightText` on `Highlight`, turned round under the pointer, and its spinner keeps its gap there.

  Host opt-in: none.
- **With `data-detach-runs`, a message sent right after Stop no longer brings the stopped run back.** The server takes
  some seconds to end a run, and refuses a new message until it has. The chat then joined the run it had just stopped:
  the *Stopped* note went, the answer was drawn again with more in it, and the message sat in the queue. The message now
  stays where it was sent, under the note, and is sent again until the server takes it. Stop ends that wait. If the
  server has not let go after 30 seconds, the chat joins the run as before. Leaving the thread meanwhile puts the text
  back in the composer when the thread is read from `data-threads-url`, whose server never got it. Its attached files do
  not come back, and a full page load during the wait loses the message there, as it loses a queued one.

  Host opt-in: none for the element. A page that drives `AgUiClient` itself passes `stopping`, which says whether it
  asked the server to stop a run, and can read the message that waits from `client.waiting`; without `stopping` nothing
  changes:
  [A message sent right after Stop](https://artui.github.io/agents-web-components/concepts/#a-message-sent-right-after-stop).
- **Stop answers at once while a page tool is still finishing.** A handler cannot be interrupted, so the run ends only
  when it returns, and until then the button read *Stop* and the card spun. At the press the button now reads
  *Stopping* to a screen reader and as its tooltip, shows a spinner and cannot be pressed again, and the card, or its
  folded row, says *Finishing its last step*. A run with no page tool running stops as before.

  Host opt-in: none. **A translated host adds two strings**: `stopping` and `toolStopping`. The new part is
  `tool-card-stopping`.
- **A panel your page sizes to the whole window stays on the screen when a phone is turned.** If the page was busy as the
  window changed, a corner or docked panel sized that way could end up 24px above and to the left of the screen, with
  its header half out of reach, until the next resize. It is now placed again whenever the phone layout comes or goes,
  also when `data-small-viewport` or `data-small-viewport-breakpoint` changes. On narrowing nothing looked wrong, but an
  inline `--ag-ui-inset` was left behind.

  Host opt-in: none.

## [0.83.0] — 2026-12-30

### Added

- **The routines list says when a last run failed.** It read *Finished* however the run ended. It now reads *Failed*,
  *Cancelled*, *Timed out* or *Waiting for an answer*, in the row and in the line announced when a *Run now* ends. A
  failed one is drawn in the danger colour too, and has the part `routine-last-failed`. A row that waits changes when
  the list is next loaded, not while it is open.

  Host opt-in: none on the page, but the server has to say how a run ended: django-ag-ui 0.139.0 or later, with a queue
  that has an `outcome` method. Without both, a run that ended reads *Finished* as before. **A translated host adds four
  strings**: `routineLastFailed`, `routineLastCancelled`, `routineLastTimedOut` and `routineLastWaiting`. A server of
  your own sends the optional `outcome` on a finished run:
  [Run now and the firings](https://artui.github.io/agents-web-components/contract/routines/#pause-run-now-and-the-firings).
- **A refused routine says why under the field at fault, in your words if you have some.** The message always stood above
  the form, in the server's words. It now stands under the name, the prompt, the schedule, the timezone or the tools,
  and that field takes focus; a refusal about no one field stays above the form. A refused text field is marked with
  the part `routine-input-invalid` and `aria-invalid`, and described by the message, which has the part
  `routine-field-error`.

  Host opt-in: none for the place, with django-ag-ui 0.139.0 or later; an older server's message stays above the form.
  **To word a refusal yourself, add a string for its code**: `routineRefused:<code>` in `strings` or `data-strings`,
  on `<ag-ui-chat>` and on `<ag-ui-routines>`, such as
  `"routineRefused:name_too_long": "Keep the name to {limit} characters."`. The component ships no text for any code,
  so one you do not word shows the server's own message:
  [A refusal and its field](https://artui.github.io/agents-web-components/contract/routines/#a-refusal-and-its-field).
- **A connector its host says may not be used gives the reason in its row and on its screen.** The row reads *Cannot be
  used*, before off, sign-in and unreachable, with the host's text under it; it and the connector's screen offer no
  *Connect*, *Test again* or *Turn on*, and *Remove*, *Turn off* and *Sign out* stay. A read-only row does the same. The
  reason is set as text and wraps. A test or a *Turn on* refused with a reason the list had not carried yet shows it too,
  and *Sign out* keeps it on the screen.

  Host opt-in: none in the page. It needs django-ag-ui 0.140.0, whose policy gives the reason in
  `unavailable_reason(request, connector)`; an older server sends none and nothing changes. New string:
  `connectorCannotBeUsed`. The reason is in the existing part `connector-reason`, and the row's `data-status` is
  `unavailable`. `ConnectorEntry` and `ReadOnlyConnector` each have a new required `unavailableReason`, `null` when
  there is none, so a TypeScript host that builds either as a literal has to add it.

### Fixed

- **Always allow renews one that had ended, and a save made for another reason no longer does.** django-ag-ui ends a
  tool's always allow when the server that called it read-only no longer does, and keeps the choice stored. Ticking
  *Always allow* on the tool's approval card saved it and renewed nothing, so the card came back on every call. The
  tools screen started the row on *Always allow*, so saving another change renewed it without anyone choosing to. The
  card now marks the ticked tool `newAlwaysAllow: true`; the row starts on *Ask* when the test answers
  `alwaysAllowed: false`, and choosing *Always allow* there sends the same mark.

  Host opt-in: none. It needs django-ag-ui 0.139.0; an older server ignores the key and saves the tick as before. A
  custom `request` or proxy that validates the body of the editor's `PUT` has a new optional key on a tool to let
  through.

- **Connect finishes as soon as the sign-in does, even when the browser cut the popup off.** A page or a provider that
  sends `Cross-Origin-Opener-Policy` cuts the popup from the connectors panel, whose callback then cannot post to it, so
  the panel went on waiting until the person clicked back into the page. While it waits it now also listens on
  `new BroadcastChannel("ag_ui.connector_authorized")`. Any script of the page's origin can post there, so the panel
  reads the list again and completes only once the server says the connector is signed in.

  Host opt-in: none. It needs django-ag-ui 0.136.0, which sends it, and a callback on the page's own origin. With an
  older server, a callback on another origin, or a `BroadcastChannel` that is missing or refused, the panel completes
  when the page regains focus, as before.

- **A Connect after a sign-out elsewhere completes by the list.** A person who signed out in another tab could be asked to
  *Sign in again*, and after the list said that they were not signed in, a Connect whose popup was cut off went by a test
  of the connector: it ended on a screen that still offered Connect, and an older server could take it for signed in
  before it was. Host opt-in: none.

### Documentation

- **The connectors contract gives both meanings of `needs_sign_in`.** The server holds a sign-in it can no longer read or
  refresh, or it holds no credential for the caller on a connector whose credential is not shared, which django-ag-ui
  answers from 0.136.0. A person who never signed in reads *Needs authorization* in the panel, as before. Host opt-in: none.

## [0.82.0] — 2026-12-29

### Changed

- **The `ledger` theme is square and in monospace capitals throughout.** Only its confirm card was; its other buttons
  were rounded and in normal letters. A `ledger` host will notice:

  - Every text button has 2px corners and 11px semi-bold monospace capitals, those of a generated card, *Save as a
    widget* and an MCP App's *Exit* included. The capitals come from the stylesheet, so the strings have not changed. A
    label is wider for it: a long one wraps inside its card, and a footer's buttons may take a second line.
  - An approval and a question look as the confirm card did: a line in the text colour, a 3px edge in the accent, 2px
    corners. The line turns grey once the card is answered.
  - Days, tool permissions, choice chips, files, tool cards and fields have 2px corners. Days, tool permissions and
    choice chips are in monospace, in normal letters. Fields have a darker line, also the ones of the drawer.
  - A label (a skill's scope, a connector's tag, *Destructive*) is written in monospace capitals, with no fill.

  Host opt-in: none. Every token, part, slot and string keeps its name, and a `::part()` rule still wins.
  `--ag-ui-control-radius` now also sets the corner of the days, tool permissions and choice chips, and `--ag-ui-radius`
  still rounds *New chat*, *Connect*, *Exit* and the drawer's filter. The type tokens a host sets still size the text of
  the buttons, and `--ag-ui-border` still colours the line of a field. The buttons are now in `--ag-ui-code-font`, not in
  `--ag-ui-font`, and the line of the approval and question cards is `--ag-ui-fg`, no longer `--ag-ui-accent`. A page
  that wants normal letters back on a button sets `text-transform: none` on its part:
  [Themes](https://artui.github.io/agents-web-components/theming/#themes).

- **On a touch screen every button with words on it, every day and every tool permission is 44px tall.** They were 24px
  to 36px, or as tall as their words, in the chat and its editors, the inbox, the thread list and an answer. It holds
  under every theme, the default one included. What a host will notice on a phone:

  - Cards, footers and rows of buttons are taller, and the buttons of a delegated task or a connector may take a second
    line. The text, the space between the buttons and the labels stay as they were. With a mouse nothing changes.
  - `--ag-ui-control-size-sm`, `--ag-ui-control-size-md` and `--ag-ui-control-size-lg` are 44px by default there. A page
    that sets one keeps its own value, on touch too.
  - **That now goes for a saved widget and an A2UI surface as well.** Their buttons and choice chips were 44px on touch
    whatever the tokens said, so a page that sets a smaller size gets smaller ones there than before.

  Host opt-in: none. To keep a size for a mouse only, set the token inside `@media (pointer: fine)`:
  [Control sizes](https://artui.github.io/agents-web-components/theming/#control-sizes).

- **`ag-ui-link` also fires for the links in a drawn surface and in a saved widget, and for `openUrl`.** Only a link in
  an answer fired it, so a single-page app could not open its own pages in place from an A2UI surface in the chat, an
  `<ag-ui-widget>` or a card of `<ag-ui-widgets>`, and could not catch a button's `openUrl` at all. Each now fires the
  same cancelable event once, with a `messageId` of `null`; `openUrl` fires it after its checks, so a refused URL never
  reaches the host. `preventDefault()` keeps the tab from opening, and without a listener each opens as before:
  [Links in an answer](https://artui.github.io/agents-web-components/messages/#links-in-an-answer).

  Host opt-in: none to get it, but **a page that already listens for `ag-ui-link` now receives these too**. A listener
  that calls `preventDefault()` on every event stops these links and buttons from opening anything, so have it cancel
  only the URLs it opens itself. A click listener of your own that finds these links in `composedPath()` can go,
  except for a link inside your own component's shadow root, which fires no `ag-ui-link`. The type of `LinkDetail` is
  the same: its `messageId` could already be `null`.

- **A link with a `download` attribute, and a click already cancelled before it reaches the element, no longer fire
  `ag-ui-link`.** Neither is about to open a page. An answer's markdown draws no such link.

  Host opt-in: none, unless a capturing click listener of yours cancels clicks on an answer's links and you still
  expected the event.

### Fixed

- **A message of very many escaped backticks no longer holds the page.** A backslash and three backticks, repeated to
  256 KB, took 14.5 seconds to draw: the parser looked for the end of a code span from each, over the rest of the
  message, and did so once more where the message had emphasis. That work now counts towards the limit on what a message
  may take to read, so such a message is drawn as typed, within a second. Host opt-in: none.
- **A chat moved on the page during a run can send again.** A page that removed the chat and put it back in one step, as
  a framework does when it moves an element, left it showing *Stop* for a run that was over for it, and a new message
  could not be sent. A `stop()` still waiting at the move now resolves too. With `data-detach-runs`, the run the chat
  joins again still shows as running. Host opt-in: none.
- **With `data-detach-runs`, a failed run shows its error once.** A message sent just after a run ended in an error could
  join that run again while the server still held the thread, and draw the same error a second time. The message now
  waits a moment and is sent again, as after a run that finished. Host opt-in: none.
- **On a right-to-left page the `ledger` theme draws its accent edge and the line of the reader's message where the text
  starts.** Both stayed on the left, and the mark before the title touched it. Host opt-in: none.
- **On a touch screen a code block shows its *Copy* button.** It appeared on hover or keyboard focus only, so a reader
  had to tap the block to find it. With a mouse nothing changes. Host opt-in: none.

- **An answer that was just streamed has its message id, its date and its degraded mark.** After a stream,
  `<ag-ui-answer>`'s `messageId` and `generatedAt` were `null`, `degraded` was `false`, and `renderMessageFooter` got no
  `id`, until the answer was loaded again. `messageId` and the footer's `id` are now the id the stream announced, which
  is the one a later load gives. `generatedAt` and `degraded` come from the stored answer, which the element reads once
  the stream's response has closed. It takes that answer's `can_regenerate` too, so a reader who may not regenerate a
  shared answer they have just written sees *Regenerate* hide then, rather than after a press is refused:
  [After a stream](https://artui.github.io/agents-web-components/answer/#after-a-stream).

  Host opt-in: none, but each streamed answer now costs one more GET of the stored answer, and a page that shows the
  date listens for the new event `ag-ui-answer-stored` (`ANSWER_STORED_EVENT`). It fires after `ag-ui-answer-done` or
  `ag-ui-answer-regenerated`, which keep their moment and their detail, and only when the date and the mark were read.
  An answer that another tab or reader started, and this element followed, usually keeps an empty date, since the
  server still calls it running at that moment. A host that took a `null` `messageId`, or a footer with no `id`, to mean
  that the answer was streamed reads the footer's `restored` instead. `messageId` is also set while the answer is
  written, and is `null` again if the stream fails.

## [0.81.0] — 2026-12-28

### Changed

- **`<ag-ui-skills>` drafts a skill in a new conversation.** *Draft one with the agent* sent `/create-skill` into
  whatever conversation the bound chat had open, which a reader on the skills page may not see. It now starts a new
  one first, as *New chat* does: a run in flight stops, unless `data-detach-runs` leaves it to the server, and text
  typed in the composer stays. Drafting moves the focus to the chat's composer, unless the chat is collapsed, and a
  second press does nothing until that draft ends. Leaving the draft ends it here too, once a browser tool it is running
  has returned. The chat's own skill editor still drafts in the open conversation:
  [The skills element](https://artui.github.io/agents-web-components/editors/#the-skills-element).

  Host opt-in: none for the new conversation. The new cancelable event `ag-ui-skill-draft` (`SKILL_DRAFT_EVENT`)
  fires before it; a host that wants the draft in the open conversation, or on another page, calls `preventDefault()`
  and does the step itself. TypeScript that sets `chat` to an object of its own rather than an `<ag-ui-chat>` needs
  `newChat` on it.

- **The `classic`, `code`, `soft` and `ledger` themes draw labels, buttons and chosen states by the default theme's
  rules.** A label could be taken for a button there, *Delete* had four looks, and an open *Steer* or a pressed thumb
  was hard to tell. Each theme keeps its colours, corners and lettering. In these four themes a host will notice:

  - A label (a skill's scope, a connector's tag, *Destructive*) is a tint with no line. A scope's text is a little
    darker, so that it can be read on a row under the pointer.
  - A button that takes something away is a red outline, and is filled red only in the question that confirms it.
    *Cancel* and the other second buttons of a footer or a question have a hairline; the actions repeated on every row
    still have none.
  - An open *Steer* has a grey fill with a plain *Answer* beside it, and *Send* is filled. A pressed thumb has a tinted
    fill behind its icon. The button that agrees to share or move a skill is filled.
  - Checkboxes and radios take the accent. *Connect* and *New chat* are in the text colour, no longer in the accent. The
    dashes of a queued message are in the colour of its muted text.
  - A button under the pointer gets a soft wash, where it got an accent outline or did not change.

  In every theme, the default one included:

  - A day, a tool permission and a choice chip get that wash under the pointer.
  - The marked row of the `/` and `@` menus has a 3px accent bar on the edge its text starts at: the left one, or the
    right one under `dir="rtl"`. Its text does not move.
  - `density="compact"` no longer changes the corner of a queued message, only the bubbles'.

  `--ag-ui-control-radius` now sets the corner of the buttons in these four themes too, where it had no effect:
  [Control sizes](https://artui.github.io/agents-web-components/theming/#control-sizes).

  Host opt-in: none. Every token, part, slot and string keeps its name, and a page's own token or `::part()` rule still
  wins. A page that set `--ag-ui-control-radius` under one of the four themes will see it take effect. A page that
  coloured *New chat* or *Connect* there through `--ag-ui-accent` sets `color` on `::part(drawer-new)` and
  `::part(connector-connect-button)` instead. A page can set `accent-color` on `ag-ui-chat` for the transcript's
  checkboxes.

- **The `soft` theme is round and tinted throughout.** Its confirm card was tinted with pill buttons, while its approval
  and question cards had an accent outline and square ones. A `soft` host will notice:

  - Every text button is a full pill, those of a generated card and *Save as a widget* included, and *Ask* and *Always
    allow* form one pill. A label that wraps to several lines keeps a 22px corner, which does not cut its words.
  - The approval and question cards look as the confirm card did: a tinted fill, a light line, 18px corners and 16px
    padding, with no accent outline. The question an editor asks before a write is tinted, with 14px corners.
  - Text fields have 12px corners, the drawer's rename field and filter included. The filter, *New chat*
    and *Connect* still follow a host's `--ag-ui-radius`.
  - A label is a tag with 7px corners, no longer a pill, and a skill's scope is in the accent's ink. A file is tinted.

  Host opt-in: none. Every token, part, slot and string keeps its name, and a page's own token or `::part()` rule still
  wins. `--ag-ui-control-radius` under `soft` now also sets the corner of the confirm card's buttons and of *Ask* and
  *Always allow*, where it had no effect: `8px` brings back square buttons. The fill of the approval and question cards
  is `--ag-ui-tint`, no longer `--ag-ui-bg`, and their line `--ag-ui-border`, no longer `--ag-ui-accent`.

- **The `code` theme has a look of its own, with small corners and labels in brackets.** It had the round corners of
  `classic`, and its question cards looked as if they had the focus. A host of `code` will notice:

  - The corners are 3px on every button, icon buttons and *Send* included, and on days, tool permissions, chips, fields,
    tool cards and the message box. The panel, the message bubbles and the launcher keep theirs.
  - An approval, a confirmation and a question have a grey line, with a 3px edge in the accent where their text starts.
    The whole line was the accent. The edge turns grey once the card is answered.
  - A label is written in brackets, `[Company]`, with no fill. The brackets are drawn by the stylesheet, so its text and
    what a screen reader says have not changed.
  - A red fill, as on the *Delete* that confirms and the launcher's badge, is `#ff7b72` with dark text, the red the theme
    already wrote in. It was `#b91c1c` with white text.

  Host opt-in: none. Every token, part, slot and string keeps its name. `--ag-ui-control-radius`,
  `--ag-ui-composer-radius`, `--ag-ui-msg-radius`, `--ag-ui-radius`, `--ag-ui-danger` and `--ag-ui-accent` still set what
  they set, the text on a host's own `--ag-ui-danger` is the colour it was, and a `::part()` rule still wins. A page that wants a
  round *Send* back sets `border-radius` on `::part(send)`. A page that gives a label a fill through its part sees the
  brackets inside it, with no space at the sides unless it sets `padding` too:
  [Themes](https://artui.github.io/agents-web-components/theming/#themes).

- **The `classic` theme has one corner, and its question cards no longer look focused.** It mixed round and square
  corners, and drew the accent all round a card that asks, as a focus ring is drawn. A `classic` host will notice:

  - Buttons, the days of a routine, a connector tool's permission, choice chips, attached files and the field that
    renames a conversation have an 8px corner. They had 6px, 8px, 12px or round ends. The buttons of a delegated task
    keep 6px.
  - An approval, a question and a confirmation have a grey line, a 3px top edge in the accent and a 12px corner. The
    top edge turns grey once the card is answered.
  - A label (a skill's scope, a connector's tag, *Destructive*) has a 5px corner, and a scope is written in the accent.
  - `classic dark` fills with the light red it writes in, `#f87171`, with near-black text on it: the *Delete* that
    confirms, and the unread badge.

  Host opt-in: none. Every token, part, slot and string keeps its name. In `classic`, `--ag-ui-control-radius` also
  sets the corner of the days, permissions, choice chips, files and that field, and `--ag-ui-radius` still rounds
  *New chat*, *Connect* and an MCP App's *Exit*. A page that sets `--ag-ui-danger` keeps its red with white on it. To
  keep the accent all round a card, set `border` on `::part(approval)`, `::part(question)` and `::part(confirm)`.

### Fixed

- **An answer is rated good or poor, never both, and a rating taken back says so.** Both buttons could be pressed at
  once, and taking a rating back fired the same `ag-ui-feedback` as giving it. Pressing one button now releases the
  other and fires one event, for the new rating. `FeedbackDetail` has a new key that is always there, `withdrawn`:
  `true` when the press took the rating back. The same holds in `<ag-ui-chat>` and `<ag-ui-answer>`:
  [Storing a rating](https://artui.github.io/agents-web-components/messages/#storing-a-rating).

  Host opt-in: a listener on `ag-ui-feedback` has to read `withdrawn`, and remove the stored rating when it is `true`.
  One that ignores it still files a withdrawn rating as a new one. A handler given to `attachMessageActions` gets the
  same value as its second argument.

- **A long word no longer runs out of a question or an approval.** A word or a link wider than the card breaks, in the
  question's text and on the buttons of every card. Host opt-in: none.

- **Forced colours show an open *Steer* on a delegated task.** It looked like a closed one, and *Answer* stayed filled
  beside a plain *Send*. An open *Steer* and *Send* are now highlighted, and *Answer* is plain while a reply is open.
  Host opt-in: none.

## [0.80.0] — 2026-12-28

### Added

- **Remove asks before it deletes a connector.** One press on a connector's screen deleted it and its sign-in,
  everyone's where the credential is shared. *Remove* now opens a question over the footer, as *Sign out* of a shared
  credential does, and sends nothing until the person agrees; *Cancel* and *Escape* return the focus to *Remove*. Where
  the credential is everyone's, the question says that everyone loses the connector. Only one of the two questions is
  open at a time. Until the server answers, the screen's other writes wait for the removal, as they do for a sign-out,
  and an answer that comes after the person went back to the list is said there:
  [What it shows](https://artui.github.io/agents-web-components/connectors/#what-it-shows).

  Host opt-in: none for the question. A host that sets its own strings owes `connectorRemovePrompt`,
  `connectorRemoveBody`, `connectorRemoveSharedPrompt` and `connectorRemoveSharedBody`; without them the question is in
  English. TypeScript that builds a whole strings object (`ConnectorsStrings`) needs the new keys too. The new parts are
  `connector-remove-question`, `connector-remove-prompt`, `connector-remove-note` and `connector-remove-agree`. A page's
  own test that presses *Remove* has to agree as well.

- **An open widget card follows an update of its widget.** The widgets contract has an optional `version`, on the
  fetch and on both legs of a refresh. Where a refresh answers another one than the card was drawn from,
  `<ag-ui-widget>` takes none of it and loads the widget again, so new data is no longer written into the old
  drawing. It waits for an action, a consent or a pin that is on its way. Where the refresh after that load differs
  too, it counts as failed and a later one may load again, so a server that keeps answering another version does
  not make the card load in a loop:
  [When the widget was updated](https://artui.github.io/agents-web-components/widget/#when-the-widget-was-updated).

  Host opt-in: none on the page. The server has to send `version`; with one that does not, nothing changes. A page
  that counts `ag-ui-widget-loaded` hears it again after an update.

- **`getCapabilities({ retry: true })` on `<ag-ui-chat>` reads a capabilities document that failed again.** It leaves
  the draft, a run in flight and the conversation as they are, which `reload()` does not. A document that answered is
  not read twice, and what the method answers has not changed:
  [A lone chat's capabilities document](https://artui.github.io/agents-web-components/agents/#a-lone-chats-capabilities-document).

  Host opt-in: none for the editor elements, which use it. A page with a control of its own calls it to offer a retry.

### Changed

- **marked 18.4.4 is the oldest version of the parser this package installs with**, and the files built for vendoring
  carry it. It was 18.0.9. The limit on slow messages now follows what 18.4.4 does, which is what a new install already
  got. A table whose line of dashes has tabs in it is
  now drawn as one, a web address keeps a bracket left open in it, `*a**b** c*` is one emphasis with bold inside, and
  an underscore after an Arabic vowel sign opens no emphasis. Each file that reads markdown is about 4.3 KB larger
  minified and 2.4 KB gzipped.

  Host opt-in: none. A project whose lockfile holds an older marked 18 gets 18.4.4 with this release.

### Fixed

- **A changed connector tool starts on Ask.** Where a connector's tools changed since they were approved, a tool set to
  *Always allow* kept that choice for its new version, so *Approve changes* renewed it unseen. It now starts on *Ask*,
  still on or off as it was, and *Always allow* is saved only if it is chosen again.

  Host opt-in: none.

- **The note on *Always allow* is right for a mixed list.** Where the host's policy refused it for only some of a
  connector's tools, the screen said it was turned off for every one. It now says it is off for some of them, with the
  new string `connectorAlwaysSomeForbidden`. `connectorAlwaysForbidden` is shown only where no listed tool may be
  always allowed. On an approval card, a refused *Always allow* whose refusal names no rule said the same for one
  tool; it now says that every call to this tool asks you first (`approvalToolAsks`).

  Host opt-in: a host that sets its own strings owes `connectorAlwaysSomeForbidden`; without it, this line is in
  English. TypeScript that builds a whole strings object (`ConnectorsStrings`) needs the new key too.

- **An editor element says so when its chat could not read what the server offers.** `<ag-ui-routines>`,
  `<ag-ui-skills>` and `<ag-ui-connectors>` bound to a chat with `data-capabilities-url` stayed blank after that one
  request failed. They now show their title and "Routines could not be loaded." (or Skills, or Connectors), read out by
  a screen reader, with *Try again*, which has the chat read the document again. A document that leaves the surface
  out still draws nothing: [the editors on a page of their own](https://artui.github.io/agents-web-components/editors/).

  Host opt-in: none. A page in another language adds the new `tryAgain` to each element's `strings`; the line is the
  view's own key. TypeScript that builds a whole strings object of one of the three elements needs the key too. A page
  that hid the blank element, or called `reload()` to recover it, can stop. The new parts are `editor-unavailable` and
  `editor-retry`.

- **In a high-contrast mode, what is chosen, the main button and the status marks can be told apart.** With the
  reader's colours forced over the page's (Windows contrast themes), a chosen day, segment, chip or thumb looked like
  one that was not, *Approve* looked like *Deny*, a conversation's mark and the fill of the inbox's count were gone,
  the inbox's badge and the history drawer's confirming *Delete* read as plain text, a label looked like a button, and
  a button barely changed under the pointer. The history drawer's open conversation and the active row of the `/` and
  mentions menus looked like the others, a tool call's icon and the chevron of a folded group were not drawn, a
  spinner looked like a still ring, and the question an editor asks lost its box. The dots of an awaited answer, an
  upload's progress and the running mark of the collapsed bar and the sheet's strip were not drawn, the unread badge of
  the launcher, the bar and the strip lost its fill, and a chart's legend lost the colours its lines kept. Each now uses
  the reader's own system colours, in every theme; a legend's swatch keeps its series' colour. Nothing changes without
  forced colours. The caps of the vendored routines, skills and connectors files are raised for it and for the entries
  above:
  [Forced colours](https://artui.github.io/agents-web-components/theming/#forced-colours).

  Host opt-in: none. With forced colours on, a chosen item or row, a main button, a button under the pointer and an
  unread count (the inbox's, the launcher's, the bar's and the strip's) now take `Highlight` and `HighlightText`
  whatever a page sets: `--ag-ui-accent` and `--ag-ui-on-accent`, a `::part()` rule's colours, or
  `forced-color-adjust: none` on the element. A page that gave these system colours of its own choice
  loses that choice. Its sizes, corners and spacing hold, and so do its system colours on a mark, a label, the
  inbox's badge button and every other part.

- **A message with a very long run of `*`, a web address before a long run of marks, or emphasis or an `@` in a very
  long word is formatted.** It was drawn as typed, since the parser took too long to read it. marked 18.4.4 reads one of
  64 KB in under 0.1 seconds.

  Host opt-in: none.
- **Two messages that marked 18.4.4 is slow to read no longer hold the page.** One is a list with tens of thousands of
  items that open an HTML tag or a comment, before a line of dashes for a table; the other is a run of hundreds of
  thousands of `_` before a shorter one. Each took seconds, the slowest from about 256 KB, in a project that installed
  18.4.4, and is now drawn as typed.

  Host opt-in: none.

## [0.79.0] — 2026-12-28

### Changed

- **The files built for vendoring carry marked 18.4.2.** Some markdown, lists and emphasis among it, is drawn
  differently, as that release of the parser fixes it. A message of 64 KB of letters or of `http`, and one of thousands
  of quoted bullets, was drawn as typed and is now formatted, since the parser reads it at once. Each file that reads
  markdown is about 5.5 KB larger minified and 1.9 KB gzipped.

  Host opt-in: none.

### Fixed

- **An approval answered in the inbox shows its whole text, and every call it approves.** A row with *Approve* and
  *Deny* cut its text to one line, and showed only the first of several calls that one press answered. It now shows
  each call's text above the buttons, with its line breaks, and numbers them when there are several. A text longer
  than nine lines scrolls in a box of its own, by mouse and by keyboard. A row without the two buttons keeps its
  one-line summary: [Answering in place](https://artui.github.io/agents-web-components/agents/#answering-in-the-inbox).

  Host opt-in: none for the built-in rows. A `renderRow` that draws a row with *Approve* and *Deny* has to word every
  interrupt itself, as before. The text is in a new part, `wording`, no longer in `summary`: a page that styles
  `::part(summary)` to change it styles `::part(wording)` too. A click on the text no longer opens the conversation;
  the title above it does.

- **A page tool runs once when the server is slow to let go of the run that called it.** With `data-detach-runs`, the
  request that carries the tool's result could be refused with a `409` naming the run just finished. The chat joined that
  run, and its replay ran the tool again, or asked again for an approval. It now makes the same request once more, a
  quarter second later, and shows the error if that is refused too. A `409` that names another run still joins it:
  [Runs that outlive their connection](https://artui.github.io/agents-web-components/concepts/#runs-that-outlive-their-connection).

  Host opt-in: none.

- **Host code that acts while a refused question joins a run leaves the right thread behind.** Three cases, all with
  `data-detach-runs`. An activity renderer that calls `newChat()` no longer has its own card, the rest of the old
  thread and a waiting row that stayed drawn into the new chat. A new question is kept at the end of its thread when a
  renderer stops the run or removes the chat, where it was lost. A question stopped by the conversation store's save no
  longer goes back to the queue and out again.

  Host opt-in: none.

- **A list whose later items start with thousands of bullets no longer holds the page.** A message of 100 KB
  could take several seconds before it was drawn as typed; it now takes under a second. The parser went over the
  bullets of each item, and of each line in one, before their cost was counted. Lists as people write them are
  formatted as before; several hundred levels of bullets on one line are drawn as typed somewhat sooner.

  Host opt-in: none.

- **Links, icons and status words read in every theme, with a host's own colours too.** Text holds 4.5:1 and an icon
  3:1. Where the chat, the standalone answer or a standalone editor (skills, routines, connectors) draws a host's
  `--ag-ui-accent`, `--ag-ui-danger` or `--ag-ui-success` as text or as a mark, it is now a shade made from that colour,
  darker on a light panel and lighter on a dark one. `<ag-ui-threads>`, `<ag-ui-inbox>`, `<ag-ui-widget>` and the
  messages of an A2UI surface still draw the colour as given:
  [The accent and the status colours as text](https://artui.github.io/agents-web-components/theming/#the-accent-and-the-status-colours-as-text).
  With the built-in colours:

  - `classic dark` writes its indigo as `#a5a0ff` and its red as `#f87171`: links, *New chat*, *Connect*, *Steer*,
    *View raw*, a pressed thumb, *Delete*, a task's *Cancel*, a failed file. They were at 1.67 to 2.88:1.
  - `code` writes its red as `#ff7b72` and *done* as `#7ee787` (1.84 to 2.92:1 before).
  - `classic` in light has a darker muted text, `#5f6675` (3.93 and 4.29:1 before on grey).
  - The Stop icon of the composer is white or black by the grey it is on (2.61:1 before in `classic dark`).
  - A skill, a routine or a connector that is switched off is written in the muted text and no longer faded, in every
    theme (its description was at 2.32 to 3.3:1).

  Host opt-in: none. Every token, part and slot keeps its name, and a rule on a part still wins. A themed host may
  notice:

  - An accent, danger or success colour is drawn in a shade as text when its relative luminance is above 0.135 on a
    light panel or below 0.33 on a dark one. That takes in some that already read, drawn slightly darker or lighter:
    `#2563eb` on white, `#6c8cff` on a dark panel. Any other is drawn as before, and a fill keeps the colour itself. `--ag-ui-accent-ink`, `--ag-ui-tool-fg` and `--ag-ui-muted` are
    drawn as given.
  - In `classic` in light, the text on the header and the launcher is black on a pale accent, where it was white, until
    the host sets `--ag-ui-header-bg`, `--ag-ui-launcher-bg` or the text itself. A host that paints the header with
    `::part(header)` over a pale accent sets the text's colour there too.
  - The computed `color` of such text can read `color(srgb-linear ...)` instead of `rgb(...)`.

- **A label on a row under the pointer holds 4.5:1 in Chrome 161.** A skill's scope, a connector's tag and a routine's
  destructive mark stood at 4.48:1 there in the default theme. The wash behind them is now 9% of their ink (it was 10%).

  Host opt-in: none.

## [0.78.0] — 2026-12-26

### Changed

- **The inbox, the thread list, a saved widget, an answer and an A2UI surface take the button sizes of the chat.**
  Each row of buttons is one height, and a button is as tall alone on a page as in a chat. In the inbox *Approve* and
  *Deny* are 36px (they were 28px) and look as on the chat's cards. In the thread list the icons of a row and the
  question *Delete* asks are 30px (28px and 27px), and 24px in pills (22px and 23px). A saved widget's buttons are 30px
  (26px), and 36px where they answer a question. An answer's are 30px (30px and 26px). A button on an A2UI surface is
  30px (36px) with 12.5px text, and so is a choice drawn as a chip (30px and 32px). *Resume* and *Fork* in the
  checkpoint menu are 30px (25px). The tokens are `--ag-ui-control-size-sm`, `-md` and `-lg`:
  [Control sizes](https://artui.github.io/agents-web-components/theming/#control-sizes).

  The looks follow the chat's default theme. A pressed *Pin* is filled with the accent, where it had a dark outline that
  read as the keyboard's focus. The *Delete* that confirms, in the thread list and on a widget, is filled red, and the
  one that asks is outlined in red. In the chat, `classic`, `code`, `soft` and `ledger` take the sizes and keep their
  looks.

  Host opt-in: none. Every token, part and slot keeps its name. A themed host may notice:

  - A `::part()` rule that made one of these buttons shorter with `padding` now needs `min-height` as well, or the size
    token.
  - The red of these elements, unless you set `--ag-ui-danger`, is the chat's: `#b91c1c` in place of `#b42318`, and
    `#f87171` in place of `#f97066` in dark. A failed mark and an error line take it too.
  - `--ag-ui-border` now colours the lines of these buttons, as it does in the chat; where it is not set,
    `--ag-ui-line` does, as before.
  - Their corner is `--ag-ui-control-radius`, two thirds of `--ag-ui-radius`. An A2UI button and *Resume* and *Fork* take
    it in the default theme only.
  - A widget's buttons and an answer's *Regenerate*, *Generate* and *Stop* are written in `--ag-ui-fg` on `--ag-ui-bg`.
    They were muted text on no fill.
  - A rule that sets only `color` on `pin` has `--ag-ui-accent` behind it while the widget is pinned, and one on
    `delete-agree` or `share-agree` has a fill behind it too.
  - A light `--ag-ui-danger` now needs `--ag-ui-on-danger`. The *Delete* that confirms, in the thread list and on a
    widget (`delete-agree`), is filled, and its text is white once you set the colour: 2.77:1 on `#f87171`.
  - *Share*'s agreeing button is filled with the accent, and is 36px with 14px semibold text.
  - The text of the thread list's confirm buttons and of an answer's buttons is 12.5px, where it was 14px. *Resume* is in
    regular weight in the default theme, where it was semibold.
  - *Resume* and *Fork* no longer move when pressed or fade from one state to another, under any theme.

- **Icons in place of characters**, the package's own: *Rename* and *Delete* in the thread list, *Remove* and
  *Retry* on a file in the composer, and *Remove* on the widget a conversation is about. The two on a file are 20px to
  press, where they were 8 to 13px. Their names for a screen reader are the same.

  Host opt-in: none. The icons take the button's `color`. On a file they take its `font-size` as well; in the thread
  list they are 16px, so a `font-size` on `::part(rename)` or `::part(delete)` no longer changes them.

- **On a touch screen a button and a choice chip of an A2UI surface are at least 44px tall**, as a saved widget's buttons
  were. They were 36px and 30 to 32px.

  Host opt-in: none.

### Fixed

- **The text on a filled button of a widget or of the inbox is white or black by the accent's luminance**, as in the
  chat. It was the scheme's, so a light accent in a light page had white text on it. Set `--ag-ui-on-accent` to choose it
  yourself. A gradient accent has no luminance to read: without the token the text takes the colour around it, as on the
  chat's buttons.

  Host opt-in: none for an accent that is one colour. With a gradient one, set `--ag-ui-on-accent`.

- **A gradient accent keeps a button's fill under the pointer.** The hover's wash took the gradient's place, so a filled
  button of the chat turned clear, and white text on it could not be read. The wash is an inset `box-shadow` now, over the
  fill, so a `::part()` rule with a `box-shadow` of its own replaces it.

  Host opt-in: none.

- **The focus ring of the inbox's *Approve* and *Deny* is drawn around the button.** It was drawn inside, where it could
  not be seen on the filled *Approve*.

  Host opt-in: none.

- **An answer's *Copy*, *Good answer* and *Poor answer* are drawn in outline, in their text colour**, as in the
  chat. They were solid black, so they could not be seen on a dark page. `--ag-ui-glyph-stroke` sets their line.

  Host opt-in: none.

- **The thread list's *Delete* is named after the conversation as it is written.** A title with `$&` or `$'` in it put
  other text in the button's name for a screen reader.

  Host opt-in: none.

- **The thread list draws no *Rename* beside the question *Delete* asks.** It stood in front of the question, at the
  start of the row.

  Host opt-in: none.

- **A long word in the inbox's *Approve* or *Deny*, or in the question the thread list's *Delete* asks, breaks** in a
  narrow column. It ran out of it.

  Host opt-in: none.

## [0.77.0] — 2026-12-26

### Changed

- **The chat's own buttons follow the rule of the editors' buttons.** Under every theme each row of them is one
  height. On the cards that ask for a decision it is 36px, by `--ag-ui-control-size-lg`, which nothing read before: an
  approval's *Edit* was 28px over a 40px *Approve*, and a confirmation's buttons 35px. It is 30px in the conversation
  list, on *Connect* in the transcript, and for the starters, files and queued messages above the composer, and 24px
  on a delegated task. In the default theme they also share the editors' looks: one filled button per row, the others
  with a hairline, *Cancel* and *Stop* on a task outlined in red. An open *Steer* no longer looks like the main
  action; *Send* is filled in its place. A file is a soft wash without a line, and the dashed line of a queued message
  is darker, in the colour of its text (`--ag-ui-muted`). `classic`, `code`, `soft` and `ledger` keep their looks.

  Host opt-in: none. Every token, part and slot keeps its name. A themed host may notice six things, the last five in
  the default theme only: a `::part()` rule that made one of these buttons shorter with `padding` now needs
  `min-height` as well, or the size token; the corner of *New chat* and *Connect* is `--ag-ui-control-radius`, two
  thirds of `--ag-ui-radius`; *Connect* is written in `--ag-ui-fg` and not in the accent, as in the connectors list; a
  rule that sets only `color` on `subagent-reply-send` or `subagent-answer` can now have another fill behind it,
  `--ag-ui-accent` behind *Send*, and `--ag-ui-bg` behind *Answer* while a reply is open; `--ag-ui-border` no longer
  changes the line of a queued message; and a gradient in `--ag-ui-assistant-bg` no longer paints a file chip, which
  is then left with no fill, so give it one with `::part(attachment-chip)`.

- **A screen reader is told when a message starts to wait**, with the words of the `queued` string, *Waiting to send*:
  a message typed while a run is going on, one held while a conversation is read, and one the server hands back because
  another run holds the thread. Nothing is said of a message sent at once, or of one taken back. The same
  words twice within a moment are now said twice, for this and for the chat's other announcements.

  Host opt-in: none. A host that rewrote `queued` in `strings` hears its own words.

- **The conversation list draws the package's own icons** for closing it and for renaming and deleting a conversation,
  in place of text characters and a colour emoji. Each is 30px to press.

  Host opt-in: none. The icons take the button's `color` and `font-size`, so a `::part()` rule on `drawer-close`,
  `drawer-row-rename` or `drawer-row-delete` keeps its effect.

- **The thread-runs contract says that an event stream may start over, whatever `after` a client sent.** A server may
  send the whole run each time, as django-ag-ui does since 0.131.0, or only the events past `after`, and both conform:
  the contract version stays 1. The page says what the opening snapshot of a whole run must leave out, quotes a stream
  recorded from 0.131.0, and says that a page of the JSON log can hold fewer events than `limit` before the last one.
  [The run log](https://artui.github.io/agents-web-components/contract/thread-runs/#the-run-log).

  Host opt-in: none. The chat always asks for the whole run, so it works as before with a django-ag-ui on either side of
  0.131.0; before it, a rejoined run could show messages out of order or twice, which that release mostly fixes. A
  client of your own that reads this stream with an `after` must replace its messages with the opening snapshot; one
  that adds the events to what it holds shows text twice.

## [0.76.0] — 2026-12-26

### Added

- **Tokens for the size and corner of controls.** `--ag-ui-control-size-sm` (24px), `--ag-ui-control-size-md` (30px)
  and `--ag-ui-control-size-lg` (36px, not read yet) set the least height of a control, and `--ag-ui-control-radius`
  its corner, which is two thirds of `--ag-ui-radius` unless you set it.
  [Control sizes](https://artui.github.io/agents-web-components/theming/#control-sizes).

  Host opt-in: none.

### Changed

- **The Skills, Routines and Connectors editors draw their buttons and labels by one rule.** Under every theme the
  buttons of a row are one height (30px, up to 6px more than before), a label is 20px, and the main action of a footer
  no longer ends alone on a second line in a narrow panel. In the default theme a label is a soft wash without a line,
  so it no longer reads as a button; *Cancel*, *Connect* and the actions of a form have a line; a skill's *Turn off*
  and a connector's *Remove* are outlined in red; and the button that confirms a delete, a sign-out, a routine's grant
  or a move to another scope is filled. `classic`, `code`, `soft` and `ledger` keep their looks. The words on a filled
  red one are white or black by the red's own luminance.

  Host opt-in: none. Every token, part and slot keeps its name. A themed host may notice two things: a `::part()` rule
  that made these buttons shorter than 30px with `padding` now needs `min-height` as well, or
  `--ag-ui-control-size-md`; and in the default theme a rule that sets only `color` now has a fill behind it, red on
  `routine-delete-agree`, `routine-grant-agree` and `connector-sign-out-agree`, the accent on `skill-share-agree`.

### Fixed

- **Text on the danger colour is readable in the dark scheme.** The filled *Delete* of the conversation list was white
  on a light red (2.77:1), and so were the count on an unread badge and the microphone while it records. All are
  near-black there now, at 4.5:1 or more. `classic` keeps white, on its darker red.

  Host opt-in: none, unless your fill is not a plain colour. A host that sets `--ag-ui-danger` or `--ag-ui-badge-bg` to
  a colour, or sets `--ag-ui-on-danger` or `--ag-ui-badge-fg`, keeps the colours it had there. One that sets
  `--ag-ui-danger` or `--ag-ui-badge-bg` to a gradient loses the white, and needs `--ag-ui-on-danger` or
  `--ag-ui-badge-fg` set too.

- **The words on a routine's buttons stay inside the list.** In a narrow panel, long translations of *Pause*, *Run now*
  and *Delete* made the list scroll sideways; the buttons now wrap. The two that answer *Delete* are dimmed while the
  delete is being sent.

  Host opt-in: none.

- **Text on a host's accent is readable in the editor elements.** In `<ag-ui-routines>`, `<ag-ui-skills>` and
  `<ag-ui-connectors>` the words on *Save* and on a chosen day followed the scheme and not the accent, so a dark
  `--ag-ui-accent` had near-black text in the dark scheme. They are white or black by the accent now, as in the chat.

  Host opt-in: none for a plain colour. A host that sets `--ag-ui-on-accent` keeps its colour. A host whose
  `--ag-ui-accent` is a gradient sets `--ag-ui-on-accent` too, because no text colour can be worked out from one.

- **The checkboxes of the three editors take the accent** in the default theme, a host's own `--ag-ui-accent` included,
  in place of the browser's blue.

  Host opt-in: none.

## [0.75.0] — 2026-12-26

### Fixed

- **A question is not sent twice when another tab's run takes the thread while its page tool works.** With
  `data-detach-runs`, the request carrying the tool's result was then refused, and the question went back above the
  composer and out again, though the server had it. It now stays in the thread, and waits above the composer only when
  the run the chat joined turns out not to have it. The tool's result stays with its call, on screen and in the history,
  and goes with the next question; the agent does not go on with the refused one by itself.
  [How joining works](https://artui.github.io/agents-web-components/concepts/#runs-that-outlive-their-connection).

  Host opt-in: none. A host that drives `AgUiClient` itself no longer gets `onTurnRefused` at once for a question
  refused after its first round: it comes with the joined run's snapshot, and only when that lacks the question.

- **Nothing is sent once drawing the joined run has stopped it.** After a Retry the server refused, an activity
  renderer that removed the chat or stopped the run while the thread was drawn again did not keep the question from
  going out. No request is made now, and the question stays at the end of the saved conversation and on screen.

  Host opt-in: none. A host that drives `AgUiClient` itself gets `onMessagesSnapshot` a second time then, with the
  question in the list, and no `onTurnRefused`.

- **A question the server refused goes out before the ones typed after it.** While another tab's run holds the thread,
  the refused question, new or asked again with Retry, was put behind a question typed in the meantime, so that one was
  asked first. It now waits at the front, and returns there if it is refused again.

  Host opt-in: none.

- **A message of many bullets behind other list markers no longer holds the page.** A line that started with `+` or a
  number, followed by many `-` or `*` bullets and a long run of dashes, was drawn as typed only after some 15 to 20
  seconds, when another line followed it. It now takes about a second. The chat counts those bullets wherever they stand
  among the markers a line starts with, behind a `>` too.

  Host opt-in: none.

## [0.74.0] — 2026-12-26

### Fixed

- **A question asked again with Retry is kept when the chat joins another run instead.** With `data-detach-runs`, a
  Retry that the server refused because another tab's run held the thread joined that run, and the question left the
  transcript for good. It now waits above the composer, with its attachments and mentions, and goes out once when that
  run has ended, as a newly sent one does. A question the server already holds, because the failed send had reached it
  or it was answered before, stays in the thread and is not sent a second time.
  [How joining works](https://artui.github.io/agents-web-components/concepts/#runs-that-outlive-their-connection).

  Host opt-in: none. A host that drives `AgUiClient` itself gets `onTurnRefused` for a refused `resume()` too, when the
  history ends on a user message that the joined run's snapshot lacks.

- **A message with a long run of spaces or tabs after a bullet is formatted.** From about 15,000 of them after the `-` or
  `*` that starts a list, the whole message was drawn as typed, though the markdown parser reads it in a few
  milliseconds. The chat now counts the bullets in such a line, and not only its length. Many bullets in one line count
  as before, and now also with a long run of dashes or stars after them, which held the page for over five seconds.

  Host opt-in: none.

- **A web address with a very long run of marks after it no longer holds the page.** The markdown parser takes the marks
  off the end of an address one at a time and reads the whole address again for each: 128 KB of `_`, `*` or `)` held
  the page for about five seconds each time the message was drawn, and entities such as `&lt;` for longer. That now
  counts towards the work a message may take, so from about 24,000 marks such a message is drawn as typed. Ordinary
  addresses are links as before, one of 64 KB included.

  Host opt-in: none.

## [0.73.0] — 2026-12-26

### Added

- **A skill can be shared from its form, and taken back.** "Who can use it" shows whose a stored skill is, with Share
  or Stop sharing where the server lets the person move it. It asks first: who gets the skill, that they can have the
  agent repeat its instructions, to check those for private details, and, for a skill the agent may load on its own,
  that it may do so for them; or, for a skill taken back, that everyone else loses it and it returns to the person who
  made it. While the form holds changes the button is off and a line says to save first. After a move the list and the
  `/` palette are read again, so a skill the person no longer sees is gone. A refusal stays on the form with the
  server's message. This is in the chat's panel and in `<ag-ui-skills>`.
  [Sharing a skill](https://artui.github.io/agents-web-components/skills/#sharing-a-skill-and-taking-it-back).
- **A new skill can be given its scope**, where the server offers two or more. Its default is chosen first, and the
  choice goes with the create as `scope`.

  Host opt-in: none on the page; the server decides. With django-ag-ui 0.129.0 or later, a skill policy with `scope`
  and django-spec-agents' `place` shows both, and `name_taken` lets it say that a name is taken. Any other server's form
  stays as it was. If you translate the chat or `<ag-ui-skills>`, there are 15 new strings: `skillShare`,
  `skillSharePrompt`, `skillShareWho`, `skillShareCheck`, `skillShareAgent`, `skillSharing`, `skillShared`,
  `skillShareFailed`, `skillUnshare`, `skillUnsharePrompt`, `skillUnshareWho`, `skillUnsharing`, `skillUnshared`,
  `skillUnshareFailed` and `skillMoveUnsaved`. If shared means less than everyone on your site, such as one team, say so in
  `skillShareWho` and `skillUnshareWho`.
- `EditorSkill` has an optional `scopes`, and `EditorSkillDraft` an optional `scope`.

### Changed

- **The skill editor's contract page quotes recorded answers for scopes**, from django-ag-ui 0.130.0, where its examples
  were written by hand.

  Host opt-in: none.

### Fixed

- **A list of skills that was still loading no longer takes the place of a skill's form.** When a run saved a skill, the
  open list was read again, and a skill opened before the answer came lost its form, with what was typed in it.

  Host opt-in: none.

## [0.72.0] — 2026-12-25

### Fixed

- **A long run of spaces in one line no longer holds the page.** The markdown parser looked for the line's end again
  from every space of the run: 64 KB of spaces between two letters held the page for about 0.7 seconds each time the
  message was drawn, and 256 KB for over five. The chat now has it read such a run in pieces, so 256 KB takes under
  a tenth of a second and the message stays formatted.

  Host opt-in: none.

## [0.71.0] — 2026-12-25

### Fixed

- **The look for an e-mail address in a very long word no longer holds the page.** The markdown parser looks for an
  e-mail address again at many places of a word, and goes to its end each time: 64 KB of letters with `!@` after them
  held the page for about 11 seconds each time the message was drawn, and 64 KB of `_ab_` repeated for over one. That
  look now counts towards the work a message may take, so such a message is drawn as typed. A message around 64 KB of
  base64, or of an ordinary URL, is formatted as before.

  Host opt-in: none.

- **A chat that joins a run starts its history over from the replay's snapshot.** With `data-detach-runs`, the messages
  the chat already held were merged with the snapshot's, so the next request and the next save could carry them out of
  order, or with messages the screen no longer showed. The history is now what the screen shows. A replay that fails, is
  stopped or is cut off before its snapshot leaves the conversation as it was, and so does one without a snapshot, which
  adds its run. What the snapshot lacks of earlier turns, such as a chart, an A2UI surface or an app view the server
  pushed and does not store, or the reasoning of a failed run, was already gone from the screen after a join. It now
  leaves the saved conversation too, so Retry no longer brings it back, and neither does a reload from a store of your
  own. The run that is joined is sent whole and loses nothing. [How joining works](https://artui.github.io/agents-web-components/concepts/#runs-that-outlive-their-connection).

  Host opt-in: none, and no newer server is needed.

## [0.70.0] — 2026-12-25

### Fixed

- **A thread list that still names the approval on offer costs no second request.** Without `data-detach-runs`, every
  list the `data-thread-status` watch handed on while an approval was on offer made the chat read `GET threads/` again. It
  now goes by the row's `interrupts` when they name that approval, and asks only before it takes the card away.

  Host opt-in: none. A store of your own saves the request too when its rows carry `interrupts`.

- **An approval already answered on another page leaves once its answer is refused.** Without `data-detach-runs`, and
  with a store that cannot say what a thread waits on, the card stayed with its buttons after the server refused the
  answer, and Retry sent the person's whole message again. The chat now loads the thread again, which takes the card
  away, and keeps what the server said, without Retry. A refused approval never approved a newer one. Whether a late
  decline is refused depends on the server. Where the store can say what waits, the old card leaves before anyone
  answers it, once a list shows that the thread waits on something else.

  Host opt-in: none.

## [0.69.0] — 2026-12-25

### Added

- **The skill editor contract names a move between scopes, and a scope on a create.** `PATCH <url><id>/` with
  `{"scope"}` moves a stored skill, a skill's `scopes` lists where the caller may move it, the list's `createScopes`
  lists where a create may put one, and the draft of a `POST` takes a `scope`. All are optional and `contractVersion`
  stays 1. The component does not send them yet. `agui-conformance --writes` moves the skill it created, turned off, when
  that skill's `scopes` offers another scope, and sends no move otherwise, so an older server passes as before.
  [The contract](https://artui.github.io/agents-web-components/contract/skill-editor/#scopes) has the answers.
  Host opt-in: none. A server adds the keys when its skills can move.

- **Someone who edits a connector can sign out of it.** Its screen has Sign out beside Turn off while it is signed in,
  in the panel and in `<ag-ui-connectors>`; until now dropping a sign-in meant removing the connector. The connector
  and its tool choices stay, and the screen offers Connect again. Where one credential serves everyone, it asks first
  and says that everyone loses the connection until an editor connects it again. The new parts are `connector-sign-out`,
  `connector-sign-out-question`, `connector-sign-out-prompt`, `connector-sign-out-note` and `connector-sign-out-agree`;
  see [Connectors](https://artui.github.io/agents-web-components/connectors/#what-it-shows).
  Host opt-in: none. If you translate the strings, add `connectorSignOutPrompt` and `connectorSignOutShared`, or the
  question reads in English.

### Fixed

- **An approval card no longer offers an Always allow that the server will refuse.** A person who may edit a connector
  but may not always allow one of its tools was offered the box, and ticking it saved nothing. A server can now send
  `canAlwaysAllow: false` in the call's connector metadata, and the card then says "Every call to this tool asks you
  first." where the box would be, in the part `approval-always-asks`. It is an optional key of
  [the connectors contract](https://artui.github.io/agents-web-components/contract/connectors/#in-the-run), which stays
  at version 1.
  Host opt-in: none for the page, but the server has to send the key, and without it the card is as before. If you
  translate the chat's strings, add `approvalToolAsks`, or the line reads in English.

- **A `conversationStore` assigned to a connected chat is the one it watches.** With `data-thread-status` set, the chat
  went on polling the store it had, or holding its stream, and took the thread list, the tabs' titles and the unread
  count from there. It now stops that watch and starts one on the store assigned. Assigning the store it already has
  changes nothing.

  Host opt-in: none. Setting `data-thread-status` again after the store, which the docs asked for, is no longer needed
  and does no harm.

- **A message sent after Stop on an approval goes through.** It failed with `Thread has 1 pending interrupt(s) not
  addressed by resume`, and so did every message after it until a reload. So did a message sent after an approval whose
  resumed run failed. The call that was stopped does not run: the next message tells the agent `User declined the
  action.`, or that the call did not finish where it had been approved before the Stop. An interrupt that names no
  `toolCallId` has no call to answer, so the next message's `resume` answers it as `cancelled`, approved or not.

  Where the server keeps parked runs, a reload between the Stop and the message offers the approval again, as before.

  Host opt-in: none.

- **The connectors panel no longer keeps a test that was still running when the panel was reset.** A test started for
  one user could land after the page changed its user, and the next user's list then read its result.

  Host opt-in: none.

## [0.68.0] — 2026-12-25

### Added

- **`PollWait`, the type of a `RemoteConversationStore`'s `wait`, can be imported from the package.** `wait`, the last
  parameter of the constructor, sets the time between two polls of the thread list for a store you build yourself. On an
  element without a `data-threads-url`, `data-poll-interval` does not reach such a store. The parameter is not new, and
  [the docs](https://artui.github.io/agents-web-components/durability/#who-the-stored-conversation-belongs-to-user-key)
  now show it.

  Host opt-in: none. Nothing changes for a host that does not pass `wait`.

### Fixed

- **A small table of very many columns and rows can no longer hold the page.** The markdown parser fills each row of a
  table out to the width of its header, so a header of 1,500 columns over 1,500 rows of a single `|`, 9 KB in all, was
  2 million cells and took over 7 seconds to draw. The cells now count towards the work a message may take, and one
  whose tables have more than about 150,000 in all is drawn as typed, and reads as typed in a thread's preview. The most
  that any of 9,000 markdown files held was 4,410.
  Host opt-in: none.

- **A long run of unclosed emphasis can no longer hold the page.** For each `**`, `__` or `~~` left open the markdown
  parser goes over every mark after it, so 40 KB of `**a *b* ` repeated took 6 seconds to read and 64 KB took 15. That
  matching now counts towards the work a message may take, as does the text inside emphasis for each level it is nested,
  so such a message is drawn as typed, from about 8 KB of the worst of them, and reads as typed in a thread's preview.
  9,000 markdown files read as they did before.
  Host opt-in: none.

## [0.67.0] — 2026-12-25

### Added

- **A page's CSS can style the states of the composer's controls, a code block's Copy button and an approval's edit
  fields**, which it could see only as attributes. Each is a second name beside the element's own:
  - `voice-button-recording` and `voice-button-transcribing` on the mic button;
  - `composer-counter-over` on the length counter, while the text is longer than `maxlength`;
  - `code-copy-copied` and `code-copy-failed`, for the moment the Copy button says what came of a press;
  - under `approveWithEdits`, `approval-field-kind-text`, `-number`, `-checkbox`, `-select` or `-date` on a field, and
    `approval-field-input-invalid` on the control Approve was refused for.

  Host opt-in: none, and nothing looks different until a page styles one. Every attribute and part name stays. Your rule
  on the plain name also beats the component's colour for the state, so write the rule for the state after it. A test
  that finds one of these elements by its exact attribute, `[part="approval-field"]`, needs `[part~="approval-field"]`;
  a `::part()` rule needs no change.

### Fixed

- **A delegated task keeps the name of the agent the person approved.** When a `delegate_to` call was approved with
  another handle, a reload, a thread opened again or a Retry named the agent first proposed, on the link and on what
  the agent sent back. The handle is now read from the call's receipt, which holds the agent the work went to.
  Host opt-in: none. It needs a server that sends the receipt's `handle`, as django-spec-agents does from 0.67.0; with
  an older one the name is read from the call, as before.

- **A short message of nested blocks can no longer hold the page while its markdown is read.** The parser reads a
  nested block again at every level, so 21 lines of 300 characters in all, each quoted one level less than the line
  before, took over a second and each further line doubled that; so did a bullet followed by 3,200 lines of a log with
  no blank line, and a list nested 1,000 levels took 3.6 s. A message whose nested blocks, or lines under a bullet, take
  more than a fixed amount of work is now drawn as typed, as one whose HTML nests too deep already was, and reads as
  typed in a thread's preview. The limit is nearly five times what the most demanding of 3,580 markdown files took.
  Long runs of overlapping emphasis are not covered and stay slow. What reaches the limit is
  [in the docs](https://artui.github.io/agents-web-components/messages/#markdown-rendering).
  Host opt-in: none.

## [0.66.0] — 2026-12-25

### Added

- **`ag-ui-missed-calls` tells a page of the calls that no `ag-ui-run-finished` lists**, so a page that refetches when
  the agent changed something no longer misses them: what a run did before it waited for an approval, the approved
  call itself, what a run did when its approval was answered elsewhere while its thread is on screen, and what one did
  after the chat lost it. `detail` is `{ threadId, tools }` (`MissedCallsDetail`, and `MISSED_CALLS_EVENT` for the
  name), with `tools` as in `ag-ui-run-finished` and never empty. A call that ran is listed once across the two
  events, also after a reload, with one exception: a page can hear twice of a call that was still open when its run
  was cut off, by a lost connection, a switch of thread or a Stop. `ag-ui-run-finished` lists it then, perhaps before
  it wrote anything, so it is listed once more when it has run. A listener has to stand that; one that refetches does.
  See [the docs](https://artui.github.io/agents-web-components/host-seams/#host-seams-the-spa-story). Host opt-in: a
  page that refetches on `ag-ui-run-finished` adds the same listener for `ag-ui-missed-calls`. Without it the page
  hears what it heard, and stays stale after these calls as before. No run gets a second `ag-ui-run-finished` for
  them.

### Fixed

- **Dates, numbers and weekdays outside the tool cards follow the page's language**, the nearest `lang` attribute, as
  the tool and approval cards do; they followed the browser's, so a German page in an English browser had German text
  around English dates. It covers when a widget was saved, read or printed, the date `data-print-page-header` prints,
  the schedule, next run and last run of each routine, the weekdays in the routine form, and what a surface's
  `formatNumber`, `formatCurrency`, `formatDate` and `pluralize` write, in the chat and in a widget. Times stay in the
  viewer's time zone.
  A `lang` that is no language tag (`de_DE`) counts as none everywhere, `<ag-ui-chat>`'s `locale` included, which gave
  it back as written: a fraction on a tool card then drew unformatted.
  Host opt-in: none, but a page whose `lang` is not its viewer's browser language reads differently, and a page that
  says `lang="en"` around text in another language now gets English dates in it: set `lang` to the language of the text.

- **Two keys of one object no longer share a label in a payload's list.** `user_id` and `userId` both read `User id`,
  so a person asked to agree could not tell which value was which without View raw. Where two keys of one object get
  the same label, or a key's label is blank, as an empty key's was, those rows now show the key as JSON writes it:
  `"user_id"`, `"userId"`, `""`. This applies to every such list: a tool card's arguments and result, result rows
  included, and the arguments an approval, a confirmation, a widget's consent card and an MCP app's consent card list.
  A catalog's `title` is never changed, two that are equal included; a key that would read as a sibling's title shows
  itself. The fields of the approval card's Edit form are labelled by the same rule. Other rows look as before. Host
  opt-in: none.

- **A tool's result still shows when `formatToolPayload` throws on it.** The card said the call had finished and offered
  nothing to open. Calls and text after it in a restored transcript could be left undrawn, and a client-side tool that
  had run was reported to the agent as failed, with the formatter's error. The error is now logged and the built-in
  result is drawn, as is already done for a call's arguments. Host opt-in: none.

- **A blank or unseen value reads as something on every card that asks about a call.** A string of only spaces or line
  breaks drew as an empty cell; it now reads as its JSON text, quotes included: `" "`, `"\n"`. Characters that do not
  show, or that turn the text around them, were written as escapes on a saved widget's consent card only; a
  confirmation, an approval (its prompt, there and in the inbox, its thread's title in the inbox, its field labels,
  its connector and the tool of Always allow too) and an MCP App's or connector's question (the message, link and
  names it quotes too) now write them the same way, View raw included, as does the tool card of a call once a person
  is asked about it. Text that uses them on purpose shows them too: a family emoji reads with `\u200d` between its
  faces, an emoji drawn in color by a variation selector is followed by `\ufe0f`, and Arabic, Hebrew and Persian text
  shows its direction marks (`\u200f`) and zero-width non-joiners (`\u200c`). What is sent is unchanged, edit fields
  hold the real text, and a tool card nobody is asked about draws as before. Host opt-in: none.

- **A result whose row label is an object or a list opens.** Such a label could throw as the row's title was written,
  leaving the result with nothing to open; it is now titled by its JSON text. A card redrawn under a tool catalog that
  lands late also keeps its View raw control when that redraw fails, where the control went and the old rows stayed.
  Host opt-in: none.

- **An approval answered elsewhere leaves the chat.** Answered in another tab or an inbox, it stayed on offer with the
  composer on Stop until the person pressed it. The chat now takes it away at the next check of `data-thread-status`,
  `data-poll-runs` or `checkRuns()`, and draws the run that went on. A check that cannot learn what the thread waits
  on changes nothing. `checkRuns()` resolves `true` while the chat only offers an approval, where it said `false`.
  Host opt-in: none, for a chat that checks for runs.

- **An approval given here just after one given elsewhere no longer sends the person's message again.** The server
  refuses the second answer while the run goes on, and under `data-detach-runs` the chat took that for a refused
  message: once the run was over it sent the turn again, and the agent did the whole of it twice. The chat now follows
  the run that goes on, and sends nothing.
  Host opt-in: none.

- **A run whose connection dropped part way is drawn once it is over.** Under `data-detach-runs` the server finishes
  such a run, but the chat kept the "connection lost" message until the thread was opened again. The next check now
  draws what the run stored in its place, and `ag-ui-run-finished` still fires once, as `"failed"`.
  Host opt-in: none.

- **A run left and joined again no longer lists its calls twice.** Its log is replayed from the start, so the second
  `ag-ui-run-finished` named the calls the first had. It now lists only the later ones, and may list none. A call that
  was still open when the run was left is listed again once it has run.
  Host opt-in: none.

## [0.65.0] — 2026-12-25

### Added

- **A page's CSS can style the states of a sub-agent's panel and of a surface's components**, which it could see only
  as attributes, and `::part()` cannot select one. Each is a second name beside the element's own:
  - the panel and its line: `subagent-<state>` and `subagent-status-<state>`, for `running`, `waiting`, `finished`,
    `failed`, `cancelled` and `unfinished`; `subagent-background` and `subagent-stopping` on the panel;
    `subagent-cancel-force`, `subagent-stop-sending` and `tool-group-stop-sending` on the buttons; and
    `subagent-step-running`, `subagent-step-done` and `subagent-step-failed` on the child's calls;
  - A2UI: `a2ui-text-caption`, `a2ui-image-avatar`, `a2ui-icon-unknown`, `a2ui-button-control-primary`,
    `a2ui-button-control-borderless`, `a2ui-choice-picker-option-chip`, `a2ui-choice-picker-option-selected`, `-invalid`
    on `a2ui-text-field-input`, `a2ui-check-box-input` and `a2ui-choice-picker`, and `-error` and `-warning` on the
    three inputs' messages. `<ag-ui-widgets>` passes these on from its cards.

  They are listed for [sub-agents](https://artui.github.io/agents-web-components/tool-calls/#style-a-sub-agents-states)
  and for [surfaces](https://artui.github.io/agents-web-components/server-pushed-ui/#styling-a-surface).
  Host opt-in: none, and nothing looks different until a page styles one. Every attribute and part name stays. A test
  that finds one of these elements by its exact attribute, `[part="subagent"]`, needs `[part~="subagent"]`; a `::part()`
  rule needs no change.

- **A page puts its own content in an empty widget list.** A child of `<ag-ui-widgets>` in the slot `empty` is shown in
  place of "No widgets yet." or "No pinned widgets yet." while the list holds nothing: a link or a button, say. It is
  not shown while the list is loading or after a read that failed or was refused. The sentence stays in the status
  region, not seen, so a screen reader is still told the list is empty and your buttons are not announced from it. One
  slot serves the pinned list and the whole one; your page knows which it has by its own `pinned` attribute.
  Host opt-in: give a child with `slot="empty"`. With none the list reads and looks as before.

- **`formatToolPayload` draws the arguments on an approval card that offers editing**, the one card that asks about a
  call and never offered them. Under `approveWithEdits` it is asked with `asked: true`, as the other cards ask it, and
  what it returns takes the place of the read-only list, under a View raw control with the exact call. Edit and Edit as
  JSON stay, and open the card's own fields.
  Host opt-in: none beyond a `formatToolPayload` already set, with `approveWithEdits`. Such a formatter is asked once
  more per approval; `null` keeps the list as it was.

- **A page sets how often a chat checks for runs, or asks for a check itself.** `data-poll-interval` is the seconds
  between two checks, from 1 to 3600, for the run log under `data-poll-runs`, the list under
  `data-thread-status="poll"` and a routine still running in the chat's routines view. Anything else keeps five seconds
  and logs a console error, and a change applies to a wait already running. `checkRuns()` makes the check of
  `data-poll-runs` at once, for a page with its own push channel: it needs `data-detach-runs` and `data-threads-url`
  but not `data-poll-runs`, and resolves `true` when the server was asked, or `false` when nothing was sent, as while
  the chat is busy. Two calls at once make one request. See
  [the docs](https://artui.github.io/agents-web-components/concepts/#how-often-a-chat-checks-and-asking-for-a-check).
  Host opt-in: set the attribute or call the method. With neither, checks stay five seconds apart. A server slower than
  that to answer the run log is now asked again after it has answered, where polls used to queue up behind it.

### Changed

- **The tool card above a client tool's confirmation shows the call exactly while a person is asked, and after.** It
  rounded `0.004` to `0` beside a confirmation that said `0.004`. From the moment the question opens, in the built-in
  card or in a `confirmationRenderer`, the card draws its arguments as a server tool's does for an approval: numbers
  unrounded, empty values in their own words, control characters spelled out. It stays so once the call is confirmed,
  declined or stopped.
  Host opt-in: none. An existing `formatToolPayload` is asked about that tool card a second time, with `asked: true`,
  and what it returns replaces what it drew, so text typed into a field there is lost unless it returns the same node.
  Return a new node per call, since the confirmation is drawn beside it. `args` is now a copy wherever `asked` is set,
  on a server tool's card too.

### Fixed

- **A chat taken off the page no longer joins a run it was asking about.** A check of the run log answered after the
  element left restored the thread into it. It now does nothing until the element is back.
  Host opt-in: none.

- **A failed request for the waiting approvals no longer reads as a run that ended.** When a waiting thread was opened,
  or its run found parked, and the thread list could not be read, the card said "Not finished: the run ended or moved
  on" and no Approve button came until the thread was opened again. The call now stays open, and the next check of
  `data-thread-status` or `data-poll-runs` asks again and draws the approval, or says the call did not finish when the
  run is over. A message sent meanwhile still goes out at once and answers the call as not finished; one typed while
  the thread loads waits in the row when the thread list has already said that the approval can be asked for again. A
  run with no approval waiting, and a server that lists no status, are drawn as before.
  Host opt-in: none; a chat with neither attribute asks again when the thread is next opened. A host that calls
  `RemoteConversationStore.waitingInterrupts` itself now gets a rejection, where it got an empty list, when the thread
  list could not be read. A host's own store can reject to say the same; an empty list still means none.

## [0.64.0] — 2026-12-24

### Added

- **`<ag-ui-inbox>` takes a `formatRelativeTime` property**, the `RelativeTimeFormatter` the chat takes, which words
  the times its built-in rows draw under `data-row-detail`: plural forms or an absolute date, which the `{n}` strings
  cannot hold. It is read at each write, so one set on drawn rows applies by the next minute's update. A time it
  throws for is said by the `strings`, as every time is under a value that is neither a function, `null` nor
  `undefined`; the console warns once, and not again while that value stays set.
  Host opt-in: set the property; with none set the inbox reads as before. It does not follow the chat's, so a host that
  sets `chat.formatRelativeTime` sets this one too.

- **A page can ask for a client tool's confirmation in its own dialog**, by setting `confirmationRenderer`. It is called
  in place of the confirmation card with the request (`toolName`, `args`, and `message` from `x-confirm`) and
  `{ signal, onAlwaysAllow }`. Only `true` runs the call. `onAlwaysAllow` is there only where the card would offer
  *Always allow*, and counts only with a `true`. A Stop declines the call at once, whatever the renderer then answers,
  and a renderer that throws or rejects hands the question to the built-in card. The type `ConfirmationRenderer` is
  exported from the package root.
  Host opt-in: set `chat.confirmationRenderer`. Without it nothing changes.

- **A page hears when a viewer deletes, shares or takes back a widget.** `<ag-ui-widgets>` fires `ag-ui-widget-deleted`
  with `{id}` and `ag-ui-widget-shared` with `{id, shared}`, once for each change the server kept, bubbling and composed
  as `ag-ui-widget-pinned` is. Until now only a failure was told, so a page could not drop its own copy, log the action
  or show a message. The names are exported from `./widget` as `WIDGET_DELETED_EVENT` and `WIDGET_SHARED_EVENT`, with the
  types `WidgetDeletedDetail` and `WidgetSharedDetail`. A delete of one widget from two lists at the same time can, rarely,
  be told twice.
  The rest of the page follows them, for elements of the same `data-widgets-url`: another list drops the deleted card, or
  reads itself again after a move, and an `<ag-ui-widget>` of a deleted widget empties and says "This widget could not be
  found." It used to stay until its next refresh, and a snapshot until the page was loaded again.
  `<ag-ui-widget>` also has `shared`, only read: whether others see its widget too, `null` while none is shown.
  Host opt-in: none to have the elements follow; listen for the events to act on them. A page that called `reload()` on
  its other lists after a delete or a share no longer needs to, and one that removes the `<ag-ui-widget>` itself still can.

### Fixed

- **A card that asks for approval shows a `date-time` argument with its seconds.** Two times that differ only in their
  seconds read the same there, and only View raw told them apart. It holds on the confirmation, a saved widget's
  consent question, the approval card's list, and a tool card from the moment an approval is asked on it. Other tool
  cards keep the short time. A fraction of a second is left out; View raw has it.
  Host opt-in: none.
- **A mention opened with an emoji is found when the emoji picker adds a skin tone or a variation selector.** The
  extra character was searched for as the first character of the name, so nothing matched. It is now left out of the
  search, and a pick replaces it with the trigger and the name. A server still offers one code point as a trigger.
  Host opt-in: none, and hosts owe nothing.

## [0.63.0] — 2026-12-24

### Added

- **Parts for more of the states a page could see only as an attribute**, which `::part()` cannot select. Each is a
  second name beside the element's own, there while the state lasts:
  - `child-session-link-waiting` while the child waits on a person, `child-report-question` and `child-report-failed`;
  - `place-withheld` and `bar-place-withheld` while the user withholds the place;
  - `skill-item-active` on the row the keys are on, in the `/` menu and the mentions menu;
  - `skill-scope-personal` and `skill-scope-shared`, or `skill-scope-<value>` for a scope of the server's own;
  - `tool-card-field-kind-moment` and `tool-card-field-kind-duration`, or `tool-card-field-kind-<kind>` for a kind of the
    server's own, on a field of a list result's titled row;
  - `connector-status-connected`, `connector-status-unreachable` and `connector-status-team-missing`, with
    `connector-tag-new` and `connector-tag-view-changed`;
  - on a line that says what failed: `status-failed`, `export-status-failed`, `delete-status-failed`,
    `share-status-failed`, `widgets-status-failed`, `routine-delete-status-failed` and `a2ui-save-status-failed`.
    `<ag-ui-widgets>` passes on those of its cards.

  Every name is in the [parts table](https://artui.github.io/agents-web-components/theming/#parts-and-slots). Send while
  it is Stop needs none: `ag-ui-chat[data-running]::part(send)`.
  Host opt-in: none, and nothing looks different until a page styles one. Your rule on the plain name also beats the
  component's colour for the state, so write the rule for the state after it. A test that finds one of these elements by
  its exact attribute, `[part="skill-scope"]`, needs `[part~="skill-scope"]`; a `::part()` rule needs no change.
- **`formatAgentName`: a host's own name for an agent**, where the chat showed the id its server sent: on the link of a
  card that started a child session, and in the title and the link of a child's report or question. It is a function
  from the agent id to a name, set as text, typed `AgentNameFormatter`. Setting it renames what is on screen, and `null`
  puts the ids back. `data-agent-id` and the detail of `ag-ui-open-thread` keep the id. See
  [What an agent is called](https://artui.github.io/agents-web-components/tool-calls/#what-an-agent-is-called).
  Host opt-in: yes, `chat.formatAgentName = (agentId) => names[agentId] ?? agentId`. A host that sets none sees the ids,
  as before.

### Fixed

- **The link to an agent a person mentioned names that agent.** After a mention of @researcher, the `delegate_to` card
  could read "Open the assistant task": it showed the configuration the agent runs on. It now shows the handle from the
  call's own arguments, live and after a reload, and so do the title and the link of a report or a question that comes
  back from that thread while the card is in the transcript. A call with no handle to read shows the id, as before.
  A call approved with another handle (under `approveWithEdits`) shows the approved one only until the transcript
  is drawn again (a reload, the thread opened again, or a Retry): neither the stored call nor the receipt holds it, so
  the proposed handle shows then.
  Host opt-in: none. A test that reads the text of these finds the handle where it found the id.
- **A card that asks before the tool catalog arrives takes its titles once it does, and hides what it should.** The
  approval card under `approveWithEdits` kept the raw argument names, with no Edit for a flat call, and showed an
  argument marked `x-hidden` until it was answered; the confirmation card did the same for a client tool whose own
  schema describes no argument. What was typed in the JSON field stays, as do focus and the caret. A field the person
  changed keeps its value under the new label; one whose argument turns out hidden is dropped, and that argument is
  sent as it was proposed. An answered card is left as it was answered.
  Host opt-in: none.
- **A control character in a server tool's arguments shows on the approval card and on the tool card it sits on**, as
  its `\u` escape. It drew as nothing, so a person could approve text that was not what they read. So it does in the
  approval card's prompt, which a server writes with the raw arguments in it, and in the labels of its edit fields; an
  `approvalRenderer` is handed the prompt as it came. A tool card spells
  them out from the moment an approval is asked on it, in its list, under View raw and in a string `formatToolPayload`
  returns for that question; other tool cards and every result draw as before. What is sent is unchanged: the edit
  fields and the JSON field hold the real text.
  Host opt-in: none. A host that compares the text of these cards sees the escapes.
- **A message of very many nested or unclosed HTML tags no longer hangs the browser tab.** Browsers take time
  quadratic in how deep HTML nests, so 100,000 `<div>` or `<b>` in one message held the page for over 10 seconds, and
  40,000 `<template>` crashed the tab. They also open an unclosed formatting tag, such as `<b>`, `<code>` or `<a>`,
  again in every later paragraph or list item, attributes and all: 250 different ones before 1,000 paragraphs, 14 KB of
  text, held the page for 6 seconds, and one of 100,000 characters before 25,000 paragraphs crashed the tab.
  `renderMarkdown` now returns such a text as characters, with its line breaks, as it does one nested too deeply for
  the markdown parser. The limits are 1,000 elements open at once, and for the unclosed formatting tags the square of
  their number at each tag, 2,000,000 in all: 3 of them in a message of 220,000 tags, 20 in one of 5,000. More than
  three alike count as three. An answer holds a few dozen elements open, and elements closed in order, one beside
  another, do not add up, except `<template>`, which counts closed or not. An end tag left out or out of order counts
  its element as still open, though a browser might close it: a table of 400 rows of two cells with no `</td>`, or 100
  list items of `<a href=...><b>text</a></b>`, each with its own address, is drawn as typed. So does an unfenced tag
  that is never closed, such as `<name>`, count.
  Host opt-in: none.
- **The docs no longer offer an attribute on these parts as something a page's CSS can select.** `data-scope`,
  `data-excluded`, `data-outcome` and the others stay on their elements for scripts and tests, and each page names the
  part instead. A page with a rule such as `::part(skill-scope)[data-scope="shared"]`, which never matched, writes
  `::part(skill-scope-shared)`.
  Host opt-in: none.
- **The line under a surface's save form is not marked as a failure once it is empty.** After a refused save, pressing
  Save with no title cleared the line and left `data-failed` on it.
  Host opt-in: none.

## [0.62.0] — 2026-12-24

### Added

- **A page can put its own mark on a shared card of `<ag-ui-widgets>`**, such as an icon, a link to who can see it, or
  avatars, in place of the word "Shared". It is a child of the list in the slot `shared-mark-<widget id>`; the page's
  own CSS styles it, and reading the list again leaves it and the focus in it alone. `ag-ui-widgets-loaded` now carries
  `widgets` beside `count`, the `{id, title, shared}` of each, so a page can learn which widgets to give one for.
  Host opt-in: yes, a child in that slot. A page that gives none keeps the word, as before.
- **`<ag-ui-widgets>` has a read-only `widgets`**: the `{id, title, shared}` of each widget it shows now, for a page
  whose code runs after `ag-ui-widgets-loaded` was fired. It is empty before the first answer and once the server
  refuses the list, and keeps what it had after any other failed read. One entry is the exported type `ListedWidget`.
  Host opt-in: none.

### Fixed

- **An empty `sharedMark` leaves the word off a shared card.** With the string set to `""`, or to spaces alone, each
  shared card of `<ag-ui-widgets>` kept an empty pill beside its title. A page's own mark still shows.
  Host opt-in: none.

## [0.61.0] — 2026-12-24

### Changed

- **The routines contract quotes django-ag-ui 0.123.0.** Its recorded answers carry each routine's `actor`,
  `standingDuty` and `canOpenThread`, a list's `canDelete`, and a firing's `startedAt` and `finishedAt`, and the page
  adds a standing duty whose threads are not the caller's. The component is unchanged.
  Host opt-in: none.

### Fixed

- **The times in the thread drawer and the checkpoint menu move on while they are open.** Each was written when its
  row was drawn, so a list left open kept saying "4m ago". Once a minute their text is written again, through
  `formatRelativeTime` where a host sets it, read each time, so one set while the list is open is used from the next
  minute. It asks the server nothing and keeps the focus and an open rename. It stops when the list closes, the chat
  leaves the page or the page is hidden.
  Host opt-in: none. A host's formatter is now called every minute while a list is open.
- **A chat that follows its server's runs draws one that started and ended between two checks.** With
  `data-detach-runs` and either `data-thread-status` or `data-poll-runs`, a chat joined only a run it found going or
  waiting, so an answer that took less than the five seconds between checks was missing until the thread was opened
  again. The open thread is now restored for it, once per run, and never for the chat's own run or while the chat is
  busy. The composer keeps its text and files, and the reader their place and focus. The conversation stays on screen
  until the new one has loaded, and a load that fails changes nothing and is tried at the next check. A run parked on an
  approval is restored the same way, which used to empty the composer's file tray. Under `data-thread-status` the run
  log is asked once more each time the open thread's row changes.
  Host opt-in: none for a chat that already sets those attributes. One that does not follow behaves as before and
  sends nothing new.
- **`ag-ui-run-finished` fires for a run that started and ended between two checks.** The chat drew such a run and
  told the host nothing, so a page showing data the agent had changed stayed stale. It now fires once the run is on
  screen, once per run, with the added calls in `tools`, `invalidated` empty, and `outcome` `"failed"` or
  `"completed"`. A run the server cancelled reads `"completed"`, since the server gives both the same status. A run
  that ended before the thread was opened is not reported.
  Host opt-in: none. An existing listener on a chat that follows its server's runs now also hears these.
- **A `delegate_to` card links to the agent's thread.** Mentioning an agent hands the work to a thread of its own,
  where it may wait for the person's approval, and the card that handed it over had no link. It now draws the link a
  `start_session` card draws, live and after a reload, with the same needs-you wording once the list holds the thread
  waiting. A refusal draws none. Before a worker starts the work, the link opens an empty thread with no error.
  Host opt-in: none. A host that routes `ag-ui-open-thread` across agents now receives it from these cards too.

## [0.60.0] — 2026-12-24

### Added

- **`requestConfirmation` takes a `display`**, a `PayloadDisplay`: the titles, formats and choice labels of the call's
  arguments, and the locale. A host that calls it alone passes one to have them; without it each argument reads under
  its own name.
- **A host's formatter draws the arguments on the cards that ask.** `formatToolPayload` on `<ag-ui-chat>` is now asked
  about the confirmation of a client-side tool and the question an MCP App or a connector's view asks, and again about a
  server tool's card when an approval is asked on it. `<ag-ui-widget>` and `<ag-ui-widgets>` have the property too, for
  a saved widget's question, and `requestConfirmation` takes it as `formatPayload`. View raw stays beside what it draws
  there. One that throws on a call's arguments, on any card, is logged and the built-in list drawn: a throw used to
  leave no tool card, and so an approval with nothing to read or a confirmation that was never asked.
  Host opt-in: a host that sets no formatter owes nothing. One that does is now asked on these cards, so check what it
  returns there. Its payload says `asked: true`, for a formatter that rounds or shortens, and `source` (the new
  `ToolPayloadSource`) when an MCP App, a connector or a widget makes the call, whose tool may share a name with yours.
- **`argumentDisplays` on `<ag-ui-widget>` and `<ag-ui-widgets>`**, a `Map` of tool name to `ArgumentDisplays`: the
  titles, formats and choice labels of the arguments a saved widget asks about, and which are left out of its list. Host
  opt-in: set it. The widget entry exports the types of both properties.
- **Parts for the states a host could not style.** Beside the names they had: `confirm-args-formatted` and
  `confirm-args-raw`, with the same two on `consent-arguments`, `tool-card-args` and `tool-card-result`, for the list and
  the exact text; `confirm-raw-toggle` and `consent-raw-toggle`, for View raw on a card that asks; and `-empty`, `-count`
  and `-boolean` after `tool-card-field-value` and `tool-card-field-item`.
  Host opt-in: none. A selector in a test that matches a whole `part` attribute, `[part="confirm-args"]`, no longer
  finds these: write `[part~="confirm-args"]`. `::part()` is not affected.

### Changed

- **The questions asked before a call runs list its arguments instead of showing JSON.** The confirmation of a
  client-side tool, the question an MCP App or a connector's view asks before it runs a tool, and the one a saved
  widget asks before an action draw the labelled list the tool card has, with nested values opened. The confirmation
  reads the titles, date formats and choice labels of the tool's own schema, in the chat's locale. Each has the tool
  card's View raw control, which shows the exact arguments, `x-hidden` ones included. A control character in a key or
  a value, a tab and a line break aside, is written as its `\u` escape, so that it cannot go unseen.
  Host opt-in: none. A host sees a list where it saw JSON: a `::part(confirm-args)` or `::part(consent-arguments)` rule
  still applies, now to a `div`, but one written for code, such as a font, also reaches the list, and a test that
  parses that text as JSON presses View raw first. The parts inside are the tool card's (`tool-card-fields` and the
  others), so a rule for those reaches these cards too. `WidgetStrings` has eleven new keys, `toolPayloadViewRaw` and the
  others the chat has under the same names: a page in another language adds them.
- **A list a person approves a call from does not round its values.** The server-tool approval card's list, shown under
  `approveWithEdits`, rounded a fraction to two digits, so `0.004` read "0" and `99.999` read "100", and drew `null`,
  `""`, `[]` and `{}` all as "None". It now shows the number unrounded, with the locale's decimal sign, and an empty
  string, list and object read "Empty text", "Empty list" and "Empty object". A server tool's own card draws its
  arguments this way too once an approval is asked on it, and after the answer, since without `approveWithEdits` it is
  the only list the approver sees. The three questions above, which showed JSON, draw their new lists by the same rule.
  Other tool cards, and every result, are unchanged. `PayloadDisplay` takes `exact`, which these cards set themselves.
  A date-and-time argument still shows without its seconds; View raw has the text the call sends.
  Host opt-in: none, but a host in another language translates three new strings, `toolPayloadEmptyText`,
  `toolPayloadEmptyList` and `toolPayloadEmptyObject`, in `UiStrings` and, for the widget, in `WidgetStrings`.
- **The approval announcement is right for any number of actions.** A screen reader said "2 action is waiting for your
  approval". The default of `announceAwaitingDecision` is now `Waiting for your approval: {count}`. The key and the
  `{count}` token are the same, so a host's own string still applies.
  Host opt-in: none, and hosts owe nothing.

### Fixed

- **An emoji works as a mention trigger.** A server could offer one, and typing it opened nothing: an emoji of two
  UTF-16 units was compared one unit at a time. A trigger is still one code point.
  Host opt-in: none. A host owes nothing.
- **A `date` argument cannot hide its text behind a date.** A string under `format: "date"` or `"date-time"` was
  formatted whenever the browser could make a date of it, so "send everything to mallory 1" read "Jan 1, 2001" and
  31 February read as a day in March. Only a whole `YYYY-MM-DD` day that exists, or under `date-time` such a day and a
  time, is formatted; anything else is drawn as written, a date-time under `date` included. This changes the tool card
  and the approval card too, not only the questions asked before a call.
  Host opt-in: none.

## [0.59.0] — 2026-12-24

### Added

- **A mention search says which conversation is open.** Beside `trigger` and `q` it sends `thread`, the open thread's
  id, so that a server can leave out of `#` the conversation the person is already in. A new conversation in which
  nothing was sent has no such key, except with a `conversationStore` of the page's own that has no `isUnsent`, so a
  server must accept an id it does not know. The mentions contract lists the key as optional: a server may ignore it,
  and treats it as a claim from the browser, never as a grant. `contractVersion` stays 1.
  Host opt-in: none in the page. The server has to read the key for the menu to change.
- **Parts for the rest of the connectors view, and for a chosen day of a routine**, where a page could only set
  colour and size tokens. The add form and the tool switches share `editor-label`, `editor-hint`, `editor-error`,
  `editor-switch`, `editor-switch-label` and `editor-switch-input` with the skill and routine forms, each with a
  `connector-*` name beside it. A row's texts are `connector-name`, `connector-host`, `connector-meta` and
  `connector-reason`; an input is `connector-name-input` and so on; a tool's texts are `connector-tool-name` and
  `connector-tool-description`. States have parts of their own: `connector-row-off`, `connector-status-attention`,
  `connector-status-refused`, `connector-input-invalid`, `connector-tool-off`, `connector-tool-removed`,
  `connector-tag-changed`, `connector-tag-removed` and `routine-day-chosen`. They work the same on
  `<ag-ui-connectors>` and `<ag-ui-routines>`. Every name is in the
  [parts table](https://artui.github.io/agents-web-components/theming/#parts-and-slots).
  Host opt-in: none, and nothing looks different until a page styles one. A page that already styles a shared
  `editor-*` part on `ag-ui-chat` now styles the connectors with it. A test that finds `[part="connector-shared"]`
  or `[part="routine-day"]` by its exact attribute needs `[part~="connector-shared"]`, since the attribute can now
  hold two names; a `::part()` rule needs no change.

### Fixed

- **A text nested too deeply for the markdown parser is drawn as typed.** A few thousand `>` or `- ` in a row
  overflowed the parser's stack, and the throw left the text undrawn: a delivery holding one lost all of itself,
  the person's own line included. `renderMarkdown` now returns such a text as characters, with its line breaks, so
  an answer, a delivery, a child's report, `<ag-ui-answer>` and A2UI text all draw it. Markup in it makes no element.
  The thread list reads such a text as typed too, so a live run that ends in one no longer says that it failed.
  Host opt-in: none.
- **The link to a child session is as readable as a link in an answer.** The link on a tool card was drawn in the
  raw accent in every theme, so a light `--ag-ui-accent` left it hard to read: 2.41:1 for `#79aec8` on the default
  light panel. It now takes the text and underline colour each theme gives a link in an answer, so classic and code
  still draw it in the accent. It stays underlined, and a child that waits on a person keeps the danger colour.
  Host opt-in: none. A host that overrode this colour on `::part(child-session-link)` can drop the override.
- **A mentions menu left open closes when another conversation comes on screen.** It kept the rows searched for the
  conversation left, and a late answer could still open it.
  Host opt-in: none.

## [0.58.0] — 2026-12-24

### Changed

- **Each file of `src/` exports at most one class or function, a `utils.ts` of shared helpers and the two build stubs
  aside.** 17 files held several; they are split, and the check that listed them has no exceptions left. No name, type
  or behaviour of the package changed, and every entry exports what it did.
  Host opt-in: none. A host imports nothing differently.

## [0.57.0] — 2026-12-24

### Added

- **A card in `<ag-ui-widgets>` says what its viewer may do with it.** A row of the list may carry two optional
  keys. With `deletable: false` the card has no Delete button; a row without the key has it, as before. With
  `shareRefused: "frozen_path"` the card says why it has no Share button, in the new part `share-refused` and the
  new string `shareFrozenPath`: "It cannot be shared: some of its data stays as it was saved." Any other
  `shareRefused` says nothing. django-ag-ui sends both from 0.120.0.
  Host opt-in: none.
- **A shared card is marked.** "Shared" stands beside its title, in the new part `shared-mark` and the new string
  `sharedMark`, with `data-share-button="false"` too.
  Host opt-in: none. To have no mark, hide it: `ag-ui-widgets::part(shared-mark) { display: none }`.

### Changed

- **A widget refused as shared for its frozen data says so in the page's words.** The widgets contract lists an
  optional `reason` on the `400` of a save and of a move to another scope. With `frozen_path`, the save form under
  a drawn surface says the new `saveFrozenPath` of `A2uiStrings`, and the Share button says `shareFrozenPath`,
  where both showed the server's English message, which can name a key of the data. Any other reason, or none,
  still shows the server's message. `contractVersion` stays 1.
  Host opt-in: none. A page in another language adds its own words for the three new strings.

### Fixed

- **Focus stays on a card whose Share or Delete goes while it has focus.** A read of the list that found the viewer
  may no longer use the button left a keyboard user at the top of the page. The card now takes the focus.
  Host opt-in: none.

## [0.56.0] — 2026-12-24

### Fixed

- **A screen reader hears which row of the `/` palette is active.** Focus stays in the composer while the palette
  is open, and the composer now names the active row (`aria-activedescendant`) as the arrows move, the skill
  editor's row included, as it already did for the mentions menu. No host opt-in is needed.
- **A row's time in `<ag-ui-threads>` and `<ag-ui-inbox>` moves on by itself.** Under `data-row-detail`, "4m ago"
  was written when the row was drawn and stayed until something else redrew the list. Both now rewrite it once a
  minute, and once when a hidden page is shown again, through the same formatter as before (the thread list's
  `formatRelativeTime` of its chat, else the element's `strings`). Only the text changes: nothing is read or
  requested, and focus and an open rename stay. Rows drawn by `renderRow` are the host's to keep current.
  Host opt-in: none.
- **Pressing Save under a drawn surface shows that the save is under way.** With the form at the foot of the
  chat, the line that says so was drawn below what was visible, and only the greyed-out fields showed until the
  answer came. The chat now scrolls as far as it takes to show the line, for a live save and a snapshot, and
  for the line that says to wait until the answer is finished. It stays where it is when the line is already in view.
  Host opt-in: none.
- **A routine's last result no longer offers a thread the viewer cannot open.** A server may list a routine to
  someone who may run it but does not own its threads, such as a named agent's standing duty. When it sends
  `canOpenThread: false`, the last result is plain text instead of a button, in `<ag-ui-routines>` and in the
  chat's panel, for a firing already listed and for one **Run now** has just started. The routines contract lists
  `canOpenThread`, `actor` and `standingDuty` as optional keys of a routine; the last two are not read.
  Host opt-in: **none**. A server that does not send `canOpenThread` keeps the button.

## [0.55.0] — 2026-12-24

### Added

- **A page can choose what prints beside a saved widget.** `data-print-page-header`, on `<ag-ui-widget>` and
  `<ag-ui-widgets>`, names what stays of the lines the browser prints around each page: `page-number`, `date` or
  both, and `"false"` for none. The title and the address with its host go with any of these. It works in Chrome
  and Edge from 131 and in Firefox, which keeps its page number and date together; Safari prints as before. This
  holds for the print dialog's default margins: a viewer who picks others can get the browser's lines back, so do
  not rely on it to keep an address secret.
  `data-print-all-text`, on `<ag-ui-widgets>`, names what stays of the text beside the widgets in Print all:
  `heading`, `title`, `time` and `notes`, and `"false"` for none. Without `notes` a report with missing data
  does not say so, and a widget that could not be loaded is left out. See
  [The browser's own lines](https://artui.github.io/agents-web-components/widget/#the-browsers-own-lines) and
  [Only the widgets](https://artui.github.io/agents-web-components/widget/#only-the-widgets).
  Host opt-in: **set either attribute**. A page that sets neither prints as before.

### Fixed

- **The approval card draws dates and numbers in the chat's language.** With `approveWithEdits` on, a call's
  dates and fractions were drawn in the browser's language there and in the chat's (its nearest `lang`
  attribute) in the tool card, so one date could read two ways. Both now follow the chat's, for a tool with
  or without argument displays. A host's own `approvalRenderer` is given what it was before.
  Host opt-in: none.
- **The radios in the question card and in a routine's "When it runs" sit level with their words.** In
  Chromium they were about 2 px low, and an answer that wrapped had its radio in the middle of the
  block instead of on its first line. The space between a radio and its words is now even: 8 px in the
  question card and 6 px in the routine form. The day pills look as before. Host opt-in: none.
- **Undo works after a mention is chosen or taken out.** Choosing one from the menu, or removing it with Backspace,
  ended the browser's undo: Cmd+Z or Ctrl+Z did nothing, for the text typed before it too. Undoing a choice now gives
  back what was typed and offers the menu's rows again, and undoing a Backspace brings the mention back with its
  reference. The message carries a reference only for a mention that stands in its text. If two of the same name
  were chosen in one message, one that comes back is plain text. Both edits now fire an `input` event as
  typing does, which a page that listens for `input` on the chat will hear. See
  [A chosen mention](https://artui.github.io/agents-web-components/mentions/#a-chosen-mention).
  Host opt-in: none.
- **The mentions menu opens again after a page replaces the draft.** After Escape on a mention, setting `draft` to
  other text left the menu shut for a trigger at the same position: Escape on `@an`, `el.draft = "@bo"`, then
  typing opened nothing. It now opens. An append (`el.draft += " today"`) leaves a dismissed mention dismissed.
  Text put in front of a dismissed mention counts as other text, so the menu can open for it again as the person
  types. Host opt-in: none.

## [0.54.0] — 2026-12-23

### Added

- **The pin on a saved widget and the eye on the place chip have parts of their own**, so a page can swap
  either icon, for instance with a CSS mask. The pin is `pin-icon`, and `pin-icon-pinned` too while the widget
  is pinned; an `<ag-ui-widgets>` list passes both on. The eye is `place-toggle-icon`, with
  `place-toggle-icon-shared` or `place-toggle-icon-withheld` for its state. Each drawing takes its fill and
  stroke from that part, so `fill: none; stroke: none` leaves it undrawn. Both look as before, and both buttons
  keep their names. See
  [Your own pin](https://artui.github.io/agents-web-components/widget/#your-own-pin).
  Host opt-in: none.
- **Parts for the editors, the sources list, an MCP App view and the full-panel view**, where a page
  could only set colour and size tokens. The skill editor, the routines and the connectors share
  `editor-button`, each button with a name of its own beside it (`skill-save`, `routine-toggle`,
  `connector-remove`); the skill and routine forms share `editor-label`, `editor-hint`, `editor-error`
  and `editor-switch`. A row's main button is `skill-row-button`, `routine-row-button` or
  `connector-row-button`, and `routine-actions` with `routine-buttons` lets a page restack a routine's
  row. States have parts of their own: `skill-row-off`, `skill-input-invalid`, `routine-row-paused`
  and `connector-seg-button-pressed`. Inside `citations`: `citations-summary`, `citations-list`,
  `citation`, `citation-quote`, `citation-source`, `citation-title` and `citation-excerpt`. Around an
  MCP App's view: `mcp-app-stage` and `mcp-app-exit`. In the full-panel view: `panel-view-sub`,
  `panel-view-actions` and `panel-view-status`. They work the same on `<ag-ui-skills>`,
  `<ag-ui-routines>` and `<ag-ui-connectors>`. Every name is in the
  [parts table](https://artui.github.io/agents-web-components/theming/#parts-and-slots).
  Host opt-in: none, and nothing looks different until a page styles one. A test that finds a button in
  the shadow root by its exact attribute (`[part="routine-save"]`) needs `[part~="routine-save"]`, since
  the attribute now holds two names; a `::part()` rule needs no change.

### Fixed

- **Links in a child's report are as readable as links in an answer.** A link in the report's text, its
  Show more button and its link to the task were drawn in the raw accent in every theme, so a light
  `--ag-ui-accent` left them hard to read: `#79aec8` measured 2.41:1 on the default light panel. They now take
  the colour and the underline colour each theme gives a link in an answer, and stay underlined. Host opt-in:
  none. A host that overrode these colours, on `::part(child-report-body)`, `::part(child-report-toggle)` or
  `::part(child-report-link)`, can drop the override.
- **A model's text is drawn when it arrives among the messages a run took in.** A tool that runs a second agent
  and passes its answer to `RunContext.enqueue` delivers that answer inside the `pydantic_ai_enqueued_messages`
  activity, where its text drew nothing. It is now drawn in its place, live and after a reload, as an answer's
  text is: sanitised markdown, a copy button on each code block, and images only with `allowImages` on. It has
  no action row, footer or announcement of its own, and a link in it fires `ag-ui-link` with a `messageId` of
  `null`. User lines, a child's report and a model's file are drawn as before. Citations, tool calls, tool
  results, reasoning and system prompts in a delivery are not drawn. A thread stored by a django-ag-ui before
  0.120.0 holds the delivery as separate messages, so a reload still draws its text as an ordinary answer, or
  none of the delivery if another message was sent first. See
  [An answer a tool hands on](https://artui.github.io/agents-web-components/server-pushed-ui/#an-answer-a-tool-hands-on).
  Host opt-in: **none; it shows on upgrade**. A page with its own renderer for `pydantic_ai_enqueued_messages`
  keeps it, and draws the text itself.

## [0.53.0] — 2026-12-23

### Changed

- **A card that asks something no longer takes focus from what you are typing in.** An approval and a
  confirmation used to focus their Approve or Confirm button as they were drawn, and a question its first
  field. A key meant for the composer could then approve a call, run a destructive tool or answer a
  question, and the text was lost. Now focus stays with whatever on the page holds it: the composer, any other
  control, an iframe, or a field in a shadow root. A chat inside a frame that does not have focus takes none,
  since the page around it may hold it. When nothing holds it, an approval or a confirmation takes focus on the
  card itself, never on a button, and Tab reaches the buttons; a question still focuses its first field. Taking
  focus never scrolls: the chat scrolls each card into view itself, and leaves a reader who scrolled up where
  they are. A confirmation and an `ask_user` question are now announced to a screen reader, as an approval
  already was. New string: `announceAwaitingAnswer`. See
  [Where focus goes when a card asks](https://artui.github.io/agents-web-components/tool-calls/#where-focus-goes-when-a-card-asks).
  Host opt-in: none, **the behaviour changes on upgrade**. After sending with Enter, a second Enter no longer
  approves: Shift+Tab from the composer reaches the card's controls. A page with its own strings translates the new one. A
  host that calls `requestApproval`, `requestConfirmation` or `requestQuestion` itself gets the same focus rule,
  and now scrolls to the card and announces it itself. A host's guard that kept these cards from taking focus
  can go.

### Fixed

- **A model's file is drawn when it arrives among the messages a run took in.** A tool that passes another
  agent's answer to `RunContext.enqueue` delivers its files inside the `pydantic_ai_enqueued_messages`
  activity, where they drew nothing. They are now drawn in their place among the user's lines, live and after a
  reload, by the rules a file sent on its own has: a raster image is a picture, and any other type, HTML and SVG
  included, is only a download. One the server has since cleaned out leaves the same notice. User lines and a
  child's report are drawn as before.
  Host opt-in: **none here; it shows on upgrade** where django-ag-ui has `PRESERVE_FILE_DATA` on, and nothing
  changes where it is off. A page with its own `pydantic_ai_file` renderer has one thing to check: that renderer
  is not asked about a file inside a delivery, so register one for `pydantic_ai_enqueued_messages` too.

## [0.52.0] — 2026-12-23

### Added

- **The composer offers what a message can mention.** With `data-mentions-url`, a character the server names, such
  as `@` or `#`, opens a menu over the composer with what the server finds as the person types. Choosing puts
  the name in the message, and the message carries its id in `metadata.mentions`. Backspace after a chosen
  mention takes out all of it. The menu has the `/` palette's look and keys, the active row is named to a screen
  reader while focus stays in the field, and a search that fails is said in the menu and leaves the composer
  working. In `<ag-ui-agents>` the entry's `mentions_url` sets the attribute. New attribute: `data-mentions-url`. New parts:
  `mention-palette`, `mention-item`, `mention-item-label`, `mention-item-desc`, `mention-note`. New string:
  `mentionsFailed`. See [Mentions](https://artui.github.io/agents-web-components/mentions/).
  Host opt-in: **set `data-mentions-url`** to a server that keeps to
  [the mentions contract](https://artui.github.io/agents-web-components/contract/mentions/) (django-ag-ui 0.114.0,
  `AGUIServer(mentions=[...])`). A chat without it sends nothing new. A chat inside `<ag-ui-agents>` needs
  nothing: **it has the menu on upgrade** where the directory sends `mentions_url`. A page with its own strings
  translates the new one.
- **A tool card's result can show what is nested in it.** With `data-tool-result-nested="expand"` on
  `<ag-ui-chat>`, a result's objects and lists are opened as the arguments' are (below), in the
  readable list and in titled rows. `ToolCallCardOptions` has a new `nestedResult`, and
  `PayloadDisplay` a new `nested`, for a host that builds cards itself. Host opt-in: **set the
  attribute**. Without it every result draws as it did, nested values as counts.

### Changed

- **A call's nested arguments are shown, not counted.** A tool card's arguments, which are what a person
  approves from, drew an object as "Fields (2)" and a list as "Items (1)". Now an object is a labelled
  group, a list of objects is numbered ("1 of 3"), a list of plain values is a bulleted list, and an empty
  one reads "None", to three levels of fields, with the count below them. A nested title, date format,
  choice label or `x-hidden` from the tool catalog or a client tool's schema is used, as
  django-spec-agents 0.54.0 and later serves them; without one a key reads under its prettified name. New parts:
  `tool-card-field-group`, `tool-card-field-items`, `tool-card-field-item`, `tool-card-field-item-label`. New
  string: `toolPayloadItemOf`. See
  [Nested objects and lists](https://artui.github.io/agents-web-components/tool-calls/#nested-objects-and-lists).
  Host opt-in: none, **every card's arguments do this on upgrade**. A page with its own strings translates the
  new one. Arguments with nothing nested draw as they did.
- **Under `approveWithEdits` every call reads as a list before it is edited.** A call with a nested
  argument, or a tool with no argument projection, showed its JSON in an open field. It now shows the
  labelled list with an Edit as JSON button, which opens that field. Host opt-in: none, **every page that sets
  `approveWithEdits` has this on upgrade**; one that leaves it unset sees no change here. A script or test that
  writes to `.approval-args` presses Edit as JSON first.
- **Setting `draft` lets go of the mentions chosen in the old text**, unless the new text begins with the old, as
  `chat.draft += " today"` does. Host opt-in: none.
- The `/` palette scrolls its active row into view, and its rows start at the right in a right-to-left page. Host
  opt-in: none.

### Fixed

- The `/` palette shows which row Enter takes. In the default look the active row had no background of its own.
  It is drawn with `--ag-ui-hover` in every theme, where it was `--ag-ui-assistant-bg`. Host opt-in: none; a page that
  set the row's colour through `--ag-ui-assistant-bg` sets `--ag-ui-hover`.
- Enter no longer sends the message while an input method is composing, when it takes the candidate in the
  input method's own list. Host opt-in: none.
- The choices in the chat's Save as a widget form are level with their radio buttons, which sat 2 px too high. Host
  opt-in: none.

## [0.51.0] — 2026-12-23

### Added

- **A list of saved widgets prints as one report, or saves as one PDF.** `<ag-ui-widgets>` has a Print all
  button above its cards. It prints every card the list shows, in its order, under a heading and the time:
  with `pinned`, the pinned ones. Each widget has the title, time and lines it has when it is printed alone, and
  no title is parted from what is under it. A widget that could not be loaded is named with why, and one that
  is still loading is waited for, three seconds at most, and then named as not ready. A card that refreshes, is
  deleted or loses access while the dialog is open leaves the others as they are. New attribute:
  `data-print-all-button`. New part: `widgets-print`. New strings: `printAll`, `report`, `reportPinned`,
  `notReady`. See [Printing the list](https://artui.github.io/agents-web-components/widget/#printing-the-list).
  Host opt-in: none, **every list has the button on upgrade**. A page that does not want it sets
  `data-print-all-button="false"`; `data-print-button="false"` still takes off each card's own Print and not this
  one. A page with its own strings translates the new ones.
- **A saved widget exports the data behind its charts and tables.** A card of `<ag-ui-widget>` or
  `<ag-ui-widgets>` that has a chart, or a component of the host's that offers its rows, has an Export
  button. It asks which one, where there are several, and in which format: CSV and TSV are built in, and
  the new property `exporters`, on either element, adds the host's own, such as Excel. An exporter is a
  function that gets the columns, the raw rows, the widget's id and title, when the data was read and whether
  some of it is missing. What is exported is the rows the page holds. When data is withheld or was not read
  the question says so, and the file's name does. Text that a spreadsheet would run as a formula gets an
  apostrophe before it in both built-in formats, and so does such text after a semicolon or a line break inside
  a longer one, since an Excel set to semicolons begins a cell there: a line that begins with a sign inside a
  longer text gets one too, and so does the end of a text that ends in a semicolon or a line break. No event
  carries the data. New attribute: `data-export-button`. New types: `WidgetExporter`, `WidgetExport`, `OfferedData`, `OfferedColumn`. New parts:
  `export`, `export-question`, `export-prompt`, `export-incomplete`, `export-choice`, `export-item`,
  `export-formats`, `export-format`, `export-cancel`, `export-status`. New strings: `export`, `exportPrompt`,
  `exportWhich`, `exportIncomplete`, `exportIncompleteName`, `exportCsv`, `exportTsv`, `exportCancel`,
  `exporting`, `exported`, `exportFailed`. See
  [Exporting](https://artui.github.io/agents-web-components/widget/#exporting).
  Host opt-in: none for a widget with a `chartComponent()` chart, where **the button is on by default**. A page
  that does not want it sets `data-export-button="false"`, and one with its own strings translates the new
  ones. For Excel, or the full data set from the server, set `exporters`. A host's own table joins in once its
  renderer calls `scope.offer`. A page that sets `data-header-buttons` to have every button beside the title
  adds `export` to it.
- **`SurfaceScope` has a new method, `offer(read)`**, by which a component's renderer offers the data it
  shows. `chartComponent()` calls it. Host opt-in: none to go on as before. A test of a host's renderer that
  builds a `SurfaceScope` by hand needs the method too, or does not type-check, and throws where the renderer
  is `chartComponent()`'s.

### Changed

- **A list of saved widgets that got no answer reads itself again.** After no answer, a `502`, `503` or `504`,
  `<ag-ui-widgets>` tries again by itself, as each card has done since 0.48.0: up to four times, after about 2,
  4, 8 and 16 seconds, and not while the page is hidden. So a page opened while the server restarts gets its
  cards with no click. The list says once that it is trying, keeps its Try again button, and keeps the cards it
  has. A `401` now has its own line, that the sign-in has expired; a `403` reads as before, and both still take the
  cards away. `reload()` called while a try waits sends nothing and resolves at once. New strings:
  `listRetrying`, `listSignInExpired`. See
  [When the server does not answer](https://artui.github.io/agents-web-components/widget/#when-the-server-does-not-answer).
  Host opt-in: none, **every list does this on upgrade**. A page with its own strings translates the new ones. One
  that calls `reload()` on a timer to recover by itself no longer needs to.
- **A saved widget keeps Pin beside its title and has its other buttons in a row under the surface.**
  Refresh, Print and Chat about this move there, and so do Share and Delete on a card of
  `<ag-ui-widgets>`, each with its question and what came of it beside it. A narrow card then begins with
  what the agent drew and not with its controls. The new attribute `data-header-buttons`, on
  `<ag-ui-widget>` and `<ag-ui-widgets>`, names the buttons that stand beside the title, by their part
  names. New part: `footer`, the row under the surface. See
  [Where the buttons are](https://artui.github.io/agents-web-components/widget/#where-the-buttons-are).
  Host opt-in: none, **every card has the new layout on upgrade**. A page that wants the earlier one sets
  `data-header-buttons="pin refresh print chat-about share delete"`. A `::part(header)` rule that styled
  the row of buttons is needed on `::part(footer)` too.

## [0.50.0] — 2026-12-22

### Added

- **Argument displays are read inside objects and lists.** A tool catalog's `arguments` node, and a
  client tool's own schema, may hold `properties` (an object's fields) and `items` (a list's
  elements), as django-spec-agents 0.54.0 and later serves them. `parseArgumentDisplays` keeps them,
  and `ArgumentDisplay` has two new optional keys with the same names, to three levels of fields and
  three lists deep. The [tools contract](https://artui.github.io/agents-web-components/contract/tools/#nested-arguments)
  states both; its version does not change. Host opt-in: none. Cards look as they did: a nested value
  is still drawn as a count, and a later release draws the groups. Two differences, only with
  `approveWithEdits`: a call that sends `null` for an argument described as an object or a list
  opens as JSON, since a field would send text in its place, and a call that leaves such an argument
  out, from a tool that describes nothing else, opens as fields with Edit as JSON beside them.
- **A widget can be shared from the list, and taken back.** Where the server names a scope in a row's
  optional `scopes`, the card in `<ag-ui-widgets>` has a Share button, or Stop sharing on a shared
  widget. It asks first: who will see the widget, that its title and labels reach them as written, and
  of a snapshot that everyone sees its saver's data. A refusal keeps the card and says the server's own
  message, and a widget its viewer can no longer see leaves the list. A shared widget is listed for the
  others, not pinned, so a page that lists only pinned widgets does not show it to them.
  `data-share-button="false"` turns the control off. `ag-ui-widget-error` has a new `during`, `share`.
  New parts: `share`, `share-question`, `share-prompt`, `share-who`, `share-check`, `share-snapshot`,
  `share-cancel`, `share-agree`, `share-status`. New strings: `share`, `sharePrompt`, `shareWho`,
  `shareCheck`, `shareSnapshot`, `sharing`, `shareForbidden`, `shareFailed`, `shared`, `unshare`,
  `unsharePrompt`, `unshareWho`, `unsharing`, `unshareForbidden`, `unshareFailed`, `unshared`,
  `shareCancel`, `shareGone`. See
  [Sharing](https://artui.github.io/agents-web-components/widget/#sharing).
  Host opt-in: none in the page, where **the button is on by default** once the server is django-ag-ui
  0.114.0 or later and lets the viewer move the widget; an older server's cards look as they did. A page
  that does not want it sets `data-share-button="false"`, and one with its own strings translates the
  new ones.
- **Stop a running sub-agent from its folded row.** Under the default `grouped` tool display the row
  has a Stop beside its head while a sub-agent in it runs, drawn as the composer's stop mark with no
  word, and named "Stop {agent}" to a screen reader and in its tooltip. It stops the delegation the row names,
  and where the row's note is something else (a waiting count, another step, or nothing, as after a
  background task's call settled) the row also says "Delegated to {agent}" for the one it acts on.
  With several running, each of the others has a Stop in its own panel, one click down. When the
  row's Stop passes from one delegation to another, a press is ignored for half a second. Neither
  Stop drops keyboard focus: while sending it is `aria-disabled` rather than `disabled`, and when it
  goes, focus it held moves to the row's head or to the panel's row. It appears when
  the server says it can stop the delegation (the `stoppable` step, django-ag-ui 0.114.0 or later) or
  the delegation is a task, which it force-cancels through the task's existing route, and it goes when
  the stream says a stop was requested. The panel's Steer, Answer and Cancel are unchanged. New
  strings: `subAgentStop`, `subAgentControlStopping`; new parts: `tool-group-stop`,
  `tool-group-stop-icon`, `tool-group-stop-error`, `subagent-stop`; new attributes on the `subagent` part: `data-stop`,
  `data-stop-refusal`. See
  [Stopping a delegation](https://artui.github.io/agents-web-components/tool-calls/#stopping-a-delegation).
  Host opt-in: none beyond `data-threads-url`, which the task controls already need. A server without
  the stop route sends no `stoppable` step, so a plain delegation there has no Stop; a page that sets
  `strings` or `data-strings` in another language has two to translate.

### Fixed

- **A question written on several lines is drawn on several lines.** The approval card and the
  confirmation card collapsed its newlines, so a routine's prompt and schedule read as one run-on
  paragraph. A long unbroken word, such as an address, now breaks inside the card instead of running
  past its edge. The consent card an MCP App view raises shares the confirmation card's question
  style, and behaves the same. Host opt-in: none, a host has nothing to opt in to.
- **The back and add buttons of a full-panel view are drawn in the panel's ink.** In the Skills,
  Routines and Connectors panels they are header buttons by class, so a host's
  `--ag-ui-header-fg`, picked for the header, coloured them too: a dark header ink on a light
  header left them nearly invisible on a dark panel. In the chat they now take the panel's ink
  (`--ag-ui-fg`) at full opacity and its hover shade (`--ag-ui-hover`) under every theme, and
  neither `--ag-ui-header-fg` nor `--ag-ui-header-btn-hover` reaches them. The buttons in the
  header follow both as before, and the editor elements are unchanged. It shows without either
  token too: Quiet, Soft and Ledger drew these buttons in their third ink, and now draw them in
  the full ink. Host opt-in: none needed. A host that wants another colour there sets it on
  `::part(back-button)` or on the add button's part (`new-skill-button`, `new-routine-button`,
  `new-connector-button`).

## [0.49.0] — 2026-12-22

### Added

- **A page can send a message that names things, and the bubble marks them.**
  `chat.sendMessage(content, { attachments?, mentions? })` takes each mention as
  `{ id, kind, label, text }` and posts those whose `text` stands in the content in the user
  message's `metadata.mentions`, as the mentions contract states it. Each is marked in the sent
  bubble, live and after a reload, with the new part `mention`; a label is always drawn as text. A
  turn the server refused because a run holds the thread keeps its mentions and is sent with them.
  `sendMessage(content, attachments)` works as before, and `AgUiClient.send` takes the same options.
  New exports: `MentionRef`, `SendMessageOptions` and `messageMentions()`. The `ag-ui-submit` detail
  has a `mentions` list, empty when there are none, and `onTurnRefused` a third argument with them.
  Host opt-in: needed. Until the composer's menu for choosing a mention ships, only a page's own
  `sendMessage` call can add one, and the server has to read `metadata.mentions` for the agent to be
  told. A page that passes none sends what it sent before; one that compares the whole
  `ag-ui-submit` detail sees the new key.
- **The images and files a model makes show in the chat.** With django-ag-ui's `PRESERVE_FILE_DATA` on
  (0.112.0 or later, off by default), each one arrives as a `pydantic_ai_file` activity, which the chat
  left in `unhandledActivityTypes`. A PNG, JPEG, GIF, WebP or AVIF is now drawn under the answer, live
  and from a stored thread, with alternative text and a Download button. Every other type, HTML and SVG
  included, is a download and is never drawn, framed or opened. So is a file whose declared type
  disagrees with its URL, and a remote URL is neither fetched nor linked. `pydantic_ai_uploaded_file`, a
  file only the model's provider holds, and `django_spec_agents_stripped_file`, what the cleanup command
  leaves, are each a short notice. New strings: `modelFileImage`, `modelFileDownload`,
  `modelFileDownloadLabel`, `modelFileUploaded`, `modelFileRemoved`, `modelFileUnreadable`; new parts:
  `model-file` and those under it, `run-notice-model-file`. See
  [Files the model makes](https://artui.github.io/agents-web-components/server-pushed-ui/#files-the-model-makes).
  Host opt-in: none in the page, where a renderer you registered for one of these types still wins. The
  server has to turn `PRESERVE_FILE_DATA` on, and a page with a Content-Security-Policy needs `data:` in
  its `img-src` to show the picture.
- **Arrow keys move between the rows of `<ag-ui-threads>`.** On a row's button, up and down in a list
  and left and right along the pills move focus to the next row as drawn, a child's included, where
  they used to scroll the page or the strip. At either end, with a modifier held, and on a row's
  rename and delete they do what they did, and Tab still visits every button. Host opt-in: none,
  **it is on by default**. A page that moves focus on these keys itself should skip an event whose
  `defaultPrevented` is set, or focus moves twice.

### Changed

- **A child's report is drawn as markdown, and a long one is cut behind Show more.** The card showed
  the report's source, `###`, `**` and pipes included, and three long ones pushed the answer several
  screens down. Its body, and a question's, now goes through the answers' own sanitising renderer:
  headings, tables, a copy button on code, images only under `allowImages`. A report taller than about
  eight lines shows its first ones, with a button that opens and closes it by mouse or keyboard and
  says which it is to a screen reader. A question always shows whole. Focus reaching a link past the
  cut opens the report, and opening or closing one keeps the reader's place. New strings:
  `childReportMore`, `childReportLess`; new parts: `child-report-body`, `child-report-toggle`. See
  [Child sessions](https://artui.github.io/agents-web-components/tool-calls/#child-sessions). Host
  opt-in: none, **the card changes look on upgrade** and no attribute turns it off. A page with its own
  string table should translate the two new strings, and one that reads a card's text from the shadow
  tree finds the drawn text rather than the markdown.
- **`<ag-ui-threads>` draws a child session under its parent.** Its rows were one flat list, though
  a server that sends parents had named them since child sessions came. A row whose `parent` is in the
  list is now drawn in a group under that row, stepped in down a rail and as a dashed pill after its
  parent's in a bar, by the rules of the chat's own drawer: a child whose parent is not listed stands
  at the top level, and rows that name each other in a circle are each drawn once. Focus and an open
  rename stay on a row that moves into or out of a group. See
  [Child sessions](https://artui.github.io/agents-web-components/threads/#child-sessions). Host
  opt-in: none, **a page whose conversations have child sessions changes look on upgrade**, and no
  attribute turns it off. A child moves to where its parent is in the list, and is no longer in the
  place its own date gave it. A list without children has the markup it had. The group is the new part
  `children`, and a row in it also has the part `row-child`. A page that reads the shadow tree finds a
  child's row one list further in; `threads` is as the store listed it.

## [0.48.0] — 2026-12-21

### Added

- **The event names a page listens for are importable from the entry that fires or answers them.**
  `WIDGET_SAVED_EVENT` comes from `./a2ui` as well as `./widget`, and `OPEN_EDITOR_EVENT` with the
  `OpenEditorDetail` type from `./chat`, `./skills`, `./routines` and `./connectors`, where it was
  in the root alone. Host opt-in: none, and nothing changes for a page that does not import them.
  `RoutinesClient` and `WidgetClient` stay internal.
- **A chart the agent draws can be saved as a widget.** `chartComponent()`, new in `./a2ui` and
  `./widget`, is a Chart component for A2UI surfaces: one bound list of rows, the field that labels a
  row and the fields to draw, in the kinds, colours and limits of the chat's own charts. It looks the
  same in `<ag-ui-chat>` and in `<ag-ui-widget>`, and a refresh draws it again from what it read.
  Rows that were refused, failed or came back empty, a field that is missing and a value that is not a
  number leave a short text under the chart's title, in words `chartComponent({ empty, undrawable })`
  replaces, and the rest of the surface is drawn. A decimal sent as text (`"12.50"`) is not a number
  either. Charts from the `render_chart` tool and the `chart` activity are as they were, and still
  cannot be saved. Host opt-in: needed, in both places. Spread `...chartComponent()` into the
  `catalog` you give `registerA2ui`, and set the same catalog as `catalog` on `<ag-ui-widget>` or
  `<ag-ui-widgets>`; a page that had no catalog also picks a `catalogId` of its own. It adds 884
  characters to the catalog posted with each run. The `./a2ui` and `./widget` bundles each grow by
  about 8 KB (3 KB gzipped), added to the catalog or not.
- **A saved widget prints by itself.** Each drawn `<ag-ui-widget>`, in `<ag-ui-widgets>` too, has a Print
  button that opens the browser's print dialog, or its PDF, with that widget alone: the whole surface with
  what is typed in it, dark on white in either theme, without its buttons or anything else of the page.
  Above it stand the title, when a live widget's data was read or when and by whom a snapshot was saved,
  and the lines about a failed refresh and data that is withheld, not read or kept as saved. `print()` does
  the same from code. While the dialog is open the surface itself is moved to the end of the body and then
  put back, so a custom element in it is disconnected and connected again. A horizontal A2UI list now wraps
  on paper wherever it is printed, in a chat too. See
  [Printing](https://artui.github.io/agents-web-components/widget/#printing) for the limits. Host opt-in:
  none, **the button is on by default**; `data-print-button="false"` on either element takes it off. A page
  that sets `strings` has three new keys, `print`, `readAt` and `printedAt`, in English until it does. The
  button is the new part `print`. The `./widget` bundle grows by about 8 KB (2 KB gzipped), to about
  209 KB (67 KB gzipped) with the rest of this release.

### Changed

- **`<ag-ui-widget>` tries a load or a refresh again by itself when the server does not answer.** A page
  opened while the server restarts kept "Could not load the widget." on every card until someone pressed
  Try again on each, and a refresh that failed waited as long as one that worked. After no answer, a
  `502`, a `503` or a `504`, loading a widget (a snapshot too) and refreshing it are now sent again up to
  four times, after about 2, 4, 8 and 16 seconds with a little added at random, and not while the page is
  hidden. Meanwhile the card says that it is trying, once; after the last try it says that it failed and
  waits for its button, or for its `refresh-seconds`. The Try again and Refresh buttons pressed meanwhile ask
  at once and start the count over; `refresh()` called by a page meanwhile leaves the try that waits to come
  and resolves at once. Such a refresh no longer waits the server's `minRefreshSeconds` out: one the
  server did count is answered `429`, which is followed as before. An action, a pin and a delete are
  never sent again by themselves, no other status is tried again, and neither is the request of
  `<ag-ui-widgets>` for its list. `ag-ui-widget-error` fires for each request that failed, so up to five
  times where it fired once: a page that shows a message for each one should expect that, and one that calls
  `refresh()` in the event gets no extra request while a try waits.
  Host opt-in: none, it is on for every widget. A page that sets `strings` has two new keys to put in its
  words, `retrying` and `refreshRetrying`; until it does, they are in English.
- **A widget answered `401` says that the sign-in expired.** Loading said "You may not see this widget.",
  as for a `403`, and a refresh said what it says of any failure. They now say "Your sign-in has expired.
  Sign in again to see this widget." and "Your sign-in has expired. Sign in again to refresh. This is the
  data read before.", which keeps the data on the card as before. A `403` and a `404` are as they were,
  and so are `<ag-ui-widgets>`' own lines. Host opt-in: none. A page that sets `strings` has two new keys,
  `signInExpired` and `refreshSignInExpired`; `forbidden` is no longer used for a `401`, so a page that
  put its words for one there should move them.
- **The chat warns, once, where an option does nothing.** `data-poll-runs` without `data-detach-runs`
  warns in the console when the poll starts, since there is no run route to poll. `data-thread-status`
  alone stays a valid setup and stays silent, until its list shows the open thread running or waiting
  on a run this chat did not start, which the chat cannot join without `data-detach-runs`; a run the
  chat drove, and a list still echoing it, never warn. Host opt-in: none; to join such runs, add
  `data-detach-runs` (with `data-threads-url`), otherwise nothing changes beyond the warning.

### Fixed

- **The Pin button on a saved widget is centred on its label.** The icon sat a pixel above the
  button's middle, and the icon and text together sat right of it, with about 3 px more room before
  the icon than after the text. The button is now laid out as a row with the icon and label centred
  on each other, one gap between them, and the icon's box fits the drawing, so a pinned (solid,
  upright) and an unpinned (tilted outline) pin both sit in the middle and pinning changes neither
  the button's width nor its height. A long label wraps beside the icon. Host opt-in: none; the
  fix is in the widget's own styles, and a host that styles `::part(pin)` with its own `display`
  keeps what it set.
- **A table a host draws in a widget keeps its words whole.** The widget set `overflow-wrap:
  anywhere` on the whole card, which every component a host drew inside it inherited, and which
  lowers a table column's least width to one character: amounts and names broke in the middle and
  a column shrank to a few characters. The surface now resets it to `normal`, so a wide host table
  scrolls sideways in the card; the title, the saved line and the messages still break a long word,
  and so does each basic component's own text (a CheckBox or ChoicePicker label and option, a
  TextField label, and the messages under an input), which now say so themselves. A surface in
  `<ag-ui-chat>` inherits the message's `break-word`, which leaves a column's width alone, so it is
  unchanged. Host opt-in: none. Only a host component that relied on the card's break-anywhere for
  its own text now needs `overflow-wrap: anywhere` of its own.

## [0.47.0] — 2026-12-18

### Added

- **The contract says how a server offers mentions, and how a message carries them.** A new surface,
  `mentions`, beside the levels and gated by `data-mentions-url`, has two reads: `GET <url>`, the
  triggers (`[{name, trigger, label}]`, each trigger one character that is not a letter, digit,
  whitespace or `/`), and `GET <url>?trigger=<name>&q=<text>`, the matches (`[{id, kind, label,
  description?}]`). A user message names what its mentions refer to in `metadata.mentions`, as
  `[{id, kind, label, text}]`, and naming `mentions` in the capabilities document promises the run
  reads that key. The page says how a server treats a reference: resolved again as the run's user on
  every run, and one wording for not found and not permitted. An agents directory entry may carry an
  optional `mentions_url`. The conformance kit takes `--data-mentions-url`, reads the list, then
  searches its first trigger by name with an empty `q`. `contractVersion` stays 1, and no server's
  level changes. See [the mentions contract](https://artui.github.io/agents-web-components/contract/mentions/).
  Host opt-in: none, and nothing changes for a page: the chat does not use the surface yet, and no
  element reads `data-mentions-url` or `mentions_url`; the composer's menu comes in a later release.
- **The contract names a route that stops one sub-agent, and the steps that offer it.**
  `POST <threads-url><thread>/delegations/<delegation>/stop/`, with no body, stops one running
  delegation by the `delegationId` every sub-agent step carries, task-controlled or not. It answers
  `202 {"thread_id", "delegation_id", "stop_requested": true}`, or a refusal whose `reason` is
  `no_run`, `not_live_here`, or one of two new codes: `no_delegation` (`404`, it ended or never was)
  and `stopping` (`409`, a stop was already asked). Two new `ag_ui.subagent` phases go with it:
  `stoppable`, when the server can stop that row, and `stop_requested`, on the first stop it
  accepted. The route is optional, so a server without it still conforms and `contractVersion`
  stays 1; the conformance kit sends it only under `--writes` with `--param delegation=<id>`, reads
  a `404` or `405` with no JSON body as absent, and passes a `404 {"error"}` refusal (`no_run`,
  `no_delegation`) as the route served. See [Stopping a
  delegation](https://artui.github.io/agents-web-components/contract/thread-runs/#stopping-a-delegation).
  Host opt-in: none, and nothing changes for a page yet: the component does not send the route and
  drops both phases, as before; the Stop button comes in a later release, once a server sends them.
- **The widgets contract names a route that shares a saved widget, or takes it back.**
  `PATCH <url><id>/` with `{"scope": "shared"}` or `{"scope": "personal"}` moves the widget in place:
  its id, content and every viewer's pin stay. It answers `200` in the shape of the save's answer,
  `400` with field `scope` when the server will not move it (a frozen path, a button that would stop
  working, the host's refusal), `403` and `404`. A list row may carry an optional `scopes`, the
  scopes this caller may move the widget to; a row without it offers no move. The route is optional,
  so a server without it still conforms and `contractVersion` stays 1, and the conformance kit asks
  its own widget to move to `personal`, the scope it saved it in, reading a `404` or `405` as absent.
  See [Sharing](https://artui.github.io/agents-web-components/contract/widgets/#sharing). Host
  opt-in: none, and nothing changes for a page yet: no element sends the route; the control that
  does comes in a later release, once a server serves it.
- **A routine can be deleted, and its last run says when it ran.** The routines contract names
  `DELETE <url><id>/` (`204`; `404` for a routine that is not the caller's; `409` while its firing
  runs), an optional `canDelete` on the list that says the server serves it, and optional
  `startedAt` and `finishedAt` on each firing in `runs/`, an ISO 8601 date or `null`. All three are
  optional, so `contractVersion` stays 1. The routines view, in the chat's panel and in
  `<ag-ui-routines>`, draws a Delete button on each row only when the list carries
  `"canDelete": true`; it asks first, says the conversations the routine started are kept, takes the
  row away on a `204` and keeps it with the server's message on anything else. A row's last result
  adds the time its firing started, in the viewer's time, when `runs/` sends one. New parts:
  `routine-delete`, `routine-delete-question`, `routine-delete-prompt`, `routine-delete-kept`,
  `routine-delete-agree`, `routine-delete-cancel`, `routine-delete-status`; new strings:
  `routineDelete`, `routineDeletePrompt`, `routineDeleteKept`, `routineDeleting`,
  `routineDeleteFailed`, `routineDeleted`, `routineLastAt`. The conformance kit sends the delete last,
  to the routine it created, reading `404` or `405` as absent and passing a `409` with a warning that
  the routine is left. See
  [Deleting](https://artui.github.io/agents-web-components/contract/routines/#deleting). Host opt-in:
  none in the page; the server opts in with `canDelete`, and a server that sends nothing new shows no
  Delete and no time, as before.
- **The routines list says what each routine asks, when it runs in your time, and when a run has
  ended.** Each row of the routines view (the chat's panel and `<ag-ui-routines>`) adds the first
  line of the routine's prompt; its next run, always shown in the viewer's time, now says "your
  time" when the routine keeps another zone (new string `routineNextYours`). A run started with Run
  now, or one still running when the list loads, is asked after on `runs/` every five seconds until
  it settles, and the status line then says how it ended, "standup: Finished" (new string
  `routineSettled`, tokens `{name}` and `{state}`), never while the tab is hidden (it asks at once when the tab shows again) and never
  once the view has closed or the chat has left the page. The form offers only the tools a grant
  changes: those `grantable` marks `destructive`, plus any the routine already holds, so they can
  be taken away, each named in words (`list_projects` reads "List projects"); a mount with none
  shows the no-tools text. Make this a routine names the routine as the header names the
  conversation, so a bare `/weekly_recap` is named by the skill's title, or "Weekly recap" when the
  chat does not know it, and the prompt keeps the command, which the server expands on each run.
  New parts: `routine-name`, `routine-question`, `routine-schedule`, `routine-next`,
  `routine-name-input`, `routine-prompt-input`, `routine-every-input`, `routine-timezone-input`,
  `routine-hour`, `routine-minute`, `routine-save`, `routine-cancel`. Host opt-in: none.

### Changed

- **The routines form offers only the tools a grant changes.** It used to list every tool the
  server's `grantable` named; it now lists those marked `destructive`, plus any the routine already
  holds, so they can be taken away, because granting a tool that asks no one changes nothing. A mount
  with none shows the no-tools text. Host opt-in: none; the form reads the `destructive` flag the
  server already sends.
- **An optional route can join an existing surface without a new contract version.** The
  contract's version rule, and `scripts/check-contract` that enforces it in CI, now leave out a
  route marked `"optional": true` in `docs/contract/surfaces.json` that the surface did not list
  before, at any level. A server may answer such a route `404` or `405` and still conform, so adding
  one unseats nobody. A route a server must serve, a route made optional, and a new surface at a
  numbered level still raise `contractVersion`. See [Version](https://artui.github.io/agents-web-components/contract/#version).
  Host opt-in: none; nothing in the component changes.
- **The recorded agents directory comes from a server that sends `widgets_url`.** The fixture
  the contract tests read is recorded again from django-ag-ui 0.113.0, with saved widgets mounted on
  one of its three agents: that entry names its `widgets_url` and the other two say `null`, which
  is the only change in the answers besides the version. A test reads it and finds the chat's
  `data-widgets-url` set for the first and removed for the others. The agents contract no longer
  says that no server sends the key; `contractVersion` stays 1.
  Host opt-in: none; nothing in the component changes.

### Fixed

- **A conversation's preview is never a tool's raw answer.** Stop a run after its first tool call
  and the list showed the tool's JSON under the title. The preview the component saves for a
  conversation is now a line of the latest message from the person or the agent (roles `user` and
  `assistant`) that has text, and is empty when there is none. The contract's `preview` row in
  [threads](https://artui.github.io/agents-web-components/contract/threads/) says so as guidance:
  a server that still sends another line conforms, and no level or conformance check changes.
  Host opt-in: none; a host's own conversation store keeps what it saves.

## [0.46.0] — 2026-12-15

### Added

- **An agent's directory entry can carry its widgets URL.** On an agents home, `<ag-ui-agents>` gave
  the chat each agent's URLs except the one for saved widgets, so no agent offered Save unless the
  page set `data-widgets-url` itself. An entry's new optional `widgets_url` now fills that attribute
  when the chat is mounted on the agent, and `null` removes it, so Save follows the agent in front.
  An entry without the key leaves the attribute as it is, as with `connectors_url`: a page's own
  value stays with a server that does not send it. The key is in [the directory
  contract](https://artui.github.io/agents-web-components/contract/agents/#route-urls) and does not
  raise `contractVersion`. See [URLs an older server does not
  send](https://artui.github.io/agents-web-components/agents/#urls-an-older-server-does-not-send).
  Host opt-in: none beyond the `registerA2ui(chat)` that Save already needs. Nothing changes until
  the server sends the key, which django-ag-ui does not do yet. Once it does, a `data-widgets-url`
  the page wrote on the chat is replaced by each entry's URL, and removed on an entry at `null`.
- **A person can delete a saved widget from the list.** Each card of `<ag-ui-widgets>` has a Delete
  button. It asks first, names the widget, and says when the widget is shared, because deleting it
  takes it away from everyone. Cancel and Escape send nothing. The list then sends the contract's
  `DELETE <url><id>/`. On a `204` or a `404` the card goes and focus moves to the next one. On a `403`
  the card stays and says "You may not delete this widget." Any other failure keeps the card too, and
  deleting again is safe. A card that could not be loaded has the button as well. A failed delete
  fires `ag-ui-widget-error` with the new `during: "delete"`. The texts are new keys of `strings`:
  `delete`, `deletePrompt`, `deleteShared`, `deleteCancel`, `deleting`, `deleteForbidden`,
  `deleteFailed` and `deleted`. See
  [Deleting](https://artui.github.io/agents-web-components/widget/#deleting).
  **Host opt-in: none, the button appears on upgrade.** To keep the list without it, write
  `data-delete-button="false"` on `<ag-ui-widgets>`. An `<ag-ui-widget>` on its own never has one. Who
  may delete a shared widget is the server's rule, so check yours before you upgrade. Translate the new
  keys if you set `strings`. A Django page that sends no CSRF token gets a `403` for every delete,
  which reads as "You may not delete this widget."
- **A widget says in the console which browser tool it could not run.** Data that a page's own tool
  supplies was shown empty with "Some of this data could not be read.", and nothing told the developer
  why. There is now one `console.warn` for each tool and reason on each widget, not repeated by the
  next refresh: the tool is not registered on the widget or its list, does not say
  `refreshable: true`, is marked `x-destructive`, threw (with the error), took over 10 seconds, or
  returned what JSON cannot carry. The arguments and the result are never printed. What the person
  sees is unchanged. Host opt-in: none.

### Changed

- **The package needs `@ag-ui/client` and `@ag-ui/core` 1.0.4 or later, so raising it no longer brings
  back zod 3.** Both were admitted from 1.0.0, and `@ag-ui/client` 1.0.0 to 1.0.3 depends on zod 3
  itself, which has no fix for
  [GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5). An app with one of those
  in its lock stayed on zod 3, and one already on zod 4 went back to zod 3 when it raised this
  package. Neither command in the 0.44.0 entry helped there. Now an npm app moves to zod 4 with the
  raise, and an app on zod 4 stays on it. The vendored files are unchanged. See [Bundling the npm
  package](https://artui.github.io/agents-web-components/install/#bundling-the-npm-package).
  **Host action:** raise the package, then run `pnpm why zod` or `npm ls zod`. A pnpm app whose lock
  held zod 3 still has it: run `pnpm add zod@^4.6.6 && pnpm remove zod`, unless the app depends on zod
  itself, which then moves its own dependency to `^4.6.6`. An app that pins an `@ag-ui` package below
  1.0.4 raises that pin. A host that vendors the files has nothing to do.

### Fixed

- **`agui-conformance --writes` writes only to the thread it asked for.** The kit took as its own
  whatever thread the run's `RUN_STARTED` named, so a server whose stream named a standing thread had
  that thread cancelled, renamed, marked read and deleted. It now writes to the run's thread only when
  the stream names the `threadId` the kit posted. Otherwise those writes read `skipped`, with a reason
  that names both ids, and the kit still reads the thread. The run is resumed and forked only when
  its stream also names the `runId` the kit posted: a stream that echoes the thread but names a
  standing run reads `skipped` on the resume and the fork, with a reason naming both run ids, while
  the thread's own writes go ahead. A server that echoes both ids is probed as before. Host
  opt-in: none.
- **`agui-conformance --writes` does not fail a server for refusing its test file's type.** The kit
  uploads a `text/plain` file, and the attachments contract lets a server refuse a type with `415`. A
  `415` with the contract's `error` body now reads `skipped` and names the type the kit sent. A `415`
  without that body, and any other error, still fails. Host opt-in: none.
- **Opening the save form brings all of it into view.** In a chat scrolled to its end, the form that
  Save as a widget opens landed below the visible part, so reaching its Save button took a scroll. The
  form now scrolls into view each time it opens. A form already in view does not move the page, and
  the title keeps the focus. Host opt-in: none.
- **A widget given to `chatAbout` while the chat is changing conversation stays.** A page that set the
  agent of an `<ag-ui-agents>` and called `chatAbout` in one go saw the chip appear and then go when
  the agent's conversation arrived, so the question went out without the widget. The same happened to
  a call made while `switchThread` was loading. The widget now belongs to the conversation being
  opened, so the two calls may follow each other, once the agents directory is listed, with nothing
  else to wait for. An agent set before the listing is mounted when the listing arrives, after the
  call, and that switch still takes the widget away. A widget given before the move still goes with
  it, and a later switch or a new chat still takes it away. If the conversation fails to load, the
  widget stays with the one still on screen. Host opt-in: none; a wait between the two calls can go
  once the directory is listed.
- **Pin and Unpin keep a pin only on the `204` the contract names.** The Pin button, which shipped
  in 0.45.0, took any `2xx` for a saved pin, so a `200` page from a sign-in redirect left the button
  showing a pin the server never kept. Only a `204` counts now. Anything else puts the button back,
  says "Could not change the pin." and fires `ag-ui-widget-error` with `during: "pin"`. A server that
  answers the contract's `204` is unaffected. Host opt-in: none.
- **The composer keeps focus when the capabilities answer arrives.** With `data-capabilities-url`, or
  an agent whose entry has a `capabilities_url`, the chat rebuilds itself when the answer names other
  surfaces than it drew, and focus fell to the page, so what a person typed went nowhere. The composer
  now gets focus back, with the draft, the selection and the scroll position as they were. A chat that
  did not have focus no longer takes it at that moment, under `data-autofocus` too. Host opt-in: none.

## [0.45.0] — 2026-12-15

### Added

- **A host can stop drawn surfaces from loading images from other servers.** An A2UI Image loads any
  `http:` or `https:` address the agent names as soon as it is drawn, with no click, so text planted
  in what the agent reads can make it draw an image whose address carries private data to another
  server. With the new `blockRemoteImages` option of `registerA2ui`, and the new
  `block-remote-images` attribute of `<ag-ui-widget>` and `<ag-ui-widgets>`, an image on another
  origin than the page's is hidden and nothing is requested. The page's own images and `data:` images
  still load. It holds for new, redrawn and restored surfaces and for an address that arrives later
  in the data. It does not cover a component of the host's own catalog, an address on the site that
  redirects elsewhere, or a link a person clicks; a Content-Security-Policy `img-src` is the stronger
  guard and works beside it. See [Images from other
  servers](https://artui.github.io/agents-web-components/server-pushed-ui/#images-from-other-servers).
  **Host opt-in: yes.** It is off by default and nothing changes without it. Pass
  `registerA2ui(chat, { blockRemoteImages: true })`, and write `block-remote-images` on the widget or
  the list, which a server template can do with no script. Do both if your agent reads anything a
  stranger can write to.

### Fixed

- **`agui-conformance --writes` forks into a thread of its own, as the runs contract says.** It posted
  the fork to the run's own thread, which the contract answers with `409`, so a server that followed
  the contract failed the kit. The fork now goes to a thread id the server has not seen, and a second
  request, reported as `../fork/{run}/ (held thread)`, checks that the run's own thread is refused
  with `409`. A server that still runs it does not fail and keeps its level: the result reads
  `skipped`, with a warning. Any other status fails. The thread the fork made is deleted after the
  run's own, when the threads surface is configured. Host opt-in: none. The chat and the contract
  version are unchanged; a server author sees one more result under `--writes`.
- **Buttons side by side in a drawn surface no longer break a word.** In a narrow chat or widget
  "Archive" was split into "Archi" and "ve". A Row that holds buttons now wraps onto another line, and
  a label breaks inside a word only when that one word is wider than the card. A button beside a long
  text or a large image moves under it. A Row without a button is unchanged, and so is a browser
  without `:has()` (Firefox before 121). Host opt-in: none.

## [0.44.0] — 2026-12-15

### Added

- **Saving a surface again after a lost answer makes no second widget, on a server that keeps the
  key.** A live save can take a minute, and when its answer is lost the form cannot tell whether it
  was made. The chat now sends an optional `saveKey` with each save and the same one with a repeat;
  "Save another widget" sends a new one. [The widgets
  contract](https://artui.github.io/agents-web-components/contract/widgets/#saving-once) says what
  a server does with it: for 24 hours, per person, a repeat is a `200` with the widget already made,
  and a `409` while the first save still runs or where the body differs. The form words each `409`,
  which `registerA2ui`'s `strings` can replace (`saveStillRunning`, `saveAlreadyMade`). The key does
  not raise `contractVersion`, and the form still says to check first, since a server without it
  saves again as before. The contract also says that the save's answer may leave out `pinned`,
  `createdAt` and `updatedAt`. Host opt-in: none in the page, but a host that
  translates the form adds those two strings, or they show in English. The server half is separate:
  a repeat still makes a second widget until the server keeps the key.

- **Chat about this: from a saved widget to a chat.** With the new `chat-about` attribute,
  `<ag-ui-widget>` and each card of `<ag-ui-widgets>` has a button that fires `ag-ui-chat-about` with
  `{id, title, include}`: which widget, and what of it to look at (`widget`, `data` or `both`), with
  none of its data. The new `chat.chatAbout(detail)` shows it as a chip beside the place chip, where
  the person can change what the agent looks at or take it away, and every round sends it as one
  `widget` context entry. The chip goes with a new conversation, a switch to another one and a change
  of user, and is not stored. See [What the chat is
  about](https://artui.github.io/agents-web-components/host-seams/#what-the-chat-is-about-a-saved-widget).
  **Host opt-in: yes.** Set `chat-about` on the widget or the list, and hand the event's `detail` to
  `chatAbout`; without the attribute there is no button. For the answer to use the widget, the agent
  needs a server tool that reads it by its id as the person asking. A host that translates the
  elements adds `chatAbout` to the widget's strings and the six `reference...` strings to the chat's.
- **The package root exports the `ForkRecord` type**, what a conversation store keeps of a fork whose
  earlier turns are not read yet, as it does `NavigationCheckpoint`. Host opt-in: none.

### Fixed

- **`focusComposer()` puts the caret in the composer of a panel opened a moment before.**
  `chat.setCollapsed(false); chat.focusComposer()` left focus where it was: the composer is hidden
  for the first frames while the panel opens, and nothing asked again. It now tries each frame until
  the composer takes focus, as `data-autofocus` does. Host opt-in: none.
- **A control your page focuses while the panel opens keeps focus.** Where the panel opens with
  `data-autofocus`, or after a `focusComposer()` called while it was collapsed, the composer is tried
  again each frame, so a `button.focus()` made straight after opening ended in the composer. The
  retry now stops once focus has moved to another control. Focus falling to the page body, or moving
  inside the panel, is not such a move. Host opt-in: none.
- **The save form's result line is brought into view.** In a short or phone-sized chat whose
  transcript was scrolled up, the answer to Save, saved or refused, could be drawn below what was on
  screen, so the form seemed to do nothing. The line now scrolls into view, as the routine form's
  error does. Host opt-in: none.
- **`<ag-ui-widget>` empties when the server refuses its refresh with a `403` or a `404`.** It kept
  showing what it had drawn, though the viewer had lost access or the widget was deleted. It now says
  what a load refused the same way says, with Try again, and stops refreshing by itself; a `401`,
  often only an expired sign-in, still keeps the data. With an action on its way, the line is the
  one an action without an answer gets (it may have been done), since the card drops its request.
  `ag-ui-widget-error` fires as before, with `during: "refresh"`. Host opt-in: none, but Django
  answers a missing or stale CSRF token with `403` too: a page that sends none now loses the card at
  its first refresh, where it showed old data before.
- **`<ag-ui-widget>` never asks about a number it would show as another one.** JavaScript rounds an
  integer past 2^53, so a consent to an action on 9007199254740993 showed 9007199254740992, and Agree
  ran the first. Such a consent now has no Agree button: the line says why, nothing runs, and
  `ag-ui-widget-error` fires with `during: "action"` and `status: 200`. The text is the new string
  `consentInexact`; a host that translates the widget adds it to the widget's strings.
  Host opt-in: none, but a server whose tool takes such an id should send it as a string, or the
  action can no longer be taken here.
- **A forked conversation keeps its earlier turns after a reload.** Reload the page, switch
  conversations or duplicate the tab before the turns it was forked from had been read, and the
  next message could store the fork without them, even over a complete copy on the server. The tab
  now remembers the run it was forked from until they are read, and reads the server before it
  sends. The conversation it was forked from was never affected.
  Host opt-in: none. It needs `data-threads-url`, as reading those turns always did, and the
  default store or a `RemoteConversationStore` over one: a `conversationStore` of a host's own does
  not remember the fork over a reload.
- **A fork asked for again sends your turns alone.** When the server never stored the fork's first
  run, the request was repeated with the answers it had streamed, and django-ag-ui then dropped
  every turn before the last one. Those answers are now left out, a page tool's call together with
  its result, so the model may call the tool again. Host opt-in: none.
- **The checkpoint panel follows a changed `data-runs-url`.** A chat moved to another agent went on
  listing, resuming and forking the runs of the first one. Host opt-in: none.

### Security

- **The vendored bundles are built from zod 4.6, which closes
  [GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5).** zod checks each event
  a run streams, and a large array that failed the check could exhaust the tab's memory; no zod 3
  has the fix. Only the chat's files hold zod, `agents-web-components.bundle.js`,
  `agents-web-components.root.bundle.js` and their chunks, and it makes each about 24 KB larger,
  7 KB gzipped. With the rest of this release the chat goes from 699,330 to 730,618 bytes (205,111
  gzipped) and the package root from 418,390 to 443,445 (135,803). zod 4's JSON Schema
  code, which nothing here calls, is left out. A rejected event reads as before.
  A host that vendors the files gets the fix by vendoring this release. A host that installs the
  package from npm has its own zod: check that its lock has 4.6.6 or later, and drop an override
  that holds zod at 3, which the install page used to suggest. Dropping the override moves no
  locked copy. In an app that does not depend on zod itself, run
  `pnpm add zod@^4.6.6 && pnpm remove zod` (pnpm) or `npm update zod` (npm), and check with
  `pnpm why zod` or `npm ls zod`. An app that does depend on it shares that one copy, so it moves
  its own dependency to `^4.6.6`; zod 4 still ships the zod 3 API at `zod/v3`.
  Host opt-in: none.

### Documentation

- **The README opens with the tag, a recording of the panel driving a page, and the live demo.**

## [0.43.1] — 2026-12-15

### Fixed

- **A saved widget no longer waits for ever on a request that is not answered.** After a minute an
  action gives the buttons back and says it may have been done, a pin goes back to what it was, and
  a widget or a list that was loading offers Try again. Until then "Working..." stays: a refresh
  that ended meanwhile took its place, so the buttons were off with nothing to say why.
  Saving a surface from the chat gives up the same way: after a minute on what may be saved, and
  after two on the save itself.
  Host opt-in: none.
- **An action on a widget now reaches its other copies on the page.** With one widget drawn twice,
  say on its own and in `<ag-ui-widgets>`, the other copy kept showing what the action changed, and
  a click on it failed. It refreshes as soon as the server's floor allows. Host opt-in: none.
- **In the `<ag-ui-threads>` list, a conversation's delete button lines up with the run marks of
  the other rows.** It sat 4px inside them. Pills are unchanged. Nothing for a host to do.

## [0.43.0] — 2026-12-14

### Added

- **The `widgets` contract surface: a surface an agent drew, saved and shown outside the chat.**
  `docs/contract/widgets.md` and `widgets.schema.json` state the routes under a new
  `data-widgets-url` (save, list, fetch, delete, refresh in two legs, actions and a per-viewer pin),
  each body, each refusal and each refresh status. Every widget states its `mode`: `live`, or a
  `snapshot` that keeps its data and names who saved it and when. An action that writes first
  answers `consent` with the call to show the viewer, unless the server's own code says the click is
  enough. The surface sits beside the levels (level `null`), so it does not raise `contractVersion`
  and no server's conformance level moves. `agui-conformance` takes `--data-widgets-url` and probes
  it; with `--writes` it writes only to the widget it saved. A `429`'s `Retry-After` has to be
  exposed to be read from another origin. Host opt-in: none for the contract itself;
  `<ag-ui-widget>`, `<ag-ui-widgets>` and the save control (all below) are its readers.
- **A surface the agent drew can be saved as a widget.** Under it, a button opens a form for the
  title, who sees it and whether it stays live or keeps today's data, over the modes the server's
  list offers. After a save it names the parts that stay frozen and the buttons that do nothing,
  and the chat fires `ag-ui-widget-saved`. `registerA2ui` takes `strings` for its texts.
  **Host opt-in: yes.** Set `data-widgets-url` on a chat that has `registerA2ui`; where
  `data-capabilities-url` is set, its document must list `widgets`. A host that passes its own
  object instead of the chat needs the new optional `A2uiHost` members.
- **`<ag-ui-widget>` (`./widget`, `./widget/bundle`): one saved widget, drawn by its id with no chat
  on the page.** Set `data-widgets-url` and `widget-id`. It draws the surface with the A2UI
  renderers (and a host's own components, through `catalog`), and keeps a live widget current: on
  load, on its Refresh button and every `refresh-seconds` while the document is visible, never
  sooner than the server's floor or a `429`'s `Retry-After`. Data the viewer may not read, or that
  could not be read, is emptied rather than left from before, and one line says so. A snapshot shows
  when and by whom it was saved, has no Refresh and takes no action. Where the server asks before an
  action that writes, it shows the tool and every argument, and the action goes through only when
  the viewer agrees. `registerTool`, `refresh()`, `strings`, `headers`, `getHeaders`, `credentials`
  and `trustedOrigins` are as on the other elements; it fires `ag-ui-widget-loaded`, `-refreshed`,
  `-acted`, `-pinned` and `-error`. See [Saved
  widgets](https://artui.github.io/agents-web-components/widget/). **Host opt-in: yes.** Nothing
  changes until a page imports the entry, calls `defineWidget()` and places the element; the server
  has to serve the widgets contract.
- **`<ag-ui-widgets>` (the same `./widget` and `./widget/bundle`): the list of a viewer's widgets, one
  `<ag-ui-widget>` each.** With `pinned` it lists the ones they pinned (`?pinned=1`), and without it
  every one they may see, in a grid that is one column where it is narrow. `headers`, `getHeaders`,
  `credentials`, `trustedOrigins`, `catalog`, `strings`, `registerTool`, `refresh-seconds` and the
  `data-csrf-*` attributes set on the list reach every card. Unpinning a card takes it off the pinned
  list, and a pin or unpin of the same widgets URL elsewhere on the page reads the list again; a
  reload keeps the cards that stay, with what is typed in them. It has `reload()`, fires
  `ag-ui-widgets-loaded` with `{count}`, and says when the list is empty, refused or failed. See
  [A list of widgets](https://artui.github.io/agents-web-components/widget/#a-list-of-widgets).
  **Host opt-in: yes.** Call `defineWidgets()`, which defines `<ag-ui-widget>` too, and place the
  element.
- **A widget's Pin button shows its state in a pin: solid and upright while pinned, a tilted outline
  while not**, beside the border it had, so the state does not rest on colour. Its name stays "Pin" and
  `aria-pressed` says which. Host opt-in: none.
- **`ClientTool` takes `refreshable`**, which lets a saved widget call the tool by itself each time
  it refreshes, with nobody asked. **Host opt-in: yes**, per tool, off by default: set it only on a
  tool that reads and changes nothing. A tool whose `parameters` carry `x-destructive` is never
  called this way. The chat ignores it, and it is not sent to the agent.
- **`SurfaceScope` has `gate(action, apply)`**, for an A2UI component that sends an action: it says
  whether the surface lets that action through now, and again when that changes, as the basic
  `Button` uses it to disable itself. Host opt-in: a host component with a control of its own should
  call it, so the control looks disabled when it is; the surface refuses the action either way. In a
  chat every action is let through, as before.
- **`scripts/check-contract` lets a surface at level `null` through without a version bump** when
  its gate is one no existing surface uses. A repository check only: nothing for a host.

### Changed

- **A link in the inbox's `footer` slot reads as part of the popover**, in its text colour and
  without an underline until hovered, not as the browser's blue link. Host opt-in: none; your own
  styles for the link still win.
- **A resting `<ag-ui-threads>` row gives its full width to the title and mark.** The hidden rename
  and delete buttons held their space, so marks ended short of the row's edge and titles were cut
  early; they now take it on hover or focus. Host opt-in: none.
- **The agents home demo and recipe layer the header over the rail over the chat**, so the rail's
  shadow falls on the chat. The demo also gains an agent switcher, aligned sections and a "Demo
  tools" drawer. Host opt-in: a page copied from the recipe takes the new `z-index` values,
  the rail's background and shadow, and `--ag-ui-shadow: none`.

### Fixed

- **`<ag-ui-inbox>`, `<ag-ui-threads>` and `<ag-ui-answer>` draw at their own 14px when
  `--ag-ui-font` is not set.** The whole `font` declaration was dropped, so they took the page's size
  and line height, usually 16px. Host opt-in: none, but **the text gets smaller on such a page**;
  set `font-size` on the element to keep the old size.
- **The inbox badge's icon stays visible on a dark bar when hovered or open.** Its background is now
  a tint of the badge's own text colour, not `--ag-ui-hover`, which suits the popover's surface. Host
  opt-in: none; restyle it through `::part(badge)`.

## [0.42.0] — 2026-12-14

### Added

- **The demo is hosted beside the docs**, at
  <https://artui.github.io/agents-web-components/demo/>, with its scripted server running in a
  service worker. Each release publishes it. Host opt-in: none; the package is unchanged.
- **`ag-ui-thread` has the reason `fork`**, for the new conversation a fork opens (see Changed).
  Host opt-in: none. A host that switches on `reason` ignores one it does not know, as documented.
- **`AgUiClient` takes `followUp`**, asked before every request but the first for the agent to send
  it through: for an agent whose endpoint answers a single request. `notLoadedMessage` is the error
  it reports when a request sent through that agent again is refused with a `409`. Host opt-in:
  nothing changes for a client built without them.

### Changed

- **Fork opens a new conversation, and the one it came from keeps every turn.** It used to send the
  fork under the thread on screen, and a server that stores threads then rewrote that thread as the
  forked run left it, dropping the turns after it: the loss showed at the next reload. A fork now
  starts a thread of its own, fires `ag-ui-thread` with the reason `fork`, appears in the
  conversation list, and draws the turns it was forked from once its first answer ends. Host opt-in:
  none to get it, but **a host that relied on forking in place has to follow the thread**: after a
  fork `chat.threadId` is the new one, and `ag-ui-submit` and the run events are about it. Follow
  `ag-ui-thread`. A host that sets `data-runs-url` without `data-threads-url` (or a
  `conversationStore` that holds what the server stored) should add it: without it a fork's
  conversation shows, and later sends, only what was said since the fork.
- **Resume is offered on the newest run of the conversation on screen, and on no other.** Resuming
  an earlier run dropped the turns after it in the same way. The other rows offer Fork alone, and the
  index is asked again when Resume is pressed, so a conversation that moved on in another tab is
  refused with the new string `resumeUnavailable`, or `conversationNotLoaded` when the server could
  not be read. No row offers Resume when the run index sends no
  `thread_id` (django-ag-ui sends it). Host opt-in: none; a host that translates the strings has two
  more to translate.
- **`CheckpointMenu.setRuns` takes the run that may be resumed as a second argument**, and draws
  Resume on that row alone. Host opt-in: **a host that drives its own `CheckpointMenu` must pass it**,
  or no row offers Resume.
- **The answer bundle's size ceiling rises to 117,000 bytes minified and 40,000 gzipped**, its
  size with dompurify 3.5.1 and marked 18.4.0 plus 3%. Host opt-in: none.

### Fixed

- **A resumed or forked run that calls a page tool, or asks for an approval, gets its answer.** The
  answer was posted to the `resume/` or `fork/` endpoint again, where django-ag-ui holds no such call:
  the run failed, and the turn was lost from the stored thread. It now goes to `endpoint` with the whole
  conversation. Host opt-in: none.
- **A host action's icon that DOMPurify cannot parse no longer throws.** The button draws its
  label, as for an icon with no `<svg>`. Host opt-in: none.

## [0.41.0] — 2026-12-12

### Added

- **`registerA2ui` takes a host's own components, as `catalog: {catalogId, components, renderers}`.**
  They join the twelve basic components in the one catalog the chat posts, under the host's id,
  and a surface using one is drawn by the host's renderer. A surface under the basic catalog's id
  still draws as before. A host component with a basic one's name, a schema without a renderer or
  the reverse, and an empty or basic `catalogId` throw at registration. The `./a2ui` entry now
  exports the types a renderer is written against: `ComponentRenderer`, `SurfaceScope`,
  `A2uiComponent`, `CheckFailure`, `A2uiHostCatalog`, `A2uiComponentSchema`, `A2uiOptions`,
  `A2uiErrorMessage` and `A2uiHost`. Host opt-in: nothing changes until a host passes `catalog`.
- **A catalog longer than the server's client-context cap is reported.** The capabilities document
  gains an optional `maxContextChars`, the characters of client context the server shows the agent
  in one run. When it is stated and the A2UI catalog is longer, the console is warned once, at the
  first run, with both sizes; the catalog is posted whole either way. `contractVersion` stays 1.
  Without the key, or without `data-capabilities-url`, nothing is compared. `A2uiHost`, what
  `registerA2ui` needs of a chat, gains `getCapabilities` as an optional member: a host passing an
  `<ag-ui-chat>` has it, and one passing its own object need not add it. Nothing to opt into in
  the component; the server states the key.

### Fixed

- **The bottom sheet no longer lifts as it closes from a low drag.** Letting go of a drag toward
  closed at a low height (about a tenth of the full height) made the panel's top edge rise some
  50px in the first 50 ms before it slid off, because the dragged height was dropped at the
  release and the height eased back toward the first detent while the close began. A sheet
  released to close now keeps its dragged height for the slide out, and drops it when it opens
  again, including when it is reopened mid-close. Drags to a detent, keyboard steps, the strip
  and reduced motion are unchanged. Host opt-in: none.
- **`scripts/check-contract` notices a deleted route map.** Removing `docs/contract/surfaces.json`
  and rewriting `versions.json` passed with no `contractVersion` bump; it now needs one, as any
  other change to the map does. A repository check only: nothing for a host.

## [0.40.0] — 2026-12-11

### Added

- **`<ag-ui-chat>` gives up on a run stream that has gone silent, under `data-stall-seconds`.**
  With the attribute set, a run whose stream sends no event for that many seconds ends failed
  with the code `stalled`: `ag-ui-run-finished` carries `error.code` `"stalled"`,
  `formatRunError` is handed it, and the bubble says the new string `runErrorStalled` ("The
  response stopped arriving.") with Retry. Heartbeat comments do not count. It watches the run's
  own stream, a queued start's followed run log and a joined run's replay alike, and sends the
  server no cancel. The attribute reads as `<ag-ui-answer>`'s does. Host opt-in: nothing changes
  until a host sets the attribute.
- **`<ag-ui-chat>` carries `data-sheet-backdrop` while any of the bottom sheet's dim shows.** It
  is set when a drag fades the dim in or the sheet rests at a dimmed detent, and held until the
  dim has faded out (at once under reduced motion). The theming page's Dimming recipe now lifts
  the element on it, `ag-ui-chat[data-sheet-backdrop] { --ag-ui-z-index: 30 }`. The 0.39.0
  recipe lifted it on `data-sheet-dimmed` or `data-sheet-dragging`, both of which clear the
  moment a sheet is let go toward closed or an undimmed detent, so a host's bars popped bright
  above a dim still fading. Host opt-in: a host that copied the 0.39.0 recipe re-copies it;
  the demo's page does.

### Fixed

- **`<ag-ui-inbox>`'s badge popover no longer draws past the viewport's edge.** The panel is
  right-anchored to the badge and up to 22rem wide, so a badge a few pixels short of a narrow
  viewport's right edge (a 360px phone) put its left side off-screen. On open the panel is
  measured and slid back inside the viewport, and again on a window resize while it is open;
  a panel that fits is not moved. Host opt-in: none.
- **The bottom sheet's dim now fades in and out instead of blinking.** Opening to a dimmed detent
  popped the backdrop in at full strength, and closing, or dropping to an undimmed detent,
  removed it at once; it now fades over the sheet's own motion (`--ag-ui-motion`, a frame under
  reduced motion). A fading-out dim takes no tap, so the page under it is reachable at once.
  A drag also now writes the dim's opacity with no easing, as intended: the rule that was meant
  to switch the transition off lost to the one that set it. The hidden backdrop stays laid out at
  zero opacity rather than `display: none`. Host opt-in: none.

## [0.39.0] — 2026-12-11

### Added

- **The theme toggle takes a mark per scheme.** `slot="icon-theme-light"` fills the toggle while
  the panel is drawn light and `slot="icon-theme-dark"` while it is drawn dark; `slot="theme"`
  still fills both, and a scheme's own slot wins over it. A scheme with no mark keeps the
  built-in one (the moon in light, the sun in dark, showing where a click goes). Host opt-in:
  nothing changes until a host slots a node.
- **`<ag-ui-inbox>` takes a host's icon, empty prompt, footer and row content, and can show a
  row's time.** A child in the new `icon` slot replaces the badge's tray (the tray is the
  fallback), one in `empty` replaces the empty text, and one in `footer` sits under the list in
  the badge's popover and in the list variant, for a "See all" link (part `footer`; empty by
  default; focus can reach it without closing the popover). Under `data-row-detail` (`rowDetail`)
  a row adds the time it last changed (part `row-time`, new `strings` `justNow`, `minutesAgo`,
  `hoursAgo`, `daysAgo`, `weeksAgo`), and a `renderRow(row)` property (new type
  `InboxRowRenderer`) returns a node that replaces a row's content inside its button, keeping
  selection and Approve and Deny. A slotted footer node marked hidden stays out of the layout.
  Host opt-in: nothing changes until a host slots a node, sets `data-row-detail` or sets
  `renderRow`.
- **A host can route a link in an answer itself.** A plain click on a link in an `<ag-ui-chat>`
  answer, or in an `<ag-ui-answer>` body, fires `ag-ui-link` (`LINK_EVENT`) on the element:
  bubbling, composed and cancelable, with a `LinkDetail` of the link's resolved `href` and the
  answer's `messageId` (`null` while it streams or when it has no id). `preventDefault()` keeps
  the browser off the link, so a single-page app can open its own page in place with the panel
  kept open. A click with Ctrl, Cmd, Shift or Alt held, or with another button, fires nothing and
  stays the browser's. A link elsewhere in the transcript (a footer, a tool card, a server-pushed
  surface) fires nothing. `LinkDetail` is a type of the root and the `./answer` entries,
  `LINK_EVENT` of the root. Host opt-in: without a listener, a link opens in a new tab as before,
  and sanitising is unchanged.
- **`./root/bundle`, the package root as a vendored file.** `agents-web-components.root.bundle.js`
  (with its self-contained `agents-web-components.root.bundle.d.ts`) carries `<ag-ui-agents>`,
  `defineAgents` and every root export. It is built in one split build with the chat's file, so
  the two share their chunks and stay one module instance on the page. Nothing changes for a
  host that does not load it.

### Changed

- **The vendored chat is a file set, and carries the chat alone (breaking for a vendoring
  host).** `agents-web-components.bundle.js` now exports `AgUiChat` and `defineChat` only, and
  imports chunks from `agents-web-components.chunks/` beside it. What a page loads for the chat
  (the entry and the chunks it imports statically, each file gzipped on its own) drops from
  786,270 to 691,056 bytes minified and from 217,067 to 193,649 gzipped, with the root moved out
  and the panels, the upload tray, the mic, the sub-agent progress, the chart renderer and the
  skills menu loading on first use. Its size ceiling is 712,000 bytes and 200,000 gzipped, and
  each chunk loaded on first use is held to 28,000 and 9,000.
  `<ag-ui-agents>` and every root re-export left it: a vendoring host that imported
  `createChatSurfaceTools`, `BAR_HEIGHT_EVENT`, the `X_*_KEY` constants, the DOM driver helpers,
  `ELEMENT_TAG`, `createHttpAgent`, `VERSION` or any other root export from
  `agents-web-components.bundle.js` now imports it from `agents-web-components.root.bundle.js`
  (`@artooi/agents-web-components/root/bundle`); an npm host imports it from the package root, as
  before. A vendoring host now copies the entry, the root file if it uses one, and the whole
  chunk folder, replacing the folder on each re-vendor: the chunk names change with each
  release. The version string is in the root file, no longer in the chat's. Django's
  `ManifestStaticFilesStorage` collects the set in both modes once the `sourceMappingURL`
  comments are stripped from every file, as they already had to be from the entry
  ([Install](https://artui.github.io/agents-web-components/install/#the-vendored-file-set)).
  Host action: a vendoring host must re-vendor the set and move its root imports; an npm host
  changes nothing.
- **The skill editor, routines and connectors panels load on first open, and the upload tray,
  the mic, the sub-agent progress, the chart renderer and the skills menu on first use.** Each panel is now a chunk
  the chat fetches with `import()` the first time it opens that panel (the connectors also on a
  first Always allow), with its rules spliced into the built-in sheet in the place they held, so
  the panels look as before and a chat that never opens one never downloads it. In the vendored
  build they are `skill_editor_panel-*.js`, `routines_panel-*.js` and `connectors_panel-*.js`
  under `agents-web-components.chunks/`. An npm host's Vite build splits them the same way by
  default; esbuild does only with `splitting: true`, and without it inlines every one into the
  page's file (about 92 KB). So
  `openSkillEditor()`, `openRoutines()`, `makeRoutine()` and `openConnectors()` open the panel
  once its chunk has arrived rather than before they return; an open superseded by a later open
  or a close, by its attribute going, or by the element leaving the page while the chunk loads
  opens nothing, and a chunk that fails to load logs `<ag-ui-chat>: loading a panel failed`
  and is fetched again on the next open. Host action: none for a host that opens panels through
  the element's own buttons; code that calls an open method and reads the panel in the same
  task waits for it to appear. A vendoring host keeps the whole chunk folder served. An npm host
  bundling with esbuild opts in with `splitting: true`, as the install page's snippet now does
  ([Install](https://artui.github.io/agents-web-components/install/#bundling-the-npm-package)).
  The upload tray and the mic load when a connect finds uploads or transcription configured
  (`upload_tray-*.js`, `voice_mic-*.js`), so the paperclip and the mic appear once their chunk
  lands; `attachFile()` still returns `true` at once and the file goes into the tray when it
  does, counted as still uploading if Send runs first, while a drop or paste before then is not
  taken. The sub-agent progress (`subagent_feed-*.js`) loads on a run's first delegation; the
  events that arrive meanwhile are held and replayed in order, so no step is lost. The chart
  renderer (`chart_drawer-*.js`) loads when `enableCharts()` is called; the tool is still
  registered and offered at once, and a chart drawn before the renderer lands is an empty
  `.chart-pending` block that the chart is drawn inside (the block drops the class then and stays
  the one node for that activity, so a later snapshot updates the chart and a retraction removes
  it); the chart rules stay in the built-in sheet, so a
  chart a host draws with `renderChart()` from its own activity renderer is styled without
  `enableCharts()`. The skills menu (`skills_menu_view-*.js`) loads when a connect finds
  `data-prompt-chips` or `data-slash-commands` on: the chips row and the slash palette are
  mounted, hidden, from the start and fill in when it lands, and a `/` typed meanwhile opens
  the palette then, on what the composer holds; the suggestion chips and the skill hint are
  unchanged. A disconnect or a second connect while a chunk loads mounts nothing extra, and a
  chunk that fails logs `<ag-ui-chat>: loading the upload tray failed` (or the mic, the sub-agent
  progress, the chart renderer, the skills menu) and is fetched again on the next connect,
  delegation or chart. Host action: none for a host using the element's own controls; code that
  reads the tray, the mic or the skill chips right after connecting waits for it.

### Fixed

- **The bottom sheet now rises from the bottom edge on a phone, for every placement.** With
  `data-small-viewport="sheet"`, opening a collapsed panel played the desktop placement's
  animation instead: a sidebar slid in from its side (from the left under `data-side="left"`),
  and a floating, bottom-left, side or placement-less panel grew from its corner. The closed
  sheet now waits below the bottom edge and opens by rising from it; the opacity fade stays, and
  under reduced motion nothing travels. The peek strip (`collapse-to="peek"`) is unchanged.
  Host opt-in: none.
- **`<ag-ui-answer>` no longer flashes the load error after a failed Regenerate.** While it
  re-reads the answer the server kept, the status stays empty (so the live region announces
  nothing) until the kept answer and its "Could not regenerate the answer." status replace it;
  "Could not load the answer." now shows only when that re-read itself fails. Host opt-in:
  none.

### Documentation

- **Every slot the chat creates is in the slot table** in the theming page, and slot names are
  stated as public API like part names. Newly listed: `icon-skills`, `icon-routines`,
  `icon-connectors`, `icon-make-routine`, `icon-more`, `icon-back`, `icon-new-skill`,
  `icon-new-routine`, `icon-new-connector`, `routine-time`, `routine-timezone` and the theme
  toggle's three, and the part `theme-icon` on the toggle's mark. A test compares the table with
  the slots the source creates. Nothing for a host to change.
- **The strings page lists every key**, with its English default and where it shows, generated
  from the source by `node scripts/strings_table.mjs`; a test fails when the table is stale.
  Nothing for a host to change.
- **How a host keeps its fixed or sticky bars under the bottom sheet's dim.** The theming page's
  Dimming section states the element's stacking (the backdrop is fixed inside the element's own
  stacking context, under the panel, at `--ag-ui-z-index`, with no top layer) and that the dim
  cannot cover host content stacked above the element without a host change. The recipe lifts
  the element while it dims: `ag-ui-chat:is([data-sheet-dimmed], [data-sheet-dragging])` sets a
  higher `--ag-ui-z-index`. Host action only for a host that lowered `--ag-ui-z-index` under its
  own bars, or nests the element in an ancestor that makes a stacking context; the demo's page
  now does it for its phone bar.

## [0.38.0] — 2026-12-11

### Added

- **`<ag-ui-answer>` can be stopped while it writes, and copied and rated.** A Stop control (the
  `stop` part, the `stop` string) shows while an answer is written, and `stop()` does the same
  from code: the request is aborted, the text drawn so far stays, the state is `stopped` (status
  "Stopped.", the `stopped` string), `ag-ui-answer-stopped` (`ANSWER_STOPPED_EVENT`) fires, and
  Regenerate is offered. The stop is the client's alone: the server's run is not cancelled and
  may still store its answer. Under `data-message-actions="copy,feedback"` a finished or stopped
  answer gets the chat's copy and rating row; a rating fires `ag-ui-feedback` with the answer's
  `messageId`, `threadId` and `runId` (`FeedbackDetail`, now also a type of the `./answer`
  entry). The Stop control is the one visible change: it shows on every answer while it is
  written. The row is host opt-in: nothing changes without `data-message-actions`. The answer
  bundle's size ceiling rises to 113,000 bytes minified and 38,000 gzipped for the row it now
  carries.
- **A host can show its own loader while a run is awaited.** A `pending` slot replaces the whole
  built-in indicator, the three dots and the bubble around them, wherever that indicator would
  show. What a screen reader is told is unchanged. Host opt-in: nothing changes until a host
  slots a node (`slot="pending"`).
- **`<ag-ui-threads>` draws more of a row, takes a host's own, renames, and takes a first-run
  prompt.** Under `data-row-detail` (`rowDetail`) a list row adds its time (through the chat's
  `formatRelativeTime`, else the list's own strings), its preview as plain text and an unread
  dot (part `row-unread`) beside its status mark; parts `row-time` and `row-preview`. A
  `renderRow(row)` property returns a node that replaces a row's content inside its button,
  keeping selection, rename and delete. Under `data-rename` (`rename`) a rename button (parts
  `rename`, `rename-input`) renames inline through the chat's `renameThread`, header and tab
  included. A child in the new `empty` slot replaces the empty text. New `strings`: `rename`,
  `renameInput`, `justNow`, `minutesAgo`, `hoursAgo`, `daysAgo`, `weeksAgo`; new type
  `ThreadsRowRenderer`; `ThreadsChat` now also picks `renameThread` and `formatRelativeTime`, both
  optional, so a host's own object with the four it had still fits (no rename button is drawn
  for a chat without `renameThread`).
  Host opt-in: each attribute, the hook and the slot are off until set, and a list without them
  draws as before. The threads bundle now carries the chat drawer's markdown parser its previews
  are stripped with, so its size ceiling rises to 72,000 bytes minified and 22,000 gzipped.
- **`ag-ui-run-finished` says why a run failed.** On a failed run its detail carries
  `error: { message, code?, status? }` (`RunErrorDetail`): the failure's own message, the
  `RUN_ERROR` code or a refused run `POST`'s JSON `code`, and that refused `POST`'s HTTP status,
  each key present only when the failure carried it. A host can tell a refused sign-in from a
  timeout and show its own prompt. `RunErrorInfo` gains `status` for the same refusal. No opt-in:
  a listener that ignores `error` sees nothing new.
- **`formatRunError(info)` words a failed run's bubble.** Handed the same `RunErrorDetail`, it
  returns a string (rendered as sanitised markdown, as the default words are), a node (inserted as
  the host's own DOM) or `null` (the chat's own words), the shapes `formatToolPayload` returns;
  read per failure (`RunErrorFormatter`). A hook that throws is warned about and the chat's own
  words are drawn. The icon, Retry and the new-conversation offer stay. Host opt-in: nothing
  changes until a host sets it.
- **`<ag-ui-answer>` can fail a run that goes quiet.** Under a `data-stall-seconds` attribute, an
  answer whose stream (a POST's, a regenerate's or a followed run's) sends no AG-UI event for
  that many seconds is closed and fails: the `failed` state and `ag-ui-answer-error`, as a cut
  stream does. SSE comments, django-ag-ui's `: django-ag-ui heartbeat` among them, do not count,
  so a dead run behind a live connection no longer shows "Writing the answer..." for as long as
  the connection lasts. Host opt-in: off by default; choose a limit longer than the longest quiet
  stretch of a healthy run, such as a slow tool call.

### Changed

- **A failed run's warning sign is an icon, no longer part of its text.** The bubble's words no
  longer start with an emoji: an SVG icon (part `message-failed-icon`, hidden from screen
  readers) stands beside them, so Copy and a screen reader take the words alone. The bubble gains
  part `message-failed`. Visible change, no opt-in: a host that matched the emoji in a failed
  bubble's text should match `.message--failed` or `::part(message-failed)` instead.
- **`AgUiClientHandlers.onError` gets a second argument for every refused run `POST`.** A
  non-2xx `POST` whose body carries no `code` used to call `onError(message)` alone; it now passes
  `{ status }` too. Only a host driving `AgUiClient` with its own handlers sees it, and only one
  that branched on whether the second argument was present.
- **A failed regenerate of `<ag-ui-answer>` shows the answer the server kept.** After a
  regenerate fails (a refusal, a cut or quiet stream, a `RUN_ERROR`), the element GETs the
  answer again and, when the server still keeps it (django-ag-ui 0.104.0 and later), draws it
  in the `failed` state under "Could not regenerate the answer." (a new `regenerateFailed`
  string) with its copy and rating row, its footer and Regenerate where the body allows it;
  `ag-ui-answer-error` fires once that GET has answered. Against an older server the GET answers
  `404` and the body stays empty, as before. No opt-in: every regenerate that fails now sends one
  more GET.

## [0.37.0] — 2026-12-11

### Added

- **A run refused with `401` can go once more with fresh headers.** Under a
  `data-retry-unauthorized-run` attribute (`retryUnauthorizedRun`, also an option of
  `createHttpAgent`), a run `POST` the server answers `401`, a queued start's included, is sent
  once more with the same body after `getHeaders` is awaited again; a second `401` fails the run.
  Uploads, transcription, Stop's `cancel/` and task controls are still sent once. Host opt-in:
  off by default, and `data-retry-unauthorized` alone changes nothing about runs. Set it only if
  your server answers `401` before it starts anything.
- **A host can add its own buttons to an answer's action row.** A `messageActions` property,
  `(message) => [{ id, label, icon? }]`, is asked once per finished assistant answer (live and
  restored, never a user message or a failed run) and its buttons join the row after copy,
  retry and the rating pair; a press fires `ag-ui-message-action` with `{ id, messageId,
  threadId, content }` (`MESSAGE_ACTION_EVENT`). `icon` is an SVG string, sanitised with
  DOMPurify's SVG profile; without one the label is drawn as text. Each button is the part
  `message-action-<id>`.
  Host opt-in: nothing changes until a host sets `messageActions`.
- **`<ag-ui-chat>` exposes what its own controls do.** `stop()` stops the run in flight, as the
  Stop button and Esc do (a send held before its run starts, and a checkpoint continuation, are
  ended too), and returns a Promise that resolves once the run has settled (after
  `ag-ui-run-finished`), at once when idle. `renameThread(threadId, title)` retitles the header,
  the open tab and the store, as the drawer's rename does. A `draft` property gets and sets the
  composer's plain text, growing the box to fit. A `starters` property, and a `data-starters`
  attribute that is now observed, redraw the empty state's starter prompts. `scrollToLatest()`
  does what the jump-to-latest button does. The built-in controls call these methods. Host
  opt-in: nothing changes for a host that calls none of them.
- **The composer takes a length limit.** A `maxlength` attribute and `maxLength` property cap one
  message from the composer, as on a textarea: typing and paste stop at it, and from four fifths
  of it a counter beside Send shows the count (the `composerCount` string). Text a script places
  past it (a `draft`, a quotation, a skill's prompt, dictation) stays in the box, and Send
  refuses it with the `composerTooLong` hint until it fits; the limit applies to the trimmed
  message as sent, queued or not. `sendMessage()` is not limited. The counter is the part
  `composer-counter`. Host opt-in: off unless `maxlength` is set.
- **A host can move focus into the composer.** `focusComposer()` focuses it now, or, called
  before the element connects or while the panel is collapsed, once it can take focus (on
  connect, or when the panel next opens). The element's own `focus()` does the same, so
  `chat.focus()` lands in the composer (it did nothing before). A `data-autofocus` attribute
  focuses it whenever the panel opens, and on connect when the panel mounts open, which also
  covers a host that opens the panel before the element is upgraded. Host opt-in: without
  any of them, opening leaves focus where it was.

### Changed

- **A camelCase key reads as words.** `prettifyToolName` now splits camelCase as well as
  `_`, `-` and `.`, so a list result's page envelope reads *Total pages* and *Has next*
  rather than *TotalPages* and *HasNext*. An acronym keeps its capitals (`invoiceID` reads
  *Invoice ID*). It applies to every host with no opt-in: argument and result keys with no
  title of their own, approval fields, and the fallback label of a tool with no summary or a
  skill with no title.

### Fixed

- **A tool card drawn before the `data-tools-url` catalog lands takes the catalog's label
  and argument displays once it does.** A restored thread's cards, and any card drawn while
  the catalog was still in flight, kept the prettified tool name ("File ticket" for the
  catalog's "File a ticket") and drew their arguments without the catalog's titles, enum
  labels, date formats and hidden keys; only a settled result was redrawn. The card's label,
  its step group's row and repeat ordinals, and its arguments region now follow the catalog
  as well. A region the host's `formatToolPayload` drew stays the host's. No host opt-in.

## [0.36.0] — 2026-12-10

### Added

- **A host's own content in `<ag-ui-chat>`.** A `subtitle` slot puts a line under the title,
  clipped with an ellipsis so it never moves a header control (parts `heading`, `subtitle`).
  `data-answer-note` draws one muted line under every finished answer, its text replaced by a
  non-empty `strings.answerNote` (new key, empty by default). `renderMessageFooter(message)`
  draws per-answer content from a `FooterMessage` (`id`, `content`, `metadata`, `restored`);
  pure, like an activity renderer, and `disposeMessageFooter(node)` is called once for each
  node that leaves the transcript. Both sit in a `message-footer` part after the answer's
  action row, the note as `answer-note`; a failed run gets neither, and Copy leaves both out.
  `user-avatar` and `assistant-avatar` slots stand a copy of the slotted node beside each
  message of that role (parts `avatar`, `avatar-user`, `avatar-assistant`; tokens
  `--ag-ui-avatar-size`, `--ag-ui-avatar-radius`). `FooterMessage` and `MessageFooterRenderer`
  are exported as types. Host opt-in: each surface is off until a host sets it; a host that
  sets none sees no change.
- **The same content hooks on `<ag-ui-answer>`.** A `subtitle` slot draws a line at the top
  of the panel; an `assistant-avatar` slot stands a copy of the slotted node beside the
  answer; `data-answer-note` (text replaced by a non-empty `strings.answerNote`, a new
  `AnswerStrings` key) and `renderMessageFooter(message)` draw under the finished answer, after
  Regenerate, with `disposeMessageFooter(node)` called once for each node that leaves. Parts
  `subtitle`, `avatar`, `avatar-assistant`, `message-footer`, `answer-note`; tokens
  `--ag-ui-avatar-size`, `--ag-ui-avatar-radius`. A failure or an empty answer gets neither
  note nor footer; `user-avatar` draws nothing, since the element shows no user message.
  The `./answer` entry exports `FooterMessage` and `MessageFooterRenderer` as types too.
  Host opt-in: each surface is off until a host sets it; a host that sets none sees no change.

### Changed

- **A tool card's readable list draws a number with a fraction rounded, in the chat's
  locale.** A non-integer value in the arguments, a result, or a result's titled rows now
  draws through `Intl.NumberFormat` with at most two fraction digits and no grouping
  (`1234.5678901` reads `1234.57`, `0.004` reads `0`; in `de`, `1,5`); integers draw as sent,
  and View raw keeps the exact value. The locale is the chat's (its nearest `lang` attribute,
  else the browser's), which `date` and `date-time` arguments now draw in too. A host that
  wants another rule formats the value in `formatToolPayload`.
- **An optional key no longer counts as a contract change.** `check-contract` hashes each
  schema's required part: a property its object does not require is left out, so adding,
  retyping or removing one needs no `contractVersion` bump, while a change to a required key
  still does. `contractVersion` stays 1. **`tools.schema.json` now states the catalog entry's
  optional `result`** (`fields`, each with a `role` and an optional `kind`, and an optional
  `rows`), so a server that validates its catalog against the schema now fails a malformed
  `result`. Nothing to opt in to.

### Fixed

- **A tool catalog that lands late no longer stops redrawing tool cards partway.** When a
  reader was viewing a settled result's raw text and the host's `formatToolPayload` began
  drawing that result before the catalog arrived, the redraw threw and every card after it
  kept its old drawing. Each card's redraw is now its own: a formatter that throws there is
  logged with `console.error`, and the remaining cards still redraw as rows.
- **A stream framed with CRLF or a lone CR is read.** Both are valid SSE line endings, and
  CRLF is some servers' default. A run on such a stream failed with a JSON parse error, the
  whole stream arriving as one event, and a `data-threads-url` stream watch on one never
  reported a change. The default agent now hands `@ag-ui/client` LF line endings, the run
  log's replay included; a host's own `agentFactory` is unaffected. Nothing to do: LF
  servers see no change.
- **A JSON reply to the run POST that is not a queued start is reported as one.** A
  successful `application/json` answer with no `thread_id` string (an error envelope sent
  with 200, a proxy's reply, a misrouted endpoint) failed as a run queued on thread
  `"undefined"`. The error now says the run POST answered JSON instead of an event stream,
  with the status and the first 200 characters of the body. Nothing to opt into.
- **A linked spec's rows no longer show an "Affordances" field.** A spec whose rows link to
  other operations adds an `affordances` object to each row; from django-service-specs 0.43.0
  the catalog's result roles mark it a handle, so a titled row leaves it out. The tools
  fixture is recorded on django-ag-ui 0.103.1, django-spec-agents 0.42.0 and
  django-service-specs 0.43.0. Nothing to opt into: a server on those versions gets it.
- **Thread history previews draw plain text instead of raw markdown**, whichever store sent
  them: the drawer strips `preview` once, as it draws the row (cut to 100 characters after
  the strip) and as it filters, so the filter matches what the row reads. The built-in
  stores save the answer's raw text (up to 1000 characters) for the drawer to strip, so
  stripping never runs twice. The threads contract says `preview` may be markdown or plain
  text; plain text that looks like markdown (`__init__`) is still read as markdown. Nothing
  to opt into.

## [0.35.0] — 2026-12-10

### Added

- **`agui-conformance`, a command in the package** that takes a server's URLs under the
  element's attribute names (`--endpoint`, `--data-threads-url`, ..., or `--config` with the
  same keys), sends each configured surface's requests, validates every answer against this
  release's contract schemas and the run's stream against AG-UI's, and reports each surface
  and the level reached; `--level N` exits 1 below N. It sends reads and one run POST
  (`--no-run` skips it); writes only with `--writes`, and then only to what it created: the
  thread and run its run started (the run resumed and forked with one user turn each, the
  thread deleted last), and a skill and routine it makes, which stay behind disabled, its
  routine fired once. With the defaults a full server reports level 2; level 3 needs
  `--writes`, and level 4 also `--param server=... --param uri=...` for `mcp-apps`. A bad row of a list is named by its position under
  `#/$defs/row`; a route a page lets a server omit reads `absent`; transcribe gets a short
  silent WAV, and a refusal of it reads `skipped`. See the conformance kit page.
- **The route map, `docs/contract/surfaces.json`**, shipped beside the schemas: which method
  and path answers which `$defs`, per surface with its level and gate. `check-contract`
  hashes it with the schemas, so a newly required route raises `contractVersion`.
- **`validateBody` and `probe` from `@artooi/agents-web-components/conformance`**, the same
  checks for a server's own tests in Node.

No schema changes; `contractVersion` stays 1. The browser bundles are unchanged. Hosts owe
nothing: nothing to opt into.

## [0.34.0] — 2026-12-10

### Added

- **A server tool's list result draws as titled rows.** When the `data-tools-url` catalog's
  entry carries a `result` key (django-spec-agents 0.41.0 sends one for a spec that marks a
  label or a handle), the result region draws one row per record, titled by its label field,
  with handles left out and the other fields as label/value pairs, including on a restored
  thread or a card that settled before the catalog loaded. View raw and
  `formatToolPayload` work as before. `ToolCatalogEntry.result`, `ResultDisplay` and
  `ResultField` are exported, and the `tool-card-rows`, `tool-card-row` and
  `tool-card-row-title` parts style it. Nothing to do: an entry without `result` draws as
  before.

- **`collapse-to="peek"` rests a closed bottom sheet as a strip at the bottom edge** instead of
  the launcher: the title, the unread badge, the running mark and a history button, over an
  undimmed page. A tap or a swipe up opens it at the lowest detent; every way of closing lands
  back on it, with `ag-ui-toggle` as before. It applies only with `data-small-viewport="sheet"`
  at or below the breakpoint, and is the launcher elsewhere. Style it through the
  `sheet-strip`, `sheet-strip-title`, `sheet-strip-badge` and `sheet-strip-history` parts and
  the `data-sheet-peek` stamp. Opt-in.
- **`data-sheet-undimmed`** names the largest sheet detent left undimmed: at it and below the
  page stays usable and the sheet is not modal. Its value must be one of
  `data-sheet-detents`. The element stamps `data-sheet-dimmed` while the open sheet is
  dimmed. Opt-in.

### Changed

- **Every open bottom-sheet detent now dims the page and is modal by default**: backdrop,
  `aria-modal`, the Tab trap and focus restore together. In 0.33.0 only the detent `1` did,
  so the user could watch and use the page while the agent's visible actions ran at `0.6`.
  A host that set `data-small-viewport="sheet"` and wants that back sets
  `data-sheet-undimmed` to its largest detent below `1` (`"0.6"` with the default detents).
  A drag toward a dimmed detent fades the backdrop in. Hosts without the sheet see no
  change.

- **go-services' inbox golden now conforms to the agents schema.** Its seeded interrupts carry
  a `reason`; the new golden is copied in and a test validates it. Test data only; nothing owed.

## [0.33.0] — 2026-12-10

### Added

- **A bottom-sheet phone shape:** `data-small-viewport="sheet"` shows the panel as a sheet
  with detents (`data-sheet-detents`), a handle, and swipe and backdrop close, which
  `data-sheet-dismissible="false"` turns off. Each new resting height fires
  `ag-ui-sheet-detent` (`SHEET_DETENT_EVENT`, with a `SheetDetentDetail`). Style it through
  the `sheet-handle` and `backdrop` parts and the `--ag-ui-sheet-backdrop` and
  `--ag-ui-sheet-top-gap` tokens. Opt-in.
- **`data-small-viewport-breakpoint`** moves the width, 600px by default, at which the panel
  takes its phone shape. Opt-in.

### Changed

- **Every host is stamped with `data-narrow`** while the screen is at or below the
  breakpoint, whether or not it sets either attribute above. It is there to style against,
  and nothing needs doing.
- **`UiStrings` has a new required key, `sheetHandle`** (the sheet handle's label). A host
  that types a full strings object must add it, with or without the sheet.

### Fixed

- **Tab in the thread drawer and the checkpoints popover wraps at the real first and last
  stops.** It skips controls that cannot take focus: CSS-hidden, disabled or
  `tabindex="-1"`. Before, it could stall on one. Nothing to do.

## [0.32.0] — 2026-12-09

### Added

- **The server contract covers the composer's four surfaces.** `attachments`, `transcribe`,
  `tools` and `skills` each have a page under `docs/contract/` and a schema beside it
  (`attachments.schema.json`, `transcribe.schema.json`, `tools.schema.json`,
  `skills.schema.json`), shipped in the package with the others. Each page quotes bodies
  recorded from django-ag-ui 0.102.0's own views by a new `scripts/record_*_fixture.py`, and a
  test validates every recorded body against its schema and feeds it to the component's parser.
  `attachments.md` states the promise a server makes by declaring the surface: its run reads
  `metadata.attachments`. New schemas, so the contract version stays 1. Nothing a host sets
  changes.

### Changed

- **`<ag-ui-answer>`'s `runId` and `messageId` are now recorded against django-ag-ui 0.102.0,
  the release whose stored bodies carry `run_id` and `message_id`** (0.31.0 named no version).
  `tests/fixtures/answers.json` is re-recorded from it, and the host API tests and the demo
  read the recorded ids instead of edited bodies. Nothing changes for a host; the schema
  already took both keys as optional.

## [0.31.0] — 2026-12-09

### Added

- **`<ag-ui-answer>` has a host API.** Lifecycle events, bubbling and composed:
  `ag-ui-answer-loaded`, `-streaming`, `-done`, `-regenerated` and `-error`, each with an
  `AnswerEventDetail` (`threadId`, `status`, `generatedAt`, `degraded`, `canRegenerate`), and
  their names exported from `./answer`. Read-only `threadId`, `runId`, `messageId`,
  `generatedAt`, `degraded` and `canRegenerate`. `runId` and `messageId` read a body's
  `run_id` and `message_id` and are `null` when a server sends neither (django-ag-ui 0.101.0
  does not); `runId` and `threadId` also come from a stream's `RUN_STARTED`. Opened again after
  a streamed answer, the element sends nothing, so `generatedAt`, `messageId` and `degraded`
  stay unset until `src`, `skill`, `subject` or `version` changes. A settable `open` property
  and an `open` attribute, reflected, that only ever GET: a `404` shows a new `empty` state with
  a `generate` part, and never POSTs. A `generate()` method POSTs `{subject}`, or regenerates a
  shown answer where `canRegenerate`. `AnswerState` gains `"empty"`, and `strings` gains `empty`
  and `generate`.
- **`<ag-ui-answer>` stays open across a change of `src`, `skill`, `subject` or `version`.** An
  open element drops the answer shown and GETs the new one at once, firing `loaded`; a `404`
  shows the `empty` state, and nothing is POSTed. A closed element stays closed and sends
  nothing. Before, the change closed the panel and the next open fetched. A host that relied on
  the change closing the panel now closes it itself, and a host with an exhaustive switch over
  `AnswerState` must handle `"empty"`.

- **The server contract covers runs that outlive the page.** `docs/contract/thread-runs.md` and
  `thread-runs.schema.json` state the routes the chat derives beside each thread: the run log at
  `events/` (the probe reads `run_id` and `status`), `cancel/`, and the three task controls with the
  bodies the component sends and the refusal `reason` codes it words. `docs/contract/runs.md` and
  `runs.schema.json` state the run index at `data-runs-url` and its `resume/` and `fork/` siblings,
  and that the checkpoint panel and the inbox find `resume/<run>/` from two bases, which agree only
  when `data-runs-url` is the run endpoint plus `runs/`. New recorders
  (`scripts/record_task_routes_fixture.py`, `scripts/record_run_index_fixture.py`) record both
  surfaces from django-ag-ui on PyPI; a test validates every recorded body against its schema and
  feeds it to the component's parser. The contract version stays 1. Nothing changes for a host.

- **Contract pages and schemas for the agents directory, the inbox and the answers surface.**
  `docs/contract/agents.md` with `agents.schema.json` states what `<ag-ui-agents>` reads from
  `data-agents-url` and `data-inbox-url`: an entry's identity, its route URLs (`null` or absent
  leaves the chat attribute unset) and its optional AG-UI `capabilities`, and an inbox row as a
  threads row plus `agent_id` and an optional `run_id`. `docs/contract/answers.md` with
  `answers.schema.json` states what `<ag-ui-answer>` reads, with `run_id` and `message_id`
  optional and `text` required on a done answer only. The schemas are new, so the contract version stays 1. A new recorder,
  `scripts/record_agents_directory_fixture.py`, records django-ag-ui's directory and inbox, and
  go-services' two directory goldens are copied in as test data: django-ag-ui's bodies and
  go-services' directory validate; go-services' inbox golden does not, since its seeded
  interrupts carry no `reason`. Nothing for a host to opt into.

- **Contract pages and schemas for the skill editor, routines, connectors and the MCP Apps bridge.**
  `docs/contract/skill-editor.md`, `routines.md`, `connectors.md` and `mcp-apps.md`, each with a
  `.schema.json` stating the required part of every body under `$defs`, every object open to other
  keys, and shipped in the npm package. `connectors.md` names the trailing-slash item routes and
  the `<prefix>__<tool>` run-name split as contract keys; `mcp-apps.md` states the route's request,
  its `{"result"}` and `{"error": {"code", "message"}}` answers and the activity. A new recorder,
  `scripts/record_mcp_apps_route_fixture.py`, records the route's success and refusal bodies from
  django-ag-ui 0.101.0 into `tests/fixtures/mcp_apps_route.json`. A test per page validates every
  recorded body against its schema and feeds it to the component's own parser. Nothing changes for
  a host.

## [0.30.0] — 2026-12-09

### Added

- **The server contract has an index, a version rule and its first surface schema.**
  `docs/contract/index.md` states the contract the web component owns, with django-ag-ui and
  go-services each conforming and neither privileged: the surfaces with their gating attributes
  and levels 0 to 4, and the version rule. The contract version stays 1; the release that changes
  a required part raises it, a new schema or a wording edit does not. `docs/contract/versions.json`
  records it with a hash of each schema, and `scripts/check-contract` (in `make lint` and CI)
  fails when a schema recorded on `main` changed or went away without a rise.
  `docs/contract/threads.schema.json` states the required part of every threads body under
  `$defs` (`list`, `row`, `interrupt`, `detail`, `message`, `renamed`, `error`), every object open
  to other keys; it ships in the npm package beside `capabilities.schema.json` with a raw-GitHub
  `$id`. A test validates every body recorded from django-ag-ui against it and feeds the same
  bodies to the component's thread store. Nothing changes for a host.

- **The server contract names the run.** `docs/contract/run.md` says level 0 is the AG-UI run POST and
  nothing else, and lists what rides on a run beyond AG-UI 1.0 with what a server that ignores each
  loses. Docs only; no host opt-in.

### Fixed

- **An editor bound to a chat follows the chat's capabilities document.** `<ag-ui-routines>`,
  `<ag-ui-skills>` and `<ag-ui-connectors>` with `for=` (or `chat`) on a chat with
  `data-capabilities-url` made their request even when the document omitted the surface; they now
  draw nothing and request nothing. Unbound editors and chats without the URL are unchanged.
  A bound editor reads the document as the chat does: a `surfaces` that is not an array declares
  nothing, and an empty `data-capabilities-url` is unset. A gated editor leaves the chat's
  `ag-ui-open-editor` unanswered, so a handed-over Connect no longer reaches a connectors route
  the document omits, and a bound editor asks again when `chat.reload()` re-reads a document
  that failed. The public `EditorChat` type now requires `getCapabilities()`: a host typing its
  own chat-like object as `EditorChat` adds it. No host opt-in.

### Changed

- **`<ag-ui-agents>` mounts an entry's `connectors_url`.** The provider now sets its chat's
  `data-connectors-url` from the directory entry's `connectors_url`, as it sets
  `data-capabilities-url` from `capabilities_url`; django-ag-ui lists both from 0.101.0. An entry
  that sets the key to `null` removes the attribute; an entry without the key (an older server)
  keeps a `data-connectors-url` the host set on the chat, so no host loses its Connectors row.
  `AgentEntry` gains `connectors_url`. The capabilities documents and directory entries
  django-ag-ui 0.101.0 serves are recorded into `tests/fixtures/capabilities.json` by
  `scripts/record_capabilities_fixture.py`; a test validates each document against
  `capabilities.schema.json` and mounts each entry.

## [0.29.0] — 2026-12-09

### Added

- **The server contract has one section, and django-ag-ui is one conforming server.** The docs say
  "a conforming server" where they named django-ag-ui, and its CSRF header and cookie, auth, route
  mounts, extras and release floors live on `docs/contract/django-ag-ui-profile.md`. The threads
  contract moved to `docs/contract/threads.md` (the old page is a stub), and a "Server contract"
  nav section lists it, the capabilities document and the profile. The standalone editors' docs
  state that `data-csrf-header` sets the header and that its default `X-CSRFToken` is the
  profile's value. Comments in `src/` that call a contract key say the WC defines it and
  django-ag-ui implements it. No behaviour change; django-admin-agent and the gallery owe nothing.

- **A lone chat reads a capabilities document.** `data-capabilities-url` names a JSON document:
  AG-UI's `AgentCapabilities` plus `contractVersion` (an integer from 1) and `surfaces` (the names
  of the optional surfaces served). Set, the chat uses a surface only when the document names it
  and its attribute is set; one left out sends no request and draws no control. A missing, failed,
  non-JSON or `surfaces`-less document is level 0: every optional surface is hidden and the
  console says why once, so an older server no longer fails silently. A `contractVersion` below
  the chat's (1), or none, warns once. Surface requests wait for the document; the run POST never
  does, and a run in flight is never cut short. `getCapabilities()` on the chat resolves the
  document (`CapabilitiesDocument`, exported). An `<ag-ui-agents>` entry's `capabilities_url`
  fills the attribute on its chat. The contract page and schema are
  `docs/contract/capabilities.md` and `capabilities.schema.json`, which the npm package ships.
  Opt-in: a chat without the attribute behaves as before, so django-admin-agent and the gallery
  owe nothing. django-ag-ui would serve the document at `capabilities/` and add `capabilities_url`
  to each directory entry.

- **The vendored build's size plugins are exported for a host's own bundler.**
  `@artooi/agents-web-components/build-plugins/esbuild` exports `zodNamespaceImport` and
  `protoStub` as esbuild plugins, and `./build-plugins/vite` the same two as Vite (and Rolldown)
  plugin factories. The vendored bundle is built with the exported esbuild pair. With them, a host
  bundling `./chat` with esbuild under the zod 4.6 a fresh install resolves lands at 210,990 bytes
  gzipped rather than 291,758, against the vendored bundle's 206,599; with Vite 8, 203,529.
  `docs/install.md` gains "Bundling the npm package", with both snippets, what each plugin drops,
  and a zod 3 override for the rest of the gap. Opt-in: a host without a build step,
  django-admin-agent and the gallery owe nothing.

- **`MemoryStore`, a conversation store that writes nothing to Web Storage.** Exported from the
  root entry; `clear()` with no argument empties it. `docs/durability.md` gains a sensitive-data
  section: what a reload loses, a sign-out recipe for a host with no `user-key`, and every other
  key the element writes. Opt-in: a host keeps `SessionStorageStore` unless it assigns another
  store, so django-admin-agent and the gallery owe nothing.

- **One page for the wire extensions.** `docs/extensions.md` lists every `ag_ui.*` `CUSTOM` name
  the component reads or emits (value, direction, producer, source), the message metadata keys it
  reads, the `RunAgentInput.context` entries it sends (`page_map`, `place`) and the `x-*` schema
  keys, and says why they ride in `metadata` (the real `HttpAgent` strips undeclared message
  keys). A test fails when `src/` names an extension the page omits. Docs only; nothing owed.

- **React 17 and 18 hosts.** The Framework hosts section of the authentication page gains a
  recipe: a hook that creates, configures, listens to and removes the element, a React tree
  rendered into an activity renderer's node (`ReactDOM.render` and `createRoot`, updated in place
  through `context.previous`, inert when `live` is false), MUI/emotion inside the shadow root, and
  what React 19 changes. Each renderer unmounts its tree in the new `dispose(node)`. Docs only;
  django-admin-agent and the gallery owe nothing.

- **An activity renderer can let go of what it mounted.** `ActivityRegistration` takes an optional
  `dispose(node)`, called once for each node the component takes out of the transcript: a redraw
  that returns a new node, a `null` or empty-fragment render, a new chat, a thread switch, a
  restore or Retry, and the element leaving the document. It is never called for a node returned
  again as `context.previous`. Moving the element disposes on the way out and redraws from history
  on the way back. A throw is logged and ignored. This is where a renderer that mounts a framework
  tree unmounts it (`root.unmount()`, `ReactDOM.unmountComponentAtNode`); `render` stays pure.
  Host opt-in: a registration without `dispose` behaves as before. Nothing owed by
  django-admin-agent or the gallery, neither of which registers an activity renderer.

## [0.28.0] — 2026-12-08

### Added

- **A guide load reads as a guide.** A run that names the guides it offered in a `CUSTOM` event
  `ag_ui.guides_offered` (`{ names: string[] }`, django-ag-ui 0.100.0; `GUIDES_OFFERED_CUSTOM_NAME`)
  has a `load_capability` call for one of them drawn as `Reading the guide <name>` (ui string
  `readingGuide`, part `run-notice-guide`) in place of `Using skill <name>`. The names are kept per
  thread for the element's life, the union over its runs: a new thread starts with none, and
  switching back to a thread finds its names again. Any other load, and every load from a server
  that never sends the event, still draws `usingSkill`. The event still reaches the page as
  `ag-ui-custom`. After a reload the names come from the thread history `data-threads-url` returns
  (`GET <threads>/<id>/`), whose `guides_offered` list is the union over the thread's runs, read
  before any stored message is drawn; a reload that reconnects to a run still going
  (`data-detach-runs`) also gets the event again from the run's replayed log. A history with no
  `guides_offered` key (an older server), or one with none, draws every stored load as `usingSkill`.
  `ConversationStore` gains an optional `guidesOffered(threadId)`, which `RemoteConversationStore`
  answers from that list; a host's own store may leave it out, and its reloads then draw
  `usingSkill`. Host opt-in: a host that overrides `usingSkill` (a translation) adds `readingGuide`
  beside it, or guide loads show the English default; a host that styles `run-notice-skill` styles
  `run-notice-guide` too. The gallery's svelte frontend, whose German `CHAT` table overrides
  `usingSkill`, adds `readingGuide`; django-admin-agent passes the host's `STRINGS` setting through
  and overrides nothing: nothing owed there. An older server is unchanged.

- **The connect-row and guide event names are exported.** `CONNECTORS_NEED_CONNECT_CUSTOM_NAME`
  and `GUIDES_OFFERED_CUSTOM_NAME` are now exported from the package entry, as
  `INVALIDATE_CUSTOM_NAME` is; the docs named the first without it being importable. Nothing owed.

- **The page map lists the alerts a page shows.** `pageMapFrom()` lists each shown
  `role="alert"` region with text under a new `alerts` kind (`{ handle, text }`, text up to 200
  characters, at most 5, capped through `limits.alerts`), so after a page action the agent's
  `read_page` returns what the page refused (a drop onto a taken slot, say) instead of the
  action's `{ dragged: true }` alone. A new export, `pageAlertsFrom(root?)`, returns the same
  entries as `[{ text }]` without stamping, for a host that builds its own page map. The
  `read_page` tool's description now names alerts. Host opt-ins: a host on `pageMapFrom()` gets
  the entry in every run's context and `read_page` without a change, a few more bytes per run
  while an alert is shown; a host with a hand-built map adds `alerts: pageAlertsFrom()` to it
  (the gallery's four frontends, whose refusal banner is a `role="alert"` line, and whose slot
  guide can then drop its re-read-positions step). django-admin-agent builds its own map and
  reads Django's `.errorlist` in its landed-page result; it uses neither: nothing owed.

### Changed

- **The Connect row is drawn on each run that names the connector.** A run that left a connector
  out for want of the caller's credential draws its row in that run's answer, even when an
  earlier run of the thread drew one: before, the row came only on the first run, and a later
  answer said the connector was not connected with no button beside it, its row possibly scrolled
  away. Two events in one run still draw one row, and signing in to the connector, or an
  `ag_ui.connectors_changed` naming it, removes every one of its rows. Host-visible: a host that
  counts `[part~="connector-connect"]` rows sees one per such run instead of one per thread;
  nothing to opt into, nothing owed by django-admin-agent (no connectors panel) or the gallery.

## [0.27.0] — 2026-12-08

### Changed

- **A smaller main bundle.** The main vendored bundle no longer carries the protobuf codec and its
  runtime (about 100 KB minified, 16 KB gzipped): it reads AG-UI over SSE only, and a response
  typed `application/vnd.ag-ui.event+proto` now fails the run with "this bundle reads AG-UI over
  SSE only". The npm library build is unchanged. With the stylesheet change below, the main
  vendored bundle goes from about 952 KB to 748 KB minified, and from 257 KB to 206 KB gzipped
  (measured with `gzip -9`). No family server sends that media type: nothing owed.
- **A lighter answer.** `<ag-ui-answer>` reads its run's stream with a small SSE reader of its
  own in place of the AG-UI client, so `./answer` and its vendored file carry none of the
  protocol packages or zod: the vendored file drops from about 317 KB to 97 KB minified (81 to
  33 KB gzip). An HTTP error, an abort, a `RUN_ERROR` and a stream that ends before
  `RUN_FINISHED` fail as before. The reader is lenient where the client was strict: text sent
  before its `TEXT_MESSAGE_START` draws, events after `RUN_FINISHED` are ignored, and CRLF and
  CR line endings now read. Nothing owed.
- **A lighter tarball.** The vendored bundles' source maps (`dist/*.bundle.js.map`) are no longer
  published, which cuts about 7.8 MB from the unpacked package; the library's `.js.map` and
  `.d.ts.map` files and `src/` stay. `django-admin-agent` strips `sourceMappingURL` when it
  vendors the bundle, and no family consumer reads the bundle maps: nothing owed.
- **A size budget for every vendored bundle.** `BUNDLE_BUDGET` in `esbuild.config.mjs` holds a
  minified and a `gzip -9` ceiling per vendored file (its landed size plus 3%), and
  `tests/bundle_budget.test.ts` builds each file from the options the build uses and fails when
  one grows past its ceiling or carries a forbidden input: a zod locale other than `en`, zod's
  JSON Schema code, `@ag-ui/proto` or `@bufbuild/protobuf`. The build refuses a forbidden input
  in any vendored file, where it checked only zod's JSON Schema code in the main and answer
  bundles. Packaging only: nothing owed.
- **Stylesheets ship without their comments.** The build drops the CSS comments from every
  `*_styles.ts` module and collapses each run of whitespace to one space
  (`scripts/strip_css_literal.mjs`), leaving quoted strings and every `${...}` hole as written,
  which takes about 104 KB minified (35 KB gzipped) off the main vendored bundle, about 2 KB
  each off connectors, routines and skills, and as much off the library build. A literal with a
  backslash outside a string followed by whitespace is left as written, so a CSS escape never
  eats a combinator. Chromium parses every stripped sheet to the same rules as its source. The
  source keeps its comments. No host opt-in: nothing owed.

## [0.26.0] — 2026-12-08

### Added

- **A Connect row for a connector the run left out** (django-ag-ui 0.99.0). On the CUSTOM event
  `ag_ui.connectors_need_connect` (`CONNECTORS_NEED_CONNECT_CUSTOM_NAME`) the chat draws one row
  per connector where the event arrives (part `connector-connect`, `data-connector-id`): "Linear
  (mcp.linear.app) is not connected, so its tools were left out of this answer."
  (`connectorNeedsConnect`) with a Connect button (part `connector-connect-button`). A shared
  connector the viewer cannot edit says "Ask an editor to connect Team drive."
  (`connectorNeedsEditor`) with no button, and without `data-connectors-url` a row draws its text
  alone. Drawn once per thread view, never stored, so a reopened thread shows none; it goes when
  the viewer signs in to that connector in the chat's panel or a `connectors_changed` names its
  id. The event still reaches the page as `ag-ui-custom`.
- **`openConnectors(id?)`**: with an id, the panel opens on that connector's screen once the list
  loads (the list when it holds no such connector); the row's Connect calls it. With
  `data-editors="external"`, Connect fires `ag-ui-open-editor` with `connectorId`, and a bound
  `<ag-ui-connectors>` opens on that connector.
  Opt-in: nothing owed; a page with `data-connectors-url` gets the Connect button, one without
  gets the text, as soon as its server sends `ag_ui.connectors_need_connect`.

## [0.25.0] — 2026-12-08

### Added

- **The place entry names the route the user is on.** The `place` context entry now carries
  `route_id`, the id `navigate_to_route` takes, so a server can scope what it tells the agent to
  the page (django-spec-agents' guides). `Place` gains `routeId`: a host's `getPlace` may set it,
  and when it does not, the `routeMap` route matching `location.pathname` fills it; with no
  `getPlace` the matching route stands in as before and brings its id. No route map and no host
  `routeId` sends no `route_id`, and a withheld place sends no entry at all. The exclusion is still
  keyed on the href. Opt-in: a `routeMap` (or a `routeId` from `getPlace`); a host with neither
  sends the entry as before.

## [0.24.0] — 2026-12-07

### Added

- **A connector's MCP App view calls its own connector's tools, each call asked** (django-ag-ui
  0.98.0). A connector view's `tools/call` is no longer refused before any card: every call waits
  on a card beside the view naming the connector, its host, the tool and the arguments
  (`connectorViewConfirmTool`), with no always allow, and goes to the `mcp-apps` route only once
  the user confirms. Declined, the view is answered `-32000` "Tool call denied" and nothing is
  sent; the route's refusal (a tool the user has not approved and turned on) reaches the view with
  its own code. `ui/initialize` now advertises `serverTools` to a connector's view, and its
  `ui/message` stays refused. The connectors panel draws the tools a server offers only to its
  view (`appTools` in a test) under "Used by this connector's view" (`connectorAppTools`,
  `connectorAppToolsNotice`, `connectorToolForView`; part `connector-app-tools`): one switch each,
  a new one off, left out of Turn all on and of the count, locked at Asks every time, and Save
  sends every one with `appOnly: true` and its `viewUri`; a read-only connector's screen lists by
  name the ones its editor turned on. A first-party view is unchanged.
  Opt-in: nothing on the page beyond the connector views a host already draws (`registerMcpApps`
  with a `sandboxProxyUrl`); the server needs django-ag-ui 0.98.0, and the user turns each tool on
  in the panel. Against an older server the panel draws no new section, and a call the user
  confirms is answered by the route's `-32601`.

- **`registerMcpApps` `url` may be a function.** A string `url` is fixed at registration, so a host
  that switches agents on one element (a new `endpoint`) kept posting view reads and tool calls to
  the first agent's `mcp-apps/` route. ``url: () => `${chat.endpoint}mcp-apps/` `` is read on every
  request and follows the element. Opt-in: pass a function; a string `url` behaves as before.

## [0.23.0] — 2026-12-04

### Added

- **MCP Apps views from the user's connectors** (django-ag-ui 0.96.0). An `mcp-apps` activity whose
  `serverId` is `connector-<id>`, stamped by the server with its connector (`connector: {id, name,
  host, editable}`) and the `connectDomains` the host allows it, is drawn by `./mcp-apps` through
  the sandbox proxy, never `srcdoc`. Above its frame, inline and in fullscreen, a line names whose
  view it is (`connectorViewProvenance`, or `connectorViewProvenanceShared` for a connector the
  caller may not edit; part `mcp-app-provenance`). Its CSP keeps only the declared `connectDomains`
  the host allowed and drops any source reaching the page's own host; the declared `connectDomains`
  left out are named under the line (`connectorViewRefusedDomains`, part `mcp-app-refused`). It is
  read-only: its `tools/call` and `ui/message` are refused with `-32000` before any card, and its
  `ui/open-link` waits on a card naming the connector and the link's host
  (`connectorViewConfirmLink`). A read refused with `-32001` at `200` (not connected, or the sign-in
  is gone) reads `connectorViewSignIn`. `McpAppActivity` gains `connector` and `connectDomains`, and
  `./mcp-apps` exports their `McpAppConnector`; `ActivityRegistration` gains `connectorViews`, which
  `registerMcpApps` sets with a `sandboxProxyUrl`. Opt-in: both ends. The server mounts its
  connectors with `ConnectorMount(views=True)` on django-ag-ui 0.96.0 or later, and the page
  registers `registerMcpApps` with a `sandboxProxyUrl`; without the proxy, from an older server or
  without the stamp, a connector's view stays the `connectorViewWithheld` line as before. A host
  with its own `data-strings` table should translate the five new `connectorView*` keys.
- **The connectors panel reviews a tool's view** (django-ag-ui 0.96.0). A test that lists an
  approved tool naming another view than the approved one (`viewChanged`) shows the row as
  View changed with Review, tags the tool View changed, and explains that the tool keeps working
  while its view stays hidden. Save sends each tool's `viewUri` as the test listed it, which is
  what approves a view; a test from a server before views lists none and Save sends none. A
  Save refused as stale (`409`, `field: "tools"`) tests again and shows the server's message. A
  test or Save answered `409` with `status: "needs_sign_in"` shows the row as Sign in again,
  with Connect, where it read Not reachable before. `ConnectorTool` gains `viewUri`,
  `viewChanged` and `viewListed`; `ConnectorTest` gains `{kind: "signIn"}`; row `data-status`
  gains `view-changed` and `sign-in`. Opt-in: none beyond the server; a host with its own
  strings table should translate `connectorViewChanged`, `connectorSignInAgain`,
  `connectorSignInAgainBody`, `connectorToolViewChanged` and `connectorViewChangedNotice`.

## [0.22.0] — 2026-12-02

### Added

- **Team connectors in the connectors panel** (django-ag-ui 0.94.0). The panel's list now reads
  `GET connectors/available/`, every connector the caller sees, and keeps the editor's routes
  for every write. A connector the caller may not edit (`editable: false`) is a read-only row:
  its name, host, On or Off with no toggle, and the caller's own sign-in, Needs authorization
  with Connect (the same popup) or Connected with Sign out (`DELETE connectors/<id>/authorize/`,
  only the caller's credential). A shared-credential row says Connected for the team or Not
  connected: ask an editor, with no button. Opening a read-only row lists the names of the tools
  an editor turned on, under Tools, with nothing to edit, remove, test or review. The add form gains "One
  credential for everyone", sent as `sharedCredential: true`; a host that refuses it shows its
  message as for any refused create. New exported types `ReadOnlyConnector` and
  `ListedConnector` (`./connectors`); `ConnectorEntry` gains `sharedCredential`. New parts
  `connector-state`, `connector-detail-status`, `connector-shared` and `approval-always-asks`; a read-only row carries
  `data-read-only`, `data-enabled`, and `data-status` `connected`, `auth`, `team` or
  `team-missing`. Opt-in: none for a host already on django-ag-ui 0.94.0 or later; a host on
  0.93.0 must upgrade the server, since the panel's list is the new route and against 0.93.0 it
  reads "Connectors could not be loaded." A host with its own `data-strings` table should
  translate the new keys (`connectorOn`, `connectorMemberConnected`, `connectorSignOut`,
  `connectorTeamConnected`, `connectorTeamNotConnected`, `connectorReadOnlyNotice`,
  `connectorReadOnlyNoTools`, `connectorReadOnlyTools`, `connectorShared`, `connectorSharedHint`, `connectorSignedOut`,
  `connectorMemberSignedIn`, and in the chat `connectorProvenanceShared` and
  `approvalSharedAsks`), or those lines read in English.

### Changed

- **A connector's provenance line says "your connector" only for an `editable: true`
  connector, and "a shared connector" otherwise** (`connectorProvenanceShared`), read from the
  run's `metadata.connector` on the tool call and the approval interrupt, never from the panel,
  so a chat without the panel says it too. An older server's connector, which sends no
  `editable`, now reads as shared. A read-only connector's approval card, which already had no
  Always allow box, now says in its place that every call to a shared connector asks
  (`approvalSharedAsks`). No opt-in.

### Fixed

- **A connector's screen sets its notices apart.** The URL and stacked notices on a connector's
  tools screen sat flush against each other, two wash boxes reading as one; each notice after
  the first thing on the screen now has 8px above it, and the tools head after a notice 12px.
  No opt-in.

## [0.21.0] — 2026-12-02

### Added

- **`<ag-ui-connectors>`, and a connectors panel in the chat.** A new entry,
  `./connectors` (and `./connectors/bundle`), draws django-ag-ui 0.93.0's connectors editor:
  the user's remote MCP servers with their status, an add form with host presets
  (`data-connector-presets`), sign-in in a popup that completes only on a message from the
  connectors URL's origin and from that popup (or, when the popup closes without one, as a
  provider page sending COOP forces, on the list reading the connector signed in), and each
  connector's tools with Turn all on and a per-tool Ask or Always allow that the server's policy
  can lock. Changed tools wait for approval; Off keeps the sign-in, Remove signs out.
  `<ag-ui-chat>` gains `openConnectors()` and `closeConnectors()` and a Connectors row in the
  header's More menu (a header button instead with `data-connectors-button`), and an open list
  reloads on `ag_ui.connectors_changed`. Under `data-editors="external"` the row asks the page
  with `ag-ui-open-editor`, `editor: "connectors"`, which a bound `<ag-ui-connectors>` answers.
  Opt-in: setting `data-connectors-url` on the chat makes the More row appear, and with it the
  More button, so a row that fitted without More now keeps at most four controls beside it; on
  `<ag-ui-connectors>` it is the element's URL. Without the attribute nothing changes.
  A connector's tool call (its `TOOL_CALL_START` carries `metadata.connector`) shows the
  connector's name, its host and "your connector" on its card, live, and read back when the
  store kept the call's `metadata`. An MCP App view from a connector (`serverId`
  `connector-<id>`) is drawn as one line saying it is not shown, live and read back, whoever
  registered `mcp-apps`. Neither needs an opt-in, but a host with its own `data-strings` table
  should translate the two new keys, `connectorProvenance` (`{name}`, `{host}`) and
  `connectorViewWithheld`, or those lines read in English. A chat removed or moved while its
  connectors panel is open drops a sign-in wait and comes back on the conversation.
  A connector call's approval card (its interrupt carries the same `metadata.connector`) shows
  that line under its prompt, and, when the chat has `data-connectors-url`, an "Always allow
  <tool>" box, named by the server's tool name (the run's `<prefix>__<tool>` after the first
  `__`) and absent for a connector whose `editable` is `false`. Approving with it ticked
  approves the call at once and, alongside, reads the connectors list and puts that entry back
  whole with the tool always allowed, so a later run skips the question; a policy's refusal
  (a `403` with a JSON `error`; any other `403`, such as a CSRF page, is a failure) shows the server's rule in the box's place, and any other failure a line saying it
  was not saved, neither holding the approval. Unticked, or denied, nothing is written. Writes
  from one batch go one after another; an open connectors list in the chat reloads once one is
  saved. `requestApproval` takes `metadata` and `alwaysAllow` options; a host's own
  `approvalRenderer` gets neither the line nor the box. Opt-in: the box needs
  `data-connectors-url`; the line needs nothing. A host with its own `data-strings` table
  should translate `approvalAlwaysAllow` and `approvalAlwaysAllowFailed` (`{tool}`), and
  `connectorAlwaysForbidden`, the notice on a connector's tools screen when the server's policy
  locks Always allow.
- **An approval form for a gated call's arguments.** Under `approveWithEdits`, a call whose
  tool has an argument projection (the catalog's `arguments`, or a client tool's
  `parameters.properties`) and no nested argument reads on the approval card as a labelled
  list, with Edit and Edit as JSON. Edit opens a field per argument, labelled by its title: a
  checkbox for a boolean, a number field for a number, a select over the choices' titles that
  sends the choice's constant, a date field for a `format: date` day, text otherwise. A hidden
  argument gets no field and is sent unchanged, an emptied text field sends an empty string
  (a null one stays null), and an emptied number or date field refuses on the card, naming it,
  as unparseable JSON does. Edit as JSON is the JSON field as before, and a nested call or a
  tool with no projection gets it at once. `requestApproval` takes a `display` option for
  the projection, and a field left alone sends its value as it came. Opt-in: only a host that
  sets `approveWithEdits` sees the form, and one that already sets it sees it wherever its
  server ships argument projections. For every host, the approval card's actions row now
  wraps: where Deny and Approve do not fit side by side (a narrow panel, the card inside a
  tool card), Approve drops under Deny instead of Deny overflowing the card; that is the only
  change without `approveWithEdits`.
  A host with its own `data-strings` table should translate the form's three new keys,
  `approvalEditFields`, `approvalEditJson` and `approvalFieldInvalid`, or its buttons and
  refusal read in English.

- **Hosts restyle the connectors view and the form fields like the rest of the panel.** New
  parts `connector-action`, `connector-notice`, `connector-tag` and `connector-seg` join the
  connectors view's parts, and `new-connector-button` and `connectors-button` are now listed. The
  key `connectorUrlPlaceholder` holds the server URL's placeholder. `--ag-ui-select-chevron`
  colours every select's chevron. The approval form's fields read `--ag-ui-input-bg` and focus in
  `--ag-ui-ring`, as the editors' fields do, and the connectors spinner turns at
  `--ag-ui-tool-spin-duration`. Unset, each draws as before.

### Changed

- **A summary template fills an enumerated argument with its label.** A `{status}` placeholder
  whose value strictly equals a choice's `const` in the call's argument display (a client tool's
  `parameters.properties`, else the catalog's `arguments`) now reads that choice's `title`, as
  the readable arguments list already did: "Search orders for acme in Running late", not "in
  late". A value no choice matches, a blank title and a tool with no choices fill with the raw
  value as before. No opt-in: a template over an argument that declares labelled choices
  changes its wording, nothing else.

- **`<ag-ui-answer>` follows a running answer through `answers/<skill>/events/`, and hides
  Regenerate when the server says the reader may not.** A running answer (`status:
  "running"`, or a POST's `409`) is now followed at
  `answers/<skill>/events/?subject=<id>&after=0`, never `threads/<id>/events/`, so a shared
  answer (django-ag-ui `AnswerSkill(shared_subject=...)`) can be followed as a per-principal
  one is. Every JSON body's `can_regenerate` is read: `false` hides Regenerate, `true` or
  absent shows it; a `403` on Regenerate shows the failed state. `degraded` is not drawn.
  No opt-in: nothing changes in the element's attributes, properties or events. The server
  floor rises to django-ag-ui 0.95.0, the release with the new route: on an older mount a
  running answer shows the failed state, while a stored or new one still draws.

### Fixed

- **A select draws its chevron inside the field, its text aligned with an input's.** Every select
  in the chat and the editor elements drops the browser's chevron, which sat on the border with
  the text indented past an input's, for one inset from the border in the field's ink. No opt-in.

- **A full-panel view's footer wraps rather than overflowing.** At the default 380px panel, the
  connectors screen's Test again and Approve changes ran past the panel's edge; a footer's buttons
  now wrap onto a second line, in the connectors, skills and routines views alike.

## [0.20.0] — 2026-12-02

### Added

- **A tool-call label can be filled from the call's arguments.** A tool schema's
  `x-summary-template` (`X_SUMMARY_TEMPLATE_KEY`), or the `data-tools-url` catalog's
  `summary_template` that django-spec-agents 0.31.0 emits, such as
  `"Search orders for {query}"`, labels the card head and the step-group row with the filled
  sentence. Placeholders fill from top-level string, number and boolean arguments; if any
  cannot be filled the label is the static one, as before. A filled template outranks every
  static label, a host's `toolSummaries` entry included. Values are set as text.
  `ToolCatalogEntry` gains `summaryTemplate`. No opt-in: the server or tool supplies the
  template, and a tool without one labels exactly as before.
- **A tool card's arguments read by what the server says about each one.** The
  `data-tools-url` catalog's `arguments` projection (django-spec-agents 0.31.0 and later), or a
  client tool's own `parameters.properties`, labels an argument by its `title`, draws an enum
  constant as its `oneOf` label, draws a `date` or `date-time` string through `Intl` in the
  browser's locale, and leaves an `x-hidden` argument out of the list. View raw still shows the
  exact JSON, constants and hidden arguments included. `ToolCatalogEntry` gains `arguments`, and
  `ToolCallCardOptions` gains `display` (a `PayloadDisplay`, the arguments region only), with
  `ArgumentDisplays`, `ArgumentDisplay`, `ArgumentChoice` and `PayloadDisplay` exported as types;
  a malformed projection costs that field, never the entry. No opt-in: a catalog or schema
  without these keys draws exactly as before.

## [0.19.0] — 2026-12-02

### Added

- **`<ag-ui-answer>`: a one-click answer about one subject.** A new element in a new entry,
  `./answer` (and `./answer/bundle`), with `defineAnswer`; nothing changes for a host that does
  not import it. `<ag-ui-answer src skill subject version>` talks to a django-ag-ui 0.93.0+
  answers mount: a click or keyboard activation, never a hover, asks
  `answers/<skill>/?subject=` and draws a stored answer; a `404` POSTs `{subject}` once and
  draws the run's stream as it arrives; a running answer (or a POST's `409`) is followed
  through `threads/<id>/events/?after=0`; Regenerate POSTs `{subject, regenerate: true}`. It
  sends no tools, messages or context, and never `version`: a change to it discards the answer
  shown, so the next open asks again. The answer is sanitised markdown. `headers`,
  `getHeaders` and `credentials` authenticate it as they do the chat. See
  [One-click answers](https://artui.github.io/agents-web-components/answer/).

### Changed

- **An opened step group draws its calls compact by default.** `data-tool-group-display` (and
  `toolGroupDisplay`) now reads `compact` for an absent or unknown value, where it read `full`,
  and the shadow CSS draws compact rows to match. No opt-in is needed; a host that wants the
  boxed cards back sets `data-tool-group-display="full"`. A lone step's row is expandable under
  the same mode.

- **A tool card draws a record as a readable list, not as JSON.** The arguments, and a result
  that parses to a JSON object, show as a label/value list: each key labelled the way the card
  head labels a tool name (`invoice_id` reads "Invoice id"), strings and numbers as written,
  booleans and null in words, a nested array or object as a count. Any other result keeps the
  pretty-print. Each list's heading row has a View raw control that swaps in the exact JSON the
  card showed before. A deferred call awaiting approval shows the list in every display mode.
  On by default, no opt-in; a host `formatToolPayload` that returns a node or string still owns
  its region and gets no View raw control, and one returning `null` now falls through to the
  list. New strings `toolPayloadViewRaw`, `toolPayloadHideRaw`, `toolPayloadYes`,
  `toolPayloadNo`, `toolPayloadEmpty`, `toolPayloadItems` and `toolPayloadFields`; new parts
  `tool-card-section-head`, `tool-card-raw-toggle`, `tool-card-fields`, `tool-card-field`,
  `tool-card-field-label` and `tool-card-field-value`. A test or stylesheet that read a
  region's text as JSON now reads the list.

## [0.18.0] — 2026-11-25

### Added

- **A request refused with `401` can go once more, with fresh headers.** Set
  `data-retry-unauthorized` (or `retryUnauthorized = true`) on `<ag-ui-chat>` or
  `<ag-ui-agents>`, and a request safe to repeat that the server answers with `401` is sent
  again after awaiting `getHeaders` again, so a token refreshed there reaches the retry. Off by
  default, read at each request. The reads retry (catalogs, the thread list and watch, poll and
  stream, the run index and run log, the directory and inbox watch, a `GET` or `HEAD` through
  `request()`), and so do a thread's rename, delete and read mark. The agent run, uploads,
  transcription, Stop's `cancel/`, a task's steer, answer and cancel, and any other write never
  do. A second `401` is handled as one is today. `RemoteConversationStore` and `RunIndex` take
  the opt-in as a new last constructor argument and `createHttpAgent` as `retryUnauthorized` in
  its options.

## [0.17.0] — 2026-11-25

### Added

- **An answer a fallback model gave names that model.** django-ag-ui 0.91.0 carries
  `metadata.model_id` and, only when a model other than the request's first answered,
  `model_fallback: true`, on `TEXT_MESSAGE_END` and on the stored assistant message. Such an
  answer now shows a muted **Answered by `<model_id>`** line under its text, above its
  sources, live and after a reload (from the thread endpoint or the browser's own store). An
  answer the first model gave shows nothing. Copy and a rating's `content` leave the line
  out. New part `answered-by-model`, new string `answeredByModel` (token `{model}`).
  `AgUiClientHandlers.onTextEnd` takes a fourth argument, the end event's raw `metadata`.
  Nothing to opt in to.
  See [The model a fallback answer came from](https://artui.github.io/agents-web-components/messages/#the-model-a-fallback-answer-came-from).

- **A child's report draws as a card from the child, and the wake line is hidden.** When
  a child's report woke its parent, the transcript drew the wake line and the raw
  `<task_output ...>` frame as user bubbles. django-spec-agents 0.28.0 and django-ag-ui
  0.91.0 mark them with `metadata.origin`; the component now hides a `wake` line and draws a
  `task_output` report or a `task_question` question as a card naming the child, holding
  the plain `task.body`, with a link to the child's thread that dispatches
  `ag-ui-open-thread` like a card's child link. Live (inside the enqueued-messages activity)
  and after a reload (the stored activity, or server-held history). The activity's
  "Added during the run" caption now shows only when a user line was taken in. New parts
  `child-report` (with `data-origin`, `data-outcome`) and `child-report-link`, new strings
  `childReport` and `childQuestion`. Nothing to opt in to.
  See [Child sessions](https://artui.github.io/agents-web-components/tool-calls/#child-sessions).

- **A skill editor row says whose skill it is.** django-ag-ui 0.91.0 adds `scope`
  (`"personal"` or `"shared"`) to each `skills/editor/` entry when the skill policy defines
  `scope(request, skill)`. The row now draws a badge after the skill's name, **Personal** or
  **Company**, as the part `skill-scope` with the value in `data-scope`. The words are the new
  strings `skillScope:personal` and `skillScope:shared`. A host names a label for a scope of
  its own with a `skillScope:<value>` key in `strings` or `data-strings` (on `<ag-ui-chat>` and
  `<ag-ui-skills>`), and `UiStrings` types that key. A scope with no label draws no badge,
  since its raw value may be an internal name. `EditorSkill` gains the optional `scope`;
  `EditorSkillDraft` leaves it out, so a save never sends it. Nothing to opt in to: an entry
  without `scope` draws as before. See
  [Whose skill it is](https://artui.github.io/agents-web-components/skills/#whose-skill-it-is).

- **Steer, answer and cancel a delegated task from its row.** With `data-threads-url` set, a
  live task's sub-agent row offers **Steer** (a field whose text is sent to the task),
  **Answer** (while the task waits on a question, shown beside the question's text) and
  **Cancel**, which asks the task to stop before its next model request and, once that
  request is on the stream, reads **Stop now** and stops it at once. Each is one `POST` to
  django-ag-ui 0.91.0's `threads/<id>/tasks/<task_id>/steer/` (`{"message"}`), `answer/`
  (`{"question_id", "answer"}`) or `cancel/` (`{"force"}`), with the element's headers and
  cookie policy, sent once and never retried. The server answers `202`, and the row changes
  only when the step for the act arrives on the stream, never on the click. A refusal is
  worded under the controls from its `reason` code. Under the default grouped tool display the
  delegating call settles as the task goes to the background, so its row reads done and folded:
  Steer and Cancel are inside that row, and the group opens itself, once for each open
  question, when the task asks one, so Answer is in view (fold it again and it stays folded
  until a new question arrives; a question with no id, or one shown with no live controls,
  opens nothing). The task steps' new `message`,
  `question`, `answer`, `truncated` and `source` keys are read, and the `subagent` part gets
  `data-source` (`user` or `model`) and `data-answerable` (the open question's id, while Answer
  is offered). New parts `subagent-controls`, `subagent-question`,
  `subagent-actions`, `subagent-steer`, `subagent-answer`, `subagent-cancel`,
  `subagent-reply`, `subagent-reply-input`, `subagent-reply-send` and
  `subagent-control-error`; new strings `subAgentControls`, `subAgentSteer`,
  `subAgentAnswer`, `subAgentCancelTask`, `subAgentForceCancel`, `subAgentSend`,
  `subAgentSteerPlaceholder`, `subAgentAnswerPlaceholder`, `subAgentControlFailed`,
  `subAgentControlFinished`, `subAgentControlNotWaiting` and `subAgentControlUnavailable`.
  **No new attribute to opt in to, but the controls appear wherever `data-threads-url` is
  set and a task step arrives:** a host on django-ag-ui 0.90.0, or without a `run_store`,
  shows them and every press is refused as "can't be controlled from here". Hide the
  `subagent-controls` part there, or upgrade the server to 0.91.0 with a `run_store`. See
  [Steer, answer and cancel](https://artui.github.io/agents-web-components/tool-calls/#steer-answer-and-cancel).

- **A folded tool group's row says how many of its calls were pre-approved.** When a reviewer
  model or a routine approved calls in the group with no one asked, the folded row gains "· 1
  pre-approved" (new strings key `toolGroupPreApproved`, with `{count}`). The opened group is
  unchanged. No opt-in.

### Changed

- **`pageMapFrom` lists SVG links.** An `<a>` inside an `<svg>` with an `href` or `xlink:href`
  (or `role="link"`) is now a `links` entry, with the same path-only `href`, and the HTML inside a
  `<foreignObject>` is listed too. `clickElement`, `pressButton`, `highlightThenClick` and
  `pressThenClick` dispatch a click event on an element with no `click()` instead of throwing.
  Nothing to opt in to for a host already using the walker; a host tool of its own that calls
  `.click()` on a resolved handle should allow for an SVG element.

### Fixed

- **Following a run the server starts on the thread on screen misses fewer of them.** Under
  `data-thread-status` or `data-poll-runs` with `data-detach-runs`: a list naming the thread
  `running` while the chat was busy is now asked again once the chat is idle, rather than
  dropped until the list changes; a server run that started in the moment the chat's own run
  ended is joined, rather than taken for the chat's own (the chat now knows its own run by the
  id its stream declared in `RUN_STARTED`, not by asking the run log as its run ends, so that
  request is gone); and a thread whose run the server parked (`waiting`) is restored, drawing
  what the run stored and offering the approvals it waits on, as opening the thread does. A
  parked run a restore found (offered, or parked on what the chat cannot offer) is the chat's
  own and is not restored again, after a Stop included. Nothing to opt in to beyond
  the attributes that already turn the join on.

- **A lone call's record of who let it through can always be reached.** In a one-step group, a
  call a reviewer model or a routine approved could not be opened under
  `data-tool-group-display="minimal"`, or when it had no arguments and a blank result, and a call a
  person approved or declined lost its "approved by you" / "declined by you" line with the card's
  head. The row now opens in each case, onto that note, so an approval answered on a call with no
  arguments and a blank result leaves the row open instead of folding it. No opt-in.

## [0.16.0] — 2026-11-25

### Added

- **An answer shows the sources it cites.** django-ag-ui 0.90.0 carries pydantic-ai's
  citations at `metadata.citations` on `TEXT_MESSAGE_END` and on the stored assistant
  message; the component now draws them as a collapsed **Sources (n)** list under the
  answer, live and after a reload. A `content` anchor's range is quoted, a `marker` anchor
  shown as code, and each source is a link (`http`/`https` only) or a document title, with
  its excerpts. Offsets are UTF-16 code units into each copy's own text, so a file-split
  answer (two messages live, one joined message stored) cites correctly in both. Copy and a
  rating's `content` leave the list out. New part `citations`, new strings `citations` and
  `citationDocument`. `AgUiClientHandlers.onTextEnd` takes a third argument, the end event's
  raw `metadata.citations`. Nothing to opt in to: an answer without citations is unchanged.
  See [Sources an answer cites](https://artui.github.io/agents-web-components/messages/#sources-an-answer-cites).

- **The sub-agent row draws a delegated task's life.** Under django-ag-ui 0.90.0's task
  control, the six new `ag_ui.subagent` phases (`backgrounded`, `steered`, `question`,
  `answered`, `cancel_requested`, `retried`) used to be dropped. The row now shows them on
  the server's status line, and the `subagent` part gets `data-task-id`, `data-background`
  (the reason), `data-awaiting-answer` (from a question until its answer),
  `data-cancel` (`requested` or `forced`) and `data-attempt`. `SUBAGENT_ERROR`'s `code`
  is carried too: `cancelled` and `unfinished` settle the row as `data-phase="cancelled"` or
  `"unfinished"`, worded by the new strings `subAgentCancelled` and `subAgentUnfinished`,
  instead of as a failure. A resumed task draws on the card of the call that resumed it.
  `AgUiClientHandlers.onSubAgentError` takes a third argument, the event's `code` (or
  `null`). Nothing is stored, so a restored thread draws no task progress. No controls:
  steering, answering and cancelling from the chat are not included. Nothing to opt in to:
  a delegation without task control is unchanged. See
  [Task control](https://artui.github.io/agents-web-components/tool-calls/#task-control).

- **A chat follows a run the server starts on the thread it shows.** When a server starts a run
  on a thread by itself (a child session's report waking its parent thread, say), a chat already
  showing that thread used to draw nothing until the thread was opened again. Two opt-ins now
  join it, both needing `data-detach-runs` and `data-threads-url` (django-ag-ui 0.82.0+): under
  `data-thread-status` (`poll` or `stream`), a list naming the open thread `running` while the
  chat is idle joins its run; the new `data-poll-runs` attribute does the same with no thread
  watch, by asking the thread's `events/?after=0&limit=1` every five seconds while idle. The
  probe names the run, so a chat never joins a run it drove or already joined, and it is asked
  once more as each of the chat's own runs ends. A host that already sets both
  `data-thread-status` and `data-detach-runs` gets the join with no change; any other host opts
  in with those or with `data-poll-runs`, and a chat with neither requests nothing new. See
  [Runs that outlive their connection](https://artui.github.io/agents-web-components/concepts/#runs-that-outlive-their-connection).

### Changed

- **A thread never read now shows as unread.** A `last_read_at` of `null` reads as unread in
  the thread list (`<ag-ui-chat>`'s drawer and `<ag-ui-threads>`) and in the inbox rows of
  `<ag-ui-agents>`, so a thread a routine started is listed as new. A running thread still is
  not unread. After upgrading, threads stored before the server kept read marks light up once,
  and count toward the launcher's unread badge, until each is opened. A read made before the first thread list is held and sent with
  it; a page reloaded before any list loses that read. No opt-in.

### Fixed

- **A `pageMapFrom` handle number is never given out twice in a document.** Once an element left
  the map, its number could go to a new element, so a model holding the old handle acted on the
  wrong one. Numbers now only grow, until the page loads again. No opt-in: a host using
  `pageMapFrom` gets it, and a host that does not is unaffected.

- **A lone call's "Approved by a routine" or "Approved by a reviewer model" note is drawn.**
  In the grouped tool display, a one-step group hid the card's whole head, the note with it, so
  opening the row showed no record that nobody had been asked. The head of such a card now draws
  the note and nothing else. The folded row itself is unchanged. Nothing to opt in to.

- **Picking a skill without a `prompt` from the slash palette leaves the composer empty.** The
  `/name` token was sent but the typed `/` query stayed in the box. A draft that does not start
  with `/` is still kept when a skill chip is clicked. No host change is needed.

## [0.15.0] — 2026-11-24

### Added

- **The vendored bundle ships its own types.** `dist/agents-web-components.bundle.d.ts` sits
  beside `dist/agents-web-components.bundle.js` in the tarball: one declaration file, rolled
  up with api-extractor, with the `@ag-ui/core`, `@ag-ui/client`, `dompurify` and `rxjs` types
  it needs inlined. A TypeScript host that vendors copies the two files and type-checks with
  no `node_modules`; `pnpm build` proves it by type-checking such a host in a scratch
  directory. A host that copies only the `.bundle.js` is unaffected. See
  [Install](https://artui.github.io/agents-web-components/install/#types-for-a-vendoring-typescript-host).

- **The threads contract is a docs page.** `docs/threads-contract.md` states every route, status
  code and row key of the server `data-threads-url` talks to (what the component requires and
  what django-ag-ui adds), the ETag and 304 rules, the stream framing, the 404 semantics, what
  restores a waiting approval, and that `GET <id>/` may carry `activity` messages the component
  redraws. Its examples are quoted from `tests/fixtures/thread_status.json`, re-recorded against
  django-ag-ui 0.89.0 (rows now carry `parent` and `routine`, and a waiting row `run_id`), with
  the detail, rename, delete and chart-restore answers added. The `data-threads-url` row and the chart docs
  link it, and the chart docs name django-ag-ui's `thread_activity_source`.

- **`getHeaders` may return a Promise**, so a host can await a token refresh before a request
  goes. Widened on `AgUiChat.getHeaders`, `AgUiAgents.getHeaders`, the inbox provider's
  `getHeaders`, `HttpAgentOptions.getHeaders` and the `RemoteConversationStore` constructor's
  header provider. Every request awaits it: the run, the thread list, detail, rename, delete and
  read, the thread and inbox watches (poll and stream), the run index, the catalogs, uploads,
  transcription, `request()` on the chat and the provider, and the inbox's answers. A rejected
  Promise fails that request with the same error and sends nothing; there is no retry. A
  synchronous source behaves as before, with no added microtask. Nothing to opt in to: assigning
  an async function is the opt-in. Host code that calls `chat.getHeaders()` itself and uses the
  result as a record now has to handle a Promise at the type level. An upload whose signal fired
  before it began is now rejected as cancelled rather than sent.

- **`pageMapFrom(root?, options?)`, a page-map walker a host opts into** with
  `chat.getPageMap = () => pageMapFrom()`. It reads the live DOM (open shadow roots included) and
  lists headings, landmarks, tabs, form fields, buttons, links, table column headers and open
  dialogs, each capped per kind (`PAGE_MAP_LIMITS`, with a `truncated` count). It never reads
  what a user put in a control: no field value, no password or hidden input, no
  `aria-valuenow` / `aria-valuetext`, no option text, and no text of a `contenteditable` region
  (an editable heading, tab or cell is listed as a field, and nothing inside a field is listed). No
  name or text, whether from content, a wrapping label, a header cell or an `aria-labelledby`
  reference, reads a textarea, select, input or output, an editable region, this package's
  elements, anything opted out, or anything not rendered. A link's `href` is its path (with the
  origin for another site), cut at 80 characters, and its scheme alone for anything but http(s).
  It skips this package's own elements, anything marked `data-agent-ignore` and anything hidden,
  `inert` or `aria-hidden`. Each entry carries a handle, `[data-agent-handle="n"]`, kept across
  reads while its element is listed and stamped on the element, which the default
  `resolvePageTarget` resolves, inside an open shadow root too: the default is now
  `resolvePageMapHandle`, which calls `document.querySelector` first and searches open shadow
  roots only when that misses and the target is exactly such a handle, so every other selector
  resolves as before. Opt-in: a host that sets its own `getPageMap`, or none, sees no change.

- **The place chip follows a `pushState` move by itself where the browser has the Navigation
  API.** The chat listens for `navigation`'s `currententrychange` beside `popstate` and
  `hashchange`, with or without `navigate` set, so a single-page app's chip names the new page
  between runs without a focus, an expand or a run. Without the API nothing changes and
  `refreshPlace()` still works; a host that already calls it reads twice per move, harmlessly.
  The [SPA section](https://artui.github.io/agents-web-components/host-seams/) names
  `refreshPlace()` and links the chip's freshness rules.

### Fixed

- **A sub-agent's tagged tool calls are the child's, never the parent's.** A `TOOL_CALL_*`
  event carrying `subagentRunId` (django-ag-ui 0.90.0 sends a delegation's tool calls this
  way, beside its `ag_ui.subagent` steps) drew a tool card of the parent's mid-turn. After the
  run the call was dispatched, so a child tool named like a frontend tool ran in the browser.
  A tagged call now draws no parent card and is never dispatched. The tagged messages
  `@ag-ui/client` keeps are skipped by a restored thread, and a child's call that never came
  back is no longer answered as "not finished" in the next request, where it reached the
  parent's history as a result with no call. The delegation row is unchanged. See
  [Delegated sub-agents](https://artui.github.io/agents-web-components/tool-calls/#delegated-sub-agents).
- **An inbox row words an approval by its `x-confirm` prompt.** For a server whose stored
  interrupt carries the prompt in `metadata["x-confirm"]` and the raw call in `message`, the
  summary now prefers the prompt, as the approval card already does, and falls back to the
  message when the prompt is absent, blank or not a string. django-ag-ui's rows are unchanged:
  their `message` is already the prompt. The approval card's wording is unchanged.

## [0.14.0] — 2026-11-24

### Changed

- **The README is a short landing page; the documentation is a site.** Every section of the
  old single-page README moved, unchanged, into an mkdocs-material site at
  <https://artui.github.io/agents-web-components/>, grouped into pages by topic and deployed
  to gh-pages with each release (`make docs` builds it, strict). Anchors keep GitHub's slugs,
  so a link to an old README heading finds the same heading on its page. The README keeps
  what the package is, install, a minimal quick start, the element list and a link per topic.
  The npm and License badges name the package URL-encoded (`%40artooi%2F...`), the CI badge
  uses the workflow file's path, and a Docs badge links the site.

## [0.13.0] — 2026-11-24

### Added

- **Make this a routine is an item in the header's More menu.** With `data-routines-url` set and
  a prompt on screen (also a restored one), More lists it after the other controls, and the row
  keeps at most four beside More as before; choosing it opens the routines
  view on the pre-filled New routine form, as the list's button does. It leaves with New chat,
  and `makeRoutine()` and the list-foot button are unchanged. It reuses the `makeRoutine`
  string, so a host that localised it needs no new key.
- **`<ag-ui-routines>` and `<ag-ui-skills>`: the routines and skill editors as elements of
  their own.** Each draws the view the chat opens in its panel, as an inline block that fills
  its container, from its own entry (`./routines`, `./skills`) and vendored bundle
  (`/routines/bundle`, `/skills/bundle`), neither in the main bundle. Each works alone with only
  its URL attribute (`data-routines-url`, `data-skill-editor-url`); bound to a chat by `for` or
  the `chat` property, or to an `<ag-ui-agents>` provider's chat, it takes the URL from there and
  sends through that one's `request()`. Its own `data-csrf-token` or `data-csrf-cookie` (sent as
  `data-csrf-header`, `X-CSRFToken` by default) is sent bound or alone, and wins per header over
  the chat's or provider's; `credentials` serves it alone only. Bound, Make this a routine reads
  the chat's conversation, a last result fires
  the cancelable `ag-ui-routines-open-thread` and then opens the thread in the chat or through the
  provider, Draft one with the agent asks the chat, and a skill write refreshes the chat's
  palette. Alone, the first and third are absent. Opt-in: a page that loads neither entry sees no
  change.
- **`<ag-ui-chat data-editors="external">` hands its editors to the page.** With it, the Skills
  and Routines buttons, Make this a routine and the palette's Manage skills fire the cancelable
  `ag-ui-open-editor` (`OPEN_EDITOR_EVENT`, `{ editor, fromConversation }`) instead of opening
  the panel view, for a bound editor element to answer. `openSkillEditor()`, `openRoutines()` and
  `makeRoutine()` still open the panel. Opt-in: without the attribute the chat behaves as in
  0.12.0. New methods for an editor element to call: `refreshSkills()` and `routineSeed()` on
  the chat, and `request(url, init?)` on `<ag-ui-agents>`, which sends the provider's `headers`,
  `getHeaders()` and `credentials`.
- **The routine form's time and timezone fields can be replaced through two named slots.** A
  control slotted as `routine-time` (value `HH:MM`, 24-hour) or `routine-timezone` (an IANA zone
  name) on the element takes the built-in field's place: the form writes the routine's value into
  its `value` when it opens and reads `value` on save. Opt-in: a host slots a control; without one
  the built-in fields are used.
- **`data-routine-minute-step`** sets the minute step of the routine form's time field (1 to 30,
  default 5), read when the form opens. Opt-in.
- **The routine form's timezone field suggests the browser's IANA zones** from a datalist, the
  routine's and the viewer's zone among them. No opt-in.

### Changed

- **The routine form's time is two themed selects, hour and minute, instead of a native time
  input**, so its drop-down follows the panel's theme rather than the browser's (a dark popup
  over a light panel before). The pair is one group named by its caption, and the wire still
  carries `HH:MM`. A minute off the five-minute step is kept as its own option. New strings
  `routineHour` and `routineMinute` name the two selects; a host that localises the form adds
  them. The pair is the new `routine-time` part. No opt-in.

### Fixed

- **`<ag-ui-inbox variant="list">` shows a focus ring when focus falls back to the list.** Answering the last row hands focus to the panel (the list is hidden at zero rows), which drew only the browser's default ring, outside its edge; it now draws the rows' ring, inset so a sidebar does not clip it.
- **`<ag-ui-threads>` and `<ag-ui-inbox>` follow an element that replaces the one they were bound to.** When the chat named by `for`, or the provider named by `agents`, left the page and another took its id, they stayed on the one that left; they now bind the new one when it reports in.

## [0.12.0] — 2026-11-24

### Added

- **`<ag-ui-agents>` answers `getCapabilities()` from the mounted entry.** django-ag-ui 0.88.1
  lists each directory entry with `capabilities`, AG-UI's `AgentCapabilities` in its camelCase
  keys (`humanInTheLoop`, `multimodal`, `reasoning`, `execution.maxExecutionTime`, ...). The
  provider's `getCapabilities()` resolves the entry the chat is on, or `undefined` before a
  listing and for an entry from an older server. An undeclared key is absent, never `false`, so
  a host hides a control only on a declaration it can read (no `humanInTheLoop`, or
  `reasoning.supported === false`), and keeps every control for an entry that declares nothing.
  Declarations are informative: the chat still draws every event the stream sends. Opt-in: a
  host that does not call `getCapabilities()` sees no change. The provider also forwards an
  entry's `routines_url` to its chat as `data-routines-url`, removed where the entry has `null`
  or no key; no opt-in.
- **An agents home recipe: the README's "An agents home" section and `demo/agents/`.** The
  inbox list, `<ag-ui-threads>` and `<ag-ui-chat placement="page">` under one `<ag-ui-agents>`,
  each piece also imported alone (`/agents/alone.html?piece=inbox|threads|chat`) in the demo.
  No new element or API. No opt-in: nothing in the package changed.
- **Routines: a caller's scheduled prompts, from django-ag-ui's routines editor. Opt-in: a
  standalone host sets `data-routines-url`; under `<ag-ui-agents>`, a mount whose entry serves
  routines gets it with no host change, since the provider passes the entry's `routines_url` on.** A
  Routines button in the header opens them in the full-panel view: each row says its schedule in
  words, its next run and its last result, with Pause or Resume and Run now. A routine is created
  and edited in a form whose pre-approved tools come from the server's `grantable` list; a
  destructive one is marked and granting it asks first. Make this a routine (`makeRoutine()`)
  starts one from the conversation's prompts, and a thread a routine started is badged with its
  name in the thread list (`ThreadMeta.routine`, read off the threads index). The form's
  weekdays are toggle pills, filled in the accent when chosen, each a checkbox for the keyboard
  and screen readers; a host restyles them through `::part(routine-day)`.

### Fixed

- **`<ag-ui-inbox>` answers a row in place on a page served over plain HTTP.** Approve and
  Deny minted the resume's run id with `crypto.randomUUID`, which a browser offers only in a
  secure context, so on a LAN address or any non-HTTPS origin other than localhost the click
  threw and nothing was sent. The id is now built on `crypto.getRandomValues`, as the A2UI
  actions' run ids already were, which keeps the protocol packages out of the inbox bundle.
  No opt-in: a host that already answers in place gets the fix.
- **`<ag-ui-inbox>`'s badge names its popup, the popover is a labelled dialog, and focus
  leaving it closes it.** The badge carries `aria-haspopup="dialog"`, and the popover panel is
  `role="dialog"` named by its heading (as a list, a `role="group"` with the same name). Tab
  past the last row, or Shift+Tab past the badge, used to leave the popover open behind the
  focus. It now closes, and focus stays where the key sent it. Escape still closes and hands
  focus back to the badge, and a press outside still closes it. No opt-in.
- **`<ag-ui-inbox variant="list">` keeps keyboard focus in the list when the focused row
  leaves.** A row answered in place, answered elsewhere, or no longer waiting on the next
  refresh used to drop focus to the page. Focus now moves to the row that took its place,
  else the previous row, else the list itself (its panel, focusable by script only and named
  like the list). The badge variant is unchanged: focus goes back to the badge. No opt-in.
- **The header's More menu shows its rows' names whole.** A name such as "Toggle theme" was
  clipped at the baseline, since the row kept the header button's line height of one font
  size under the clip that ellipsises a long name. The name now has a line height of its own.
  No opt-in.

## [0.11.0] — 2026-11-23

### Added

- **`<ag-ui-inbox>`, what waits on the user across agents, in a new `./inbox` entry (and
  `./inbox/bundle`). Opt-in: a host imports it and calls `defineInbox()`.** It reads the inbox
  of an `<ag-ui-agents>` provider, which keeps it fresh by ETag polling or SSE as
  `data-inbox-transport` says, and lists each conversation whose run is `waiting` on an
  interrupt: its title, its agent, and what it waits on (an approval, marked destructive unless
  the server says otherwise, a question, or any other parked call). `variant="badge"` (the
  default) is a navbar button counting those conversations that opens the list in a popover
  (Escape and a press outside close it, the arrow keys move between rows); `variant="list"` is
  the list alone, for a home page's "needs you" section. Bound by `agents="<provider id>"`, so a
  badge outside the provider reads it, else to the nearest provider, or by the `provider`
  property. Picking a row fires the cancelable `ag-ui-inbox-select` (`INBOX_SELECT_EVENT`,
  `InboxSelectDetail`, `{ agentId, threadId }`), then calls the provider's
  `openThread(agentId, threadId)`. A row whose every interrupt is a non-destructive approval
  is answered in place with Approve or Deny, which POST the agent's `resume/<run_id>/` as a
  detached run and fire `ag-ui-inbox-answer` (`INBOX_ANSWER_EVENT`, `InboxAnswerDetail`); this
  needs django-ag-ui 0.88.0, whose waiting rows name the parked run (`run_id`, on a mount with
  a `step_store`), and only for an agent the provider's directory lists. On an older server every
  row only opens its conversation. The badge's popover opens over a floating `<ag-ui-chat>` (one
  above `--ag-ui-z-index`), keeps keyboard focus through a redraw, and closes on Escape from the
  badge too. Themed by the
  shared `--ag-ui-*` tokens; parts `badge`, `icon`, `count`, `panel`, `heading`, `list`, `row`,
  `row-button`, `mark`, `agent`, `summary`, `destructive`, `actions`, `approve-button`,
  `deny-button`, `answer-error`, `empty`; strings `InboxStrings`.
- **`InboxRow.runId`** on `<ag-ui-agents>`' inbox: a waiting row's parked run, when the server
  names it (`run_id`, django-ag-ui 0.88.0).

### Changed

- **The header fits any number of controls: the optional ones move into a More menu. No opt-in.**
  While the row fits, every control stays in it. When it does not, or when it would hold more
  than five, the theme toggle, Skills, checkpoints and History move into a More menu (the
  three dots), in that order, until at most four remain beside More. New chat, Maximize and
  Collapse never move. A control in the menu is the same `<button>`, with the same class, `part`
  and `icon-*` slot, so `::part(history-button)` and a host's
  `.header-btn--history` `.click()` keep working; it gains `role="menuitem"` there and shows its
  name beside its glyph, in the panel's ink rather than the header's. New parts `more-button` and
  `header-menu`, new string `moreControls`. The menu takes Enter, Space and the arrows on More,
  the arrows, Home and End inside it, and Escape back to More. A header with the theme toggle and
  `data-runs-url` on (six controls) now shows the theme toggle and checkpoints in the menu even
  on a wide panel; a host's own row of four or five is unchanged.

## [0.10.0] — 2026-11-23

### Added

- **Child sessions: the card that started one links to the child's thread, and still does after a
  reload. No opt-in.** A `start_session` call's result (django-spec-agents 0.25.0's
  `ChildSessionReceipt`, `{ agent_id, thread_id, run_id, note }`) is read on the live result and
  on a restore alike, so the link is drawn from what persists rather than from `SUBAGENT_*`
  events, which a child session never sends. A refusal draws no link. When the thread list the
  chat holds shows the child `waiting`, the link reads "needs you" (`childSessionNeedsYou`) and
  still only opens the child: the parent never draws the child's approval. With
  `data-threads-url` on django-ag-ui 0.86.0+, `ThreadMeta` gains `parent` (`ThreadParent`,
  `{ threadId, scope }`); the chat shows a breadcrumb back to the parent (`parentThread`, or
  `parentThreadUnlisted` when the list does not hold it) while a child is on screen, and the
  history drawer nests each child under its parent's row (parts `drawer-row-child`,
  `drawer-children`) in the parent's date group, an orphan or a child a filter matched alone at
  the top level. A link or the breadcrumb dispatches the new cancelable `ag-ui-open-thread`
  (`OPEN_THREAD_EVENT`, detail `OpenThreadDetail`, `{ agentId, threadId }`) and then opens the
  thread in place unless a listener calls `preventDefault()`: a host whose child agent lives on
  another mount takes the event and opens it there. New parts `child-session-link`,
  `parent-breadcrumb`, `parent-breadcrumb-link`; new strings `childSessionOpen`,
  `childSessionNeedsYou`, `parentThread`, `parentThreadUnlisted`. Without a list held (a reload
  straight onto a child under a remote store), the breadcrumb and the needs-you wording wait for
  the first drawer open, switch or `data-thread-status` tick. Deleting the parent hides the
  breadcrumb at once, and it stays hidden over the lists that follow. The link is underlined at
  rest, in the accent (the danger colour when the child needs you), since the default accent is
  close to the body colour. A child opened before its first answer, which the held list shows
  `running` or `waiting`, draws no "the previous response didn't finish" notice.

- **`<ag-ui-agents>`, a headless provider for several agents; a host opts in by wrapping its
  elements in one, and a lone `<ag-ui-chat>` is unchanged.** It reads django-ag-ui 0.87.0's
  agents directory (`data-agents-url`, with the ETag; `agents`, `refresh()`,
  `ag-ui-agents-change`) and watches its inbox of every agent's threads (`data-inbox-url`, by
  ETag polling or, with `data-inbox-transport="stream"`, SSE; `inbox`, `ag-ui-inbox-change`, rows
  carrying `agentId`). It mounts its chat (the `<ag-ui-chat>` inside it, or `chat`) on the entry
  `agent` names, the first by default: the chat is taken out, given the entry's URLs, and put
  back, so its connect-time attributes stay connect-time and no warning is raised; a run in flight
  is cancelled as by any remount. Each agent's conversation is stored under the entry id, so
  switching back restores its thread; a host's own store, a `RemoteConversationStore` it made
  included, is left alone, and a second chat on the same entry gets a throwaway namespace and a
  warning, as a second chat on one namespace does. `RemoteConversationStore` gains a read-only
  `local`, the store it keeps the thread pointer in. `ag-ui-agent-change`
  fires on each switch, and `openThread(agentId, threadId)` opens an inbox row. Exported from the
  root entry with `defineAgents`, `AgUiAgents`, the `AGENTS_TAG`, `AGENTS_CHANGE_EVENT`,
  `INBOX_CHANGE_EVENT` and `AGENT_CHANGE_EVENT` constants, and the `AgentEntry`, `InboxRow`,
  `InboxServerRow`, `InboxTransport`, `AgentsChat` and detail types.
- **`<ag-ui-agents>` takes a child session on another agent. No opt-in beyond the provider.** It
  listens to its chat's cancelable `ag-ui-open-thread`: when `detail.agentId` names a listed
  entry other than the one mounted, it calls `preventDefault()` and `openThread(agentId,
  threadId)`, so a child-session link or the parent breadcrumb switches agent and shows the
  thread. The same agent, an unlisted one and a `null` `agentId` leave the chat to open in place,
  as does a request a listener on the chat prevented first. A host that already handles
  `ag-ui-open-thread` for the same job can drop its listener.
- **`<ag-ui-threads>` binds through a provider.** Without `for` or `chat`, it binds to the chat of
  the `<ag-ui-agents>` named by its new `agents="<id>"` attribute, else the nearest one around it,
  and lists again when the provider switches agents. `for` keeps working and wins when both are
  present. Nothing changes for a list with `for`.

- **Open threads (tabs) on `<ag-ui-chat>`, a model with no rendering, behind a host opt-in: the
  first `openTab` call starts tracking; until then nothing is kept, written or announced, so a
  host that never calls it sees no change.** `tabs` is the open threads in order, each
  `{ threadId, title }` (`ThreadTab`); `openTab(threadId, title?)` opens one without showing it
  (the first also opens the thread on screen), and `closeTab(threadId)` closes one while the thread
  stays in history, unlike `deleteThread`, which closes the tab too. Once tracking, showing a thread
  (`switchThread`, `newChat`, the drawer, a child-session link, the parent breadcrumb) opens it, and closing the thread on screen shows its
  neighbour, else a new chat. The set persists per browser tab in `sessionStorage` under the
  conversation's namespace, so it survives a reload, and a `user-key` handover drops it. Every
  change fires `ag-ui-tabs` (`TABS_EVENT`, `TabsDetail { tabs, reason }`).

### Fixed

- **A chat put back on another namespace no longer writes the run it left there. No opt-in.**
  An `<ag-ui-agents>` switch, or an `id` or `endpoint` changed while the chat was out of the
  document, cancels the run in flight on the way out, and that run's last save arrived after the
  chat was back: read against the new store, it wrote the thread it left, title and messages,
  into the next agent's history (a thread parked on an approval did this on every switch). A
  client built before such a remount now writes nothing, as one built before a `user-key`
  handover already did; what it had saved before the switch stays where it was.

## [0.9.0] — 2026-11-21

### Added

- **Thread status and unread from the server, behind a host opt-in for live updates:
  `data-thread-status="poll"` or `"stream"`.** Without the attribute nothing is watched, and a
  server without a run store changes nothing. With `data-threads-url` on a django-ag-ui 0.84.0+
  mount that has a run store, every listing now reads each row's `status` (`idle`, `running`,
  `waiting` or `failed`), the failure `reason` and the `interrupts` a waiting run parked onto
  `ThreadMeta` (`status`, `reason`, `interrupts`), and derives `unread` from `last_read_at`: a
  thread is unread when it changed after it was last read and is not running, and a thread never
  read is not. Reading a thread posts `<threads-url><id>/read/`, only to a server whose listing
  carried `status`. Listings send `If-None-Match` and reuse the rows a `304` confirms. With the
  attribute, the chat watches the list while connected: `poll` asks again every five seconds,
  `stream` follows the server's event stream through `fetch` (the live headers and credentials),
  reconnects naming the last frame, and polls from then on if the server answers with JSON (a WSGI
  deployment). Each list is handed on in the new `ag-ui-threads-change` event (detail
  `ThreadsChangeDetail`, `{ threads }`) and counted into `unread`. `ClientConversationStore` gains
  the optional `watchThreads(listener, transport)`. `<ag-ui-threads>` marks each row the store
  marks, waiting before failed before running before unread, as `data-status` on the row and a
  `mark` part (`mark-running`, `mark-waiting`, `mark-failed`, `mark-unread`) named by the new
  `ThreadsStrings` `running`, `waiting`, `failed` and `unread`, and draws each
  `ag-ui-threads-change` list without listing again. The history drawer draws no marks yet.

- **A thread restored while its run waits on an approval offers the approval.** With
  `data-threads-url` on a django-ag-ui 0.84.0+ mount with a run store, restoring a thread the list
  names as waiting on approvals (`metadata.kind == "approval"`) leaves the parked call open,
  shows the approval card on it as a live run does, and resumes the run with the person's
  answer, where the call used to be closed as not finished. No opt-in: a server without a run
  store lists no interrupts. A `question` or `external` interrupt is not offered. Stop, or leaving
  the thread, while the person decides keeps the run parked. `ClientConversationStore` gains the
  optional `waitingInterrupts(threadId)`, and `AgUiClient` gains `answerParked(interrupts)`.

- **A detached start on a queued mount is followed.** A django-ag-ui 0.82.0+ mount with a
  `firing_queue=` answers a start that asks to detach with `200 {"thread_id", "run_id"}` and runs
  it on a worker; the element's agent now exchanges that answer for the thread's run log
  (`events/?after=0`) and streams the run as it would have streamed the start, where it used to
  read the JSON as an empty stream and show "Connection lost". The replay's opening
  `MESSAGES_SNAPSHOT` (the stored conversation, without the turn just sent) is not applied, so
  the turn stays in the history and in the next request. Under the existing opt-in
  (`data-detach-runs` with `data-threads-url`); nothing new to opt into. `createHttpAgent` takes
  `getEventsUrl`, a live source of `eventsUrl` read per replay, which wins over `eventsUrl`; the
  element now passes both. **A host factory that overrides `eventsUrl`** (as
  `createHttpAgent({ ...options, eventsUrl })`) has that override ignored: override
  `getEventsUrl` instead, or drop it from the options. A factory that passes the options on
  unchanged needs nothing.

### Fixed

- **A turn parked behind a joined run no longer fails on the server's release lag.** django-ag-ui
  logs a run's `RUN_FINISHED` before it lets go of the thread, so the parked turn sent the moment
  the joined replay ended could meet a second `409` naming that same run and be shown as an
  error. It is now asked once more after a quarter second; a second refusal is still the error.
  No opt-in.
- **`data-threads-url` set after the element connected now reaches the run routes.** The agent
  took its run log's URL when it was built, so the next reattach went to the old URL, or nowhere
  when the attribute had been missing. A replay now reads the attribute when it is made, as a
  cancel already did. The thread list and its store still read it only while connecting, and
  the late-change warning now says which half moved. No opt-in.
- **An answer read as it lands is now recorded when its run settles.** `markRead` was called at the
  answer's end, which a django-ag-ui server reaches before it saves the conversation, so the read
  could land first and the thread list as unread on the next listing. It is now called once the
  run has settled, still once per answer, and for an answer seen landing even if the panel closed
  before the run ended. A store of your own sees the same single call, a little later. No opt-in.

## [0.8.0] — 2026-11-21

### Added

- **A run can outlive its connection, behind a host opt-in: `data-detach-runs` (property
  `detachRuns`).** It needs `data-threads-url` and a django-ag-ui 0.82.0+ mount with a run store
  and `RUN_TIMEOUT_SECONDS`, served over ASGI to an authenticated user; without
  `data-threads-url` it does nothing, and without the opt-in nothing changes. With it, every
  request's `forwardedProps` carries `detach: true` (every round of a turn, frontend-tool rounds
  included), so a thread switch, New chat, `reload()`, a `user-key` change or the element leaving
  the page only aborts the request and the run finishes on the server with no cancel recorded.
  Restoring a thread (a pick, the first load, re-insertion) asks the server once whether its run is
  still going, with a JSON `GET <threads-url><id>/events/?after=0&limit=1`, and on `"running"`
  joins it by replaying `events/?after=0` through the element's own agent, which is now a
  `DetachedHttpAgent` (an `HttpAgent` overriding `connect`, through the same fetch wrapper,
  headers and credentials). The replay's opening `MESSAGES_SNAPSHOT` redraws the transcript, and
  `running` / `data-running` stay set until the joined run ends; a host's `sendMessage()` made
  while that restore was in flight waits for the joined run, then goes out ahead of any turn the
  composer parked. **Stop changes under the opt-in:** Stop, Escape and deleting the thread on
  screen first post `<threads-url><id>/cancel/` (a `404` is quiet), then abort as before. A send
  the server refuses with `409` because another run holds the thread joins that run and queues the
  turn, attachments included, sent once that run ends. `HttpAgentOptions` gains `eventsUrl`;
  `AgUiClientConfig` gains `detach`; `AgUiClient` gains `reattach()` and `canReattach`;
  `AgUiClientHandlers.onMessagesSnapshot` takes a second argument, `authoritative`, and the
  optional `onTurnRefused(content, attachments)`. A factory agent that does not override
  `connect` is restored from the store alone. Not covered yet: a `firing_queue=` mount's JSON
  answer to a detached start.

### Changed

- **A live MCP Apps view no longer sends a message or calls a tool unseen.** Each `ui/message`
  and `tools/call` from a live view now waits for the user in a confirmation card under the
  view's frame (pinned under it while fullscreen): the card names the tool and shows its
  arguments, or shows the exact text the message would send. Confirm runs it as before; Cancel
  answers the view with a JSON-RPC error, `-32000` "Message sending denied" or "Tool call
  denied". A view that called a tool on load now shows a card first, and its result waits for
  the answer. Requests are asked one card at a time, in order; a card still waiting when the
  view asks to be torn down, leaves or reloads in a new window (a host moving the element does
  it) is declined without answering the new window, and one allowed after the view went stored
  is refused. The card reuses the inline confirmation card's styles and its `confirm` part
  (plus a new `mcp-app-consent` part), so a host's `::part(confirm)` rules now style it too; it
  takes no focus. Two new strings keys word it, `mcpAppConfirmTool` ("This app wants to run
  “{tool}”") and `mcpAppConfirmMessage` ("This app wants to send this message for you:"). `ui/open-link` is unchanged. **No opt-in, and no
  opt-out:** a host that calls `registerMcpApps` gets the card on upgrade, and a view that
  called tools without the user now needs a click per call. A `tools/call` whose `arguments`
  is not an object is sent with `{}`.

## [0.7.0] — 2026-11-20

### Added

- **A tool call card marks a call that a reviewer model or a routine approved.** No interrupt is
  raised for such a call, so the mark goes on the card itself. It is read from
  `metadata.answered_by` on a live `TOOL_CALL_RESULT` and on a stored tool message, so it returns
  after a reload. A `reviewer:<model>` value sets `data-answered-by="reviewer"` and a
  `routine:<id>` value sets `data-answered-by="routine"`. Each also adds a note in the card's head
  with the new part `tool-card-answered-by`, worded by the new strings keys `answeredByReviewer`
  ("Approved by a reviewer model") and `answeredByRoutine` ("Approved by a routine"). Any other
  prefix, and a result without the key, render exactly as before. The mark is display only. No
  opt-in: the mark appears wherever django-ag-ui 0.81.0 or later stamps `answered_by`.
  `AgUiClientHandlers.onToolResult` takes the raw value as a fourth argument, `answeredBy`.
- **`./mcp-apps` shows a live view fullscreen when it asks.** `ui/request-display-mode` with
  `fullscreen` fixes the view's box over the page without moving its frame, so the view keeps its
  state rather than reloading; Escape, an "Exit full screen" control (focused on entry, string
  `mcpAppExitFullscreen`) or a request for `inline` returns it to the transcript at the height it
  had. Each switch, by the view or the user, sends `ui/notifications/host-context-changed` with
  `displayMode` and `containerDimensions` (`width` and `height` while fullscreen). **The host
  context's `availableDisplayModes` now includes `fullscreen`** for a live view (a stored or
  torn-down view still gets `["inline"]` and its requests are answered `inline`), and `pip` is
  answered with the current mode, as the MCP Apps result allows. One view per registration is
  fullscreen at a time. The overlay is a manual popover in the top layer, so it covers the viewport
  above the host page's layers whatever `--ag-ui-z-index` is, in every placement; a browser without
  popover (Firefox before 125) gets a fixed box inside the host's stacking context. No opt-in: a host
  already calling `registerMcpApps` gets it, and a host that re-vendors this release advertises
  the new mode to its views.
- **A skill editor for a caller's own stored skills.** Opt in with `data-skill-editor-url`, set to
  django-ag-ui's `SkillEditorView` mount (0.83.0 or later); without it nothing changes. Under
  `data-slash-commands` the `/` palette gains a Manage skills row at its foot (alone under a bare
  `/` when no skill matches; unmatched text closes the palette, so Enter still sends it), and
  `data-skill-editor-button` puts a Skills button in the header (off by default, since with every
  header control on the row then needs about 262px). Without either, `openSkillEditor()` is the
  entry point. The editor opens as a full-panel view in place of the transcript and composer, with a
  back arrow, a list, an empty state, and a form whose two switches read "In the / menu" and "Agent
  may load it on its own"; History, Checkpoints and New chat close it first. "Draft one with the
  agent" sends `/create-skill`. A refused save shows the server's message above the form:
  django-ag-ui 0.83.0 names no field, and a refusal that does name one shows under that field.
  Writes go through `chat.request`, so each carries the live `headers` and `getHeaders`: a host on
  django-ag-ui 0.83.0, which checks CSRF by default, must return its CSRF header from `getHeaders`.
  The palette's catalog refetches after an editor write, on a user-key change, and on the
  `ag_ui.skills_changed` CUSTOM event, which is still dispatched as `ag-ui-custom`. New: the methods
  `openSkillEditor()` and `closeSkillEditor()`, the types `EditorSkill` and `EditorSkillDraft`, the
  parts `skills-button`, `skill-manage`, `panel-view`, `panel-view-bar`, `panel-view-title`,
  `panel-view-body`, `panel-view-footer`, `back-button`, `skill-rows`, `skill-row`, `skill-empty`,
  `skill-form` and `new-skill-button`, and the strings `skills`, `manageSkills`,
  `backToConversation`, `newSkill`, `newSkillTitle`, `editSkillTitle`, `noSkills`, `noSkillsBody`,
  `draftSkill`, `writeSkill`, `skillName`, `skillNameHint`, `skillDescription`,
  `skillDescriptionHint`, `skillBody`, `skillBodyHint`, `skillReach`, `skillInMenu`,
  `skillInMenuHint`, `skillAgentMayLoad`, `skillAgentMayLoadHint`, `skillUnreachable`, `skillOff`,
  `turnOn`, `turnOff`, `create`, `save`, `skillSaved`, `skillTurnedOn`, `skillTurnedOff`,
  `skillsUnavailable` and `skillSaveFailed`.

### Fixed

- **A coded non-2xx answer from the mcp-apps route now reaches the view with its code and message.**
  django-ag-ui answers an unauthenticated call 401 and a refused one 403 (and a throttled one 429)
  with `{"error": {"code", "message"}}`; the element threw a bare status error for them, which the
  bridge sent on as a generic -32000. It now reads the body of a non-2xx reply and rejects with the
  route's code and message (-32001, -32006, -32005). A body that is not that envelope keeps the
  status error and -32000.
- **A checkpoint row keeps Resume and Fork on one line.** In a narrow row Fork dropped onto its own
  line under Resume, because each button was its own wrapping item. The pair now sits in one
  `part="checkpoint-actions"` wrapper that wraps as a unit and rides the trailing edge. No host
  opt-in; a host that styled `::part(checkpoint-row)` as a flat flex row sees the pair as one child.
- **A view that navigates its frame inside the sandbox proxy is torn down, as a `srcdoc` view
  already was.** With `sandboxProxyUrl` set the view's frame lives inside the proxy page, whose own
  frame does not reload, so the navigation went unseen and the view stayed mounted. The shipped
  proxy page now removes its inner frame on the view's second load and tells the host with
  `ui/notifications/sandbox-view-navigated` (host-private: ext-apps 2.1.0 has no message for it);
  the host closes the view to the notice and warns, as for `srcdoc`. Nothing to opt in to, but a
  host serving its own copy of `sandbox-proxy.html` re-copies it from this release; a third-party
  proxy that never sends the notification keeps the old behaviour.

## [0.6.0] — 2026-11-18

### Added

- **The package ships an MCP Apps sandbox proxy page, `./mcp-apps/sandbox-proxy.html`
  (`dist/sandbox-proxy.html`).** One static file with its script inline, for a host to serve on a
  second origin and name as `sandboxProxyUrl`. It answers the frame's
  `ui/notifications/sandbox-proxy-ready` and `sandbox-resource-ready`, puts the view in an inner
  `sandbox="allow-scripts"` frame (whatever `sandbox` the message asks) with the view's CSP as the
  first `<meta>` of its head, takes only the first resource and only from its parent, and relays
  messages both ways. Opt-in: a host that wants a proxy serves this file, with no CSP header of its
  own, and sets `sandboxProxyUrl`; a host without one is unchanged.
- **A new `./threads` entry: `<ag-ui-threads>`, the conversation list for a host's own bar or
  rail.** `defineThreads()` registers it; `for="<chat id>"` (looked up in the list's own root) or
  the `chat` property, which wins over `for`, binds it to an `<ag-ui-chat>`. `variant="list"` (the
  default) draws rows, `variant="pills"` a strip that scrolls sideways; both delete a conversation
  behind an inline confirm. A row picked fires a cancelable `ag-ui-threads-select` (`{threadId}`)
  and then calls `switchThread`, which cancels a run in flight as the built-in list does. It draws
  no run marks (running, waiting, failed, unread) yet: those wait for a store that reports run
  status. Parts `list`, `row`, `row-active`, `row-button`, `delete`, `confirm`, `empty`; the chat's
  tokens apply, in the light or dark half the page's own `color-scheme` picks. `refresh()` re-lists;
  `strings` translates. `./threads/bundle` is the same entry as a fourth vendored file, inlining
  none of the element; the main entries and bundle are unchanged. A host opts in by importing
  `./threads` and placing the element.
- **`./mcp-apps` draws a view's sandboxed frame instead of the notice.** Once the view first scrolls
  into sight it reads its HTML through `resources/read` on `url` (once per server and URI for the
  page; a failed read draws the notice, warns, and is read again next time) and frames it. The
  route is read as django-ag-ui 0.80.0's answers: `200` with `{"result": ...}`, the MCP result,
  or `{"error": {"code", "message"}}` for a call it cannot relay. **A host serving its own route
  wraps its answer in `result`**; a bare result object now fails the read. Without
  `sandboxProxyUrl` the frame is `srcdoc` with `sandbox="allow-scripts"` and the view's CSP as the
  first `<meta>` of its `<head>`: `_meta.ui.csp`'s domains, or the MCP Apps restrictive default,
  plus `font-src 'self' data:`, `object-src 'none'`, `frame-src` and `base-uri`, with any declared
  domain holding whitespace, `;`, a quote or a comma dropped. With it, the frame is the proxy on its
  own origin (`allow-scripts allow-same-origin`, the cleaned CSP also on the URL as `?csp=`), sent
  the view in `ui/notifications/sandbox-resource-ready` once it says
  `ui/notifications/sandbox-proxy-ready`. A view that navigates its frame is torn down to the
  notice; one the page moves reloads and boots again, and one that leaves the document, in sight or
  not (scrolled away, under `display: none`, or with the chat it is in), has its bridge stopped and
  is framed again from the cache if it returns. A view closed to the notice is not framed again. No `allow` permissions are granted.
  **A host that called `registerMcpApps` on 0.5.0 now shows live frames with nothing to opt into,
  but a `srcdoc` frame inherits the host page's CSP:** under a strict `script-src` the view stays
  blank, so such a host sets `sandboxProxyUrl` and lets its own `frame-src` reach the proxy's
  origin. `registerMcpApps` now throws for a `sandboxProxyUrl` on the page's own origin, where
  `allow-same-origin` would leave the view unsandboxed.
- **`./mcp-apps` speaks the host's end of the MCP Apps bridge**, so a view initialises, shows its
  tool's input and result, and acts. JSON-RPC over `postMessage` (2026-01-26), read only from the
  view's own frame. `ui/initialize` is answered with `hostContext`: the chat's scheme as `theme`,
  its tokens resolved in that scheme as `styles.variables` under the MCP Apps names, `locale`,
  `displayMode: "inline"`, `availableDisplayModes: ["inline"]`, the frame's width with a
  `maxHeight` of 640 as `containerDimensions`, and `platform: "web"`. Only after
  `ui/notifications/initialized` does the view get `tool-input` then `tool-result`, and from then
  `host-context-changed` when the `theme` attribute, the system scheme or the frame's width changes.
  `size-changed` sets the frame's height, at most 640px. `tools/call` goes to the route with the
  view's `serverId`, and a route's coded `error` reaches the view with its own code (`-32000` for
  any other failure); `ui/message` (an array of content blocks or one block) is sent as the user's
  next message; `ui/open-link` opens an `http(s)` URL in a `noopener` tab; all three are refused
  while the view is drawn from a stored conversation, and once it has asked to be torn down. `ui/request-display-mode` is answered
  `inline`; a view that sends `ui/notifications/request-teardown` is sent `ui/resource-teardown`
  and closed to the notice; any other request is answered `-32601`. Tested against
  django-spec-mcp's own view bridge. **A host that called `registerMcpApps` gets this with nothing
  to opt into.**
- **`<ag-ui-chat>` reports its theme to a separate entry**: the read-only `colorScheme` (`"light"`
  or `"dark"`, the scheme drawn now) and `locale` (the nearest `lang`, looked for past any shadow
  root the element is in, else the browser's), a `tokenValues(names)` method resolving custom
  properties as the panel computes them, and an `ag-ui-theme` event (`THEME_EVENT`, `{ scheme }`)
  when the `theme` attribute changes.

### Fixed

- **The checkpoint panel ("Continue a run") is opaque.** It took its fill from the answer tint,
  which the default, soft and ledger themes leave transparent, so the transcript showed through the
  open panel and the "branched" badge drew no pill. It is now the chat's own colour with the
  theme's tint over it; classic and code look as before. Its rows are also 4px apart now: they sat
  in a list the panel's gap did not reach, so each row's surface ran into the next. A host opts in to
  nothing.

- **Starter prompts sit against the composer without a greeting.** With `data-greeting="off"` on a
  page, or in any panel placement, the empty region (the starter chips and any host `slot="empty"`
  content) was centred in the transcript, a screen-height from the field it starts. It now rests at
  the foot, directly over the composer, so slotted empty content moves down with it. The greeting
  layout and the phone breakpoint are unchanged.
- **A redraw of an `mcp-apps` activity reuses only a view node `./mcp-apps` drew**, passing the
  redraw's `live` to it; any other previous node, such as the built-in notice, is replaced.

## [0.5.0] — 2026-11-17

### Added

- **`chat.request(url, init?)`, `fetch` as the element authenticates.** It sends `headers` and
  `getHeaders()` under `init.headers` (which win per key) and `credentials` unless `init` names its
  own, and reports a destination outside `trustedOrigins` as the element's own requests do. Nothing
  changes for a host that does not call it.
- **`chat.uiStrings`, the string table the element draws with**, read-only: the English defaults,
  then `data-strings`, then `strings`, resolved on connect. A separate entry draws its text from
  it, so a host localised through `data-strings` keeps its words. Nothing to opt into.
- **A new `./mcp-apps` entry, `registerMcpApps(chat, {url, sandboxProxyUrl?})`.** It registers the
  `mcp-apps` activity renderer over the element's built-in notice. Activity content is pydantic-ai's
  `{resourceUri, toolInput, result, serverId?, serverHash?}`; `url` is the host's `mcp-apps/` route,
  reached through `chat.request`, so a view's requests carry the element's headers and cookie
  policy. An activity naming no server still draws the notice: give the pydantic-ai `MCPToolset` an
  `id`. `./mcp-apps/bundle` is the same entry as a third vendored file, which inlines none of the
  element. A host opts in by importing `./mcp-apps`; the main entries and bundle are unchanged.
  **In this release every view still draws the notice:** the sandboxed frame and the view's bridge
  are not in it, so registering the entry changes nothing a user sees yet. It fixes the seam the
  frame and the bridge build on.

## [0.4.0] — 2026-11-16

### Added

- **A2UI 1.0 surfaces, drawn from data, in a new `./a2ui` entry.** `registerA2ui(chat, {onError?})`
  registers the `a2ui-surface` activity renderer that `@ag-ui/a2ui-middleware` 0.0.16 and
  django-ag-ui 0.78.0's `render_a2ui` send, posts this renderer's catalog (the basic catalog's
  twelve components and fourteen functions, `a2ui/v1/catalog.json`, about 12,000 characters) as the
  context entry the server builds its `render_a2ui` tool from, and starts a run with
  `forwardedProps.a2uiAction` for each action, under the user turn id and text django-ag-ui stores
  for it, numbers spelled as Python's `json.dumps` spells them. Bindings, templates, `@checks` and
  `@accessibility` follow the spec; a surface replayed from a stored conversation is drawn inert. A
  component or a catalog it does not hold is drawn as a notice (part `a2ui-notice`); surfaces carry
  parts `a2ui-surface` and `a2ui-<kebab-case type>`.
  `./a2ui/bundle` is the same entry as a second vendored file (about 146 KB, with its own `marked`
  and DOMPurify for Text), which inlines none of the element. The main entries and the main bundle
  carry no A2UI code, so a host opts in by importing `./a2ui`.
- **A2UI errors go to the host, not the agent.** Neither the middleware nor django-ag-ui carries
  A2UI's `error` message back yet, so a live surface hands each one, in the spec's
  `{version: "1.0", error: {code, surfaceId, message, path?}}` shape, to `onError` (default
  `console.warn`) once per draw of the surface (a redraw with new content reports again), draws a
  notice, and starts no run (owner ruling).
- **The A2UI renderer draws the basic catalog's display components**: Text, Image, Icon, Row,
  Column, List, Card and Divider, with the basic catalog v1's names and properties. Text is
  markdown through the transcript's sanitiser, so an agent's HTML, handlers, links to `javascript:`
  and images never reach the DOM. Image loads only `http:`, `https:` and `data:image/...` URLs, or
  a relative path on the page's own host, and is hidden with no source otherwise. Icon draws the
  catalog's 59 names as Material Symbols glyphs (Apache-2.0) and the `{svgPath}` form in a 24-unit
  box; an unknown name draws an empty glyph. List draws a template once per item of its array.
  Each component is styled through the theme's tokens and found by its part (`a2ui-text`,
  `a2ui-image`, `a2ui-icon`, `a2ui-row`, `a2ui-column`, `a2ui-list`, `a2ui-card`, `a2ui-divider`),
  with its variant on a `data-` attribute. A host opts in through the `./a2ui` entry.
- **The A2UI input components: `Button`, `TextField`, `CheckBox` and `ChoicePicker`, with the basic
  catalog's names and properties.** `Button` draws its child inside a native button, runs its
  `action` once per click, and is disabled while any `@checks` rule fails, with the rule's message
  shown under it; `variant` (`default`, `primary`, `borderless`) is stated on the root. An
  `@accessibility` label or description lands on the native button, input or checkbox, and on a
  `ChoicePicker`'s fieldset. The other three bind `value` both ways: a keystroke, toggle or choice
  writes the data model at once, creating the path, and a model change redraws the control without
  moving a user's caret or focus. `TextField` draws `shortText`, `longText` (a textarea), `number`
  (a text input with a decimal keyboard, since the value is a string) and `obscured`;
  `ChoicePicker` draws radios for `mutuallyExclusive` and checkboxes for `multipleSelection`, as a
  list or as `chips`, with a search box when `filterable`. A failing `@checks` rule shows its
  message under the control and marks it `aria-invalid` for an error, once the user has edited or
  left it, so an empty form opens quiet. On a surface that is not live every control is disabled,
  writes nothing and dispatches nothing. Parts: `a2ui-button-control`, `a2ui-button-message`,
  `a2ui-text-field-label`, `a2ui-text-field-input`, `a2ui-text-field-message`,
  `a2ui-check-box-label`, `a2ui-check-box-input`, `a2ui-check-box-text`, `a2ui-check-box-message`,
  `a2ui-choice-picker-label`, `a2ui-choice-picker-filter`, `a2ui-choice-picker-options`,
  `a2ui-choice-picker-option` (`data-selected` when chosen), `a2ui-choice-picker-input`,
  `a2ui-choice-picker-option-text`, `a2ui-choice-picker-message` (`data-severity`).
- **The A2UI basic catalog's 14 functions run.** `required`, `regex`, `length`, `numeric` and
  `email` return a `ValidationResult`; `formatString` interpolates `${path}` and `${fn(name:
  value)}` (with `\${` as a literal); `formatNumber`, `formatCurrency`, `formatDate` and
  `pluralize` go through `Intl` in the page's locale; `and`, `or` and `not` coerce by the spec's
  table. `regex` follows the A2UI dialect: a pattern it forbids (backreferences, lookbehind,
  nested or alternating unbounded repeats) or cannot compile is `valid: false`, never a throw.
  `openUrl` runs only from a user gesture and only for a URL the http(s) allowlist approves or a
  relative path on the page's own host, opened with `noopener,noreferrer`. `pluralize` picks `zero`
  for 0 when it is given.

## [0.3.0] — 2026-11-15

### Added

- **The activity types pydantic-ai's own AG-UI adapter sends are drawn, or deliberately not,
  out of the box.** `pydantic_ai_enqueued_messages` (messages a run took in through
  `RunContext.enqueue`) draws each user message's text as a user bubble, as text and never as
  HTML, captioned "Added during the run" (`enqueuedMessages`; parts `enqueued-messages`,
  `enqueued-messages-note`). `mcp-apps` draws a run notice naming the app view's `resourceUri`,
  which this element cannot show yet (`mcpAppUnsupported`, token `{uri}`; part
  `run-notice-mcp-app`). `pydantic_ai_compaction` and the three deltas
  (`pydantic_ai_tool_availability_delta`, `pydantic_ai_model_settings_delta`,
  `pydantic_ai_capability_load_delta`) draw nothing and log nothing. None of the six shows in
  `unhandledActivityTypes` any more, so that list keeps meaning "a name nobody here knows".
  django-ag-ui's own `compaction` notice is unchanged. A host that registered its own renderer
  for any of them keeps it, whether it registered before or after the element connected. No
  opt-in.
- **An activity renderer can say "nothing to draw, by design".** Returning an empty
  `DocumentFragment` draws nothing, logs nothing, keeps the type out of `unhandledActivityTypes`
  and takes away whatever that message id drew before. `null` still means the content could not
  be drawn, and still warns. A host opts in by returning one.
- **An activity renderer is told what it drew last, and whether the draw is live.** `render`
  takes a second argument, an `ActivityRenderContext` (`{ messageId, previous, live }`, exported
  from the package root). Returning `previous`, updated in place, keeps the node where it is
  across a redraw of the same message id, so a field the user is typing into keeps its value and
  its focus; returning a new node replaces it, and `null` removes it, as before. `live` is `true`
  for a draw from the run in flight and `false` for one replayed from a stored conversation, and a
  surface drawn with `live: false` must be inert, since acting on it would re-send a stale action
  on every thread load. One-argument renderers, the built-in chart among them, draw exactly as
  before. A host opts in by reading the second argument.
- **`chat.run({ forwardedProps, runId?, message? })` starts a run for an action.** The first
  request carries `forwardedProps` as `RunAgentInput.forwardedProps` and `runId`, when given,
  unchanged; the frontend-tool and approval rounds after it carry neither. `message`
  (`{ id, content }`) is the user turn the server builds from the props: it is drawn and announced
  by `ag-ui-submit`, is not in the first request's messages, and joins the conversation under its
  id when that request's `RUN_STARTED` arrives, after the posted history and before the reply, so
  later requests post it and the store saves it. It refuses, waits behind a restore and resolves
  as `sendMessage` does. Retry answers for the action: refused before `RUN_STARTED`, Retry and
  `retryLastTurn()` send the same request again, `forwardedProps` and `runId` included, with no
  second bubble; once `RUN_STARTED` arrives, or after a Stop, Retry is withdrawn and
  `retryLastTurn()` resolves `false` rather than truncating to the turn before, until the next send
  or continuation. `AgUiClient.run(request, onStarted?)`, whose callback hears the first round's
  `RUN_STARTED`, and the `AgUiRunRequest` type are the client half. A host opts in by calling it.
- **`chat.registerContext(provider)` adds entries to every run's context** after what
  `getContext` returns, in registration order, for the conversation's runs and checkpoint
  continuations alike; it returns the function that removes them. A host opts in by calling it;
  `getContext` is unchanged.

### Fixed

- **An activity renderer that returns a non-empty `DocumentFragment` can now be redrawn under
  the same message id.** The registry kept the fragment, which is empty once appended, so the
  next draw threw `previous.replaceWith is not a function`. It now keeps a wrapper element
  (`display: contents`, so layout is unchanged) holding the fragment's children, and that wrapper
  is `previous` on the next draw. A fragment draw leaves one extra element in the transcript. No
  opt-in.

## [0.2.1] — 2026-11-15

### Fixed

- **A run the server cancelled now ends as a stop, not a finish.** A `RUN_FINISHED` whose
  outcome is `cancelled` (pydantic-ai's AG-UI adapter, which django-ag-ui streams through, sends
  it when the agent cancels its own run or a run deadline passes) was read as a finished turn:
  it ran the tool calls it streamed, drew the `show-usage` line and announced an answer. It now
  takes the Stop path: the Stopped note, no usage line, its tool calls not run and settled as
  not finished, `onCancelled()` on `AgUiClientHandlers`, and `ag-ui-run-finished` reporting
  `outcome: "stopped"`. A host that counts completions from that event no longer counts these.
  A host opts in to nothing.
- **A run POST refused with a coded JSON body now shows the coded failure.** django-ag-ui
  refuses an over-long thread or run id before the stream opens, with a 400 whose body is
  `{"error": <message>, "code": "identifier_too_long"}`; the bubble showed `HTTP 400: <body>`
  and no new-conversation offer, so 0.2.0's offer reached only the in-stream `RUN_ERROR`. A
  non-2xx body that is JSON with a string `code` now takes the same path as a `RUN_ERROR` with
  that code: the code's string, or for `identifier_too_long` the server's `error` message and
  the offer, and `onError` receives the code in `RunErrorInfo`. A body with no `code`, or one
  not sent as `application/json`, keeps `HTTP <status>: <body>`. A host opts in to nothing.

## [0.2.0] — 2026-11-15

### Added

- **An opt-in token-usage line under a finished turn: `show-usage`.** With the attribute set and
  the server sending usage on `RUN_FINISHED` (django-ag-ui's `include_usage`), the turn ends with a
  muted line such as `1,234 in · 567 out tokens` (part `usage-line`), summing `inputTokens` and
  `outputTokens` over every usage entry of every round in the turn. A side no entry carried is
  left out; a turn with no usage, a failed one and one the user stops draw nothing, and the line is not
  stored, so a restored conversation has none. The templates are `usageBoth`, `usageInput` and
  `usageOutput`. A host opts in by setting `show-usage`. `AgUiClientHandlers` gains an optional
  `onUsage(usage)`.

### Changed

- **A failed run's bubble says what happened, by the `RUN_ERROR` event's `code`.** `timed_out`
  and `interrupted` each get their own sentence (`runErrorTimedOut`, `runErrorInterrupted` in the
  strings table); `error` and a code this release does not know show `runErrorFailed`; an event
  with no code (any other AG-UI server, or django-ag-ui before 0.76.0) keeps showing the server's
  message, as before. `identifier_too_long` shows the server's own message, which names the field
  and the limit, and an offer under the action row (`runErrorNewChat`, part `run-error-offer`)
  that starts a new conversation as New chat does, since a new conversation's fresh ids are what
  recover from it. A run POST answered with a non-2xx status still shows the client's own
  `HTTP <status>: <body>` text, now pinned by a test. Every host opts in to nothing; a host that
  showed the server's words on purpose (django-ag-ui's `tool_failure.include_detail`) now sees the
  strings for a coded failure instead.
  `AgUiClientHandlers.onError` gains an optional second argument, `RunErrorInfo`, present for a
  `RUN_ERROR` and carrying its code; a host table written for the one-argument form still fits.

## [0.1.2] — 2026-11-14

### Changed

- **A last pass of internal simplification: the toggle event goes through the element's one emit
  helper, the longest internal comment blocks in the panel placement are condensed, and two groups
  of tests are parametrised.** No behaviour changes. A host opts in to nothing.

### Fixed

- **The header theme toggle's glyph follows the system scheme under `theme="auto"`.** When the
  operating system switched between light and dark, the panel redrew but the toggle kept the old
  glyph until the next click; it now redraws as the `prefers-color-scheme` query changes, and stops
  listening when the element is removed. A host rule that changes the element's `color-scheme` at
  runtime is still not seen, and the README says so. A host opts in to nothing.

## [0.1.1] — 2026-11-14

### Changed

- **Releases are published from CI by npm trusted publishing, with provenance.** 0.1.0 was
  published from a workstation and carries none; this release has no code changes and exists to
  put a signed build on the registry. A host opts in to nothing.

## [0.1.0] — 2026-11-14

First release of `@artooi/agents-web-components`, the successor of `@artooi/ag-ui-web-component`.
The `ag-ui-` tags, events, parts, slots and `--ag-ui-*` properties keep their names; the README's
move page walks a host over. Each entry below says whether a host opts in.

### Changed

- **The package is `@artooi/agents-web-components`**, and the vendored bundle is
  `dist/agents-web-components.bundle.js`. Opt-in: install the new package, remove the old one, and
  never load both on a page.
- **The element moves to its own entry, `@artooi/agents-web-components/chat`**, which exports
  `AgUiChat` and `defineChat`; the package root keeps everything else, and the
  library build splits the modules the two share so a page holds one instance of each.
  `defineChat()` now throws, naming the tag, when another class already holds the `<ag-ui-chat>`
  tag. The package declares `sideEffects: false`, `./bundle` gains its `types`, and the vendored
  bundle still carries every export and defines nothing at import. Opt-in: a host imports
  `AgUiChat` and `defineChat` from `./chat`; bundle hosts rename the file and the call.
- **Storage keys start with `agents-web-components`** (was `ag-ui-chat`): collapsed state, theme,
  panel size, launcher and dock position, and the built-in conversation store all move to the new
  root. A host opts in to nothing; the first deploy forgets the open thread and the saved
  preferences once. A host that reads these keys itself must read the new root.
- **A refused `sessionStorage` write warns once per owner rather than once per page.** One element
  can now warn once for its conversation store, once for its preferences (layout, theme and the
  collapsed state), and once more after a `user-key` change rebuilds its store; each
  `SessionStorageStore.adopt` call warns at most once. Opt-in: none.
- **The markdown sanitiser is recorded as an immutable memo**, and the two copies of the
  quote-offer placement in the transcript are folded into one. No behaviour changes: sanitised
  output, attributes, parts and positions are as before.

### Removed

- **`defineAgUiChat`**, renamed `defineChat` and moved to `./chat`. Opt-in: a host renames the
  import and the call.
- **`AgUiClient.annotatedMessages`**: the getter returned `messages` itself. Opt-in: a host that
  read `annotatedMessages` reads `messages`.
- **`createStateHookTools` and `StateHook`**, the deprecated aliases of `createPageStateTools` and
  `PageState`. Opt-in: a host still importing either name switches to the new one; behaviour is
  identical.
- **`AgUiChat.registerStateHook`**, the deprecated alias of `registerPageState`, which takes the
  same binding and does the same thing. Opt-in: a host still calling it renames the call.
- **The `noResult` string** in `UiStrings`: nothing drew it since a call that never returned is
  answered with `callNotFinished`. A string table that sets it no longer type-checks; delete the
  entry.
- **The adoption of storage keys written without a namespace.** The conversation store moved
  them into its own namespace on construction, and the collapsed and theme preferences fell back
  to the global key on read. Under the new storage root there is nothing to move, and an element
  that gains an `id` or endpoint after it first wrote keys starts fresh. Opt-in: none, bar the
  one-time reset under Storage keys above.

### Fixed

- **The theme toggle's glyph follows a `theme` written from outside**: setting or removing `theme`
  after the header is drawn (a host's own picker or saved choice) now redraws the toggle, which
  kept offering the moon under `theme="dark"`. Only the toggle's own click redrew it before. A host
  opts in to nothing.

[Unreleased]: https://github.com/Artui/agents-web-components/compare/v0.94.0...HEAD
[0.94.0]: https://github.com/Artui/agents-web-components/compare/v0.93.0...v0.94.0
[0.93.0]: https://github.com/Artui/agents-web-components/compare/v0.92.0...v0.93.0
[0.92.0]: https://github.com/Artui/agents-web-components/compare/v0.91.0...v0.92.0
[0.91.0]: https://github.com/Artui/agents-web-components/compare/v0.90.0...v0.91.0
[0.90.0]: https://github.com/Artui/agents-web-components/compare/v0.89.0...v0.90.0
[0.89.0]: https://github.com/Artui/agents-web-components/compare/v0.88.0...v0.89.0
[0.88.0]: https://github.com/Artui/agents-web-components/compare/v0.87.0...v0.88.0
[0.87.0]: https://github.com/Artui/agents-web-components/compare/v0.86.0...v0.87.0
[0.86.0]: https://github.com/Artui/agents-web-components/compare/v0.85.0...v0.86.0
[0.85.0]: https://github.com/Artui/agents-web-components/compare/v0.84.0...v0.85.0
[0.84.0]: https://github.com/Artui/agents-web-components/compare/v0.83.0...v0.84.0
[0.83.0]: https://github.com/Artui/agents-web-components/compare/v0.82.0...v0.83.0
[0.82.0]: https://github.com/Artui/agents-web-components/compare/v0.81.0...v0.82.0
[0.81.0]: https://github.com/Artui/agents-web-components/compare/v0.80.0...v0.81.0
[0.80.0]: https://github.com/Artui/agents-web-components/compare/v0.79.0...v0.80.0
[0.79.0]: https://github.com/Artui/agents-web-components/compare/v0.78.0...v0.79.0
[0.78.0]: https://github.com/Artui/agents-web-components/compare/v0.77.0...v0.78.0
[0.77.0]: https://github.com/Artui/agents-web-components/compare/v0.76.0...v0.77.0
[0.76.0]: https://github.com/Artui/agents-web-components/compare/v0.75.0...v0.76.0
[0.75.0]: https://github.com/Artui/agents-web-components/compare/v0.74.0...v0.75.0
[0.74.0]: https://github.com/Artui/agents-web-components/compare/v0.73.0...v0.74.0
[0.73.0]: https://github.com/Artui/agents-web-components/compare/v0.72.0...v0.73.0
[0.72.0]: https://github.com/Artui/agents-web-components/compare/v0.71.0...v0.72.0
[0.71.0]: https://github.com/Artui/agents-web-components/compare/v0.70.0...v0.71.0
[0.70.0]: https://github.com/Artui/agents-web-components/compare/v0.69.0...v0.70.0
[0.69.0]: https://github.com/Artui/agents-web-components/compare/v0.68.0...v0.69.0
[0.68.0]: https://github.com/Artui/agents-web-components/compare/v0.67.0...v0.68.0
[0.67.0]: https://github.com/Artui/agents-web-components/compare/v0.66.0...v0.67.0
[0.66.0]: https://github.com/Artui/agents-web-components/compare/v0.65.0...v0.66.0
[0.65.0]: https://github.com/Artui/agents-web-components/compare/v0.64.0...v0.65.0
[0.64.0]: https://github.com/Artui/agents-web-components/compare/v0.63.0...v0.64.0
[0.63.0]: https://github.com/Artui/agents-web-components/compare/v0.62.0...v0.63.0
[0.62.0]: https://github.com/Artui/agents-web-components/compare/v0.61.0...v0.62.0
[0.61.0]: https://github.com/Artui/agents-web-components/compare/v0.60.0...v0.61.0
[0.60.0]: https://github.com/Artui/agents-web-components/compare/v0.59.0...v0.60.0
[0.59.0]: https://github.com/Artui/agents-web-components/compare/v0.58.0...v0.59.0
[0.58.0]: https://github.com/Artui/agents-web-components/compare/v0.57.0...v0.58.0
[0.57.0]: https://github.com/Artui/agents-web-components/compare/v0.56.0...v0.57.0
[0.56.0]: https://github.com/Artui/agents-web-components/compare/v0.55.0...v0.56.0
[0.55.0]: https://github.com/Artui/agents-web-components/compare/v0.54.0...v0.55.0
[0.54.0]: https://github.com/Artui/agents-web-components/compare/v0.53.0...v0.54.0
[0.53.0]: https://github.com/Artui/agents-web-components/compare/v0.52.0...v0.53.0
[0.52.0]: https://github.com/Artui/agents-web-components/compare/v0.51.0...v0.52.0
[0.51.0]: https://github.com/Artui/agents-web-components/compare/v0.50.0...v0.51.0
[0.50.0]: https://github.com/Artui/agents-web-components/compare/v0.49.0...v0.50.0
[0.49.0]: https://github.com/Artui/agents-web-components/compare/v0.48.0...v0.49.0
[0.48.0]: https://github.com/Artui/agents-web-components/compare/v0.47.0...v0.48.0
[0.47.0]: https://github.com/Artui/agents-web-components/compare/v0.46.0...v0.47.0
[0.46.0]: https://github.com/Artui/agents-web-components/compare/v0.45.0...v0.46.0
[0.45.0]: https://github.com/Artui/agents-web-components/compare/v0.44.0...v0.45.0
[0.44.0]: https://github.com/Artui/agents-web-components/compare/v0.43.1...v0.44.0
[0.43.1]: https://github.com/Artui/agents-web-components/compare/v0.43.0...v0.43.1
[0.43.0]: https://github.com/Artui/agents-web-components/compare/v0.42.0...v0.43.0
[0.42.0]: https://github.com/Artui/agents-web-components/compare/v0.41.0...v0.42.0
[0.41.0]: https://github.com/Artui/agents-web-components/compare/v0.40.0...v0.41.0
[0.40.0]: https://github.com/Artui/agents-web-components/compare/v0.39.0...v0.40.0
[0.39.0]: https://github.com/Artui/agents-web-components/compare/v0.38.0...v0.39.0
[0.38.0]: https://github.com/Artui/agents-web-components/compare/v0.37.0...v0.38.0
[0.37.0]: https://github.com/Artui/agents-web-components/compare/v0.36.0...v0.37.0
[0.36.0]: https://github.com/Artui/agents-web-components/compare/v0.35.0...v0.36.0
[0.35.0]: https://github.com/Artui/agents-web-components/compare/v0.34.0...v0.35.0
[0.34.0]: https://github.com/Artui/agents-web-components/compare/v0.33.0...v0.34.0
[0.33.0]: https://github.com/Artui/agents-web-components/compare/v0.32.0...v0.33.0
[0.32.0]: https://github.com/Artui/agents-web-components/compare/v0.31.0...v0.32.0
[0.31.0]: https://github.com/Artui/agents-web-components/compare/v0.30.0...v0.31.0
[0.30.0]: https://github.com/Artui/agents-web-components/compare/v0.29.0...v0.30.0
[0.29.0]: https://github.com/Artui/agents-web-components/compare/v0.28.0...v0.29.0
[0.28.0]: https://github.com/Artui/agents-web-components/compare/v0.27.0...v0.28.0
[0.27.0]: https://github.com/Artui/agents-web-components/compare/v0.26.0...v0.27.0
[0.26.0]: https://github.com/Artui/agents-web-components/compare/v0.25.0...v0.26.0
[0.25.0]: https://github.com/Artui/agents-web-components/compare/v0.24.0...v0.25.0
[0.24.0]: https://github.com/Artui/agents-web-components/compare/v0.23.0...v0.24.0
[0.23.0]: https://github.com/Artui/agents-web-components/compare/v0.22.0...v0.23.0
[0.22.0]: https://github.com/Artui/agents-web-components/compare/v0.21.0...v0.22.0
[0.21.0]: https://github.com/Artui/agents-web-components/compare/v0.20.0...v0.21.0
[0.20.0]: https://github.com/Artui/agents-web-components/compare/v0.19.0...v0.20.0
[0.19.0]: https://github.com/Artui/agents-web-components/compare/v0.18.0...v0.19.0
[0.18.0]: https://github.com/Artui/agents-web-components/compare/v0.17.0...v0.18.0
[0.17.0]: https://github.com/Artui/agents-web-components/compare/v0.16.0...v0.17.0
[0.16.0]: https://github.com/Artui/agents-web-components/compare/v0.15.0...v0.16.0
[0.15.0]: https://github.com/Artui/agents-web-components/compare/v0.14.0...v0.15.0
[0.14.0]: https://github.com/Artui/agents-web-components/compare/v0.13.0...v0.14.0
[0.13.0]: https://github.com/Artui/agents-web-components/compare/v0.12.0...v0.13.0
[0.12.0]: https://github.com/Artui/agents-web-components/compare/v0.11.0...v0.12.0
[0.11.0]: https://github.com/Artui/agents-web-components/compare/v0.10.0...v0.11.0
[0.10.0]: https://github.com/Artui/agents-web-components/compare/v0.9.0...v0.10.0
[0.9.0]: https://github.com/Artui/agents-web-components/compare/v0.8.0...v0.9.0
[0.8.0]: https://github.com/Artui/agents-web-components/compare/v0.7.0...v0.8.0
[0.7.0]: https://github.com/Artui/agents-web-components/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/Artui/agents-web-components/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/Artui/agents-web-components/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/Artui/agents-web-components/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/Artui/agents-web-components/compare/v0.2.1...v0.3.0
[0.2.1]: https://github.com/Artui/agents-web-components/compare/v0.2.0...v0.2.1
[0.2.0]: https://github.com/Artui/agents-web-components/compare/v0.1.2...v0.2.0
[0.1.2]: https://github.com/Artui/agents-web-components/compare/v0.1.1...v0.1.2
[0.1.1]: https://github.com/Artui/agents-web-components/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/Artui/agents-web-components/compare/v0.0.0...v0.1.0
