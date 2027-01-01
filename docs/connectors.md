# Connectors

A connector is a remote MCP server the signed-in user adds to their agent: its tools join their
runs once they sign in to it and choose which tools to allow. A connector an editor added can
also reach other people, who see it read only and sign in to it as themselves, or use the one
credential the editor connected for everyone. a conforming server serves the routes (`connectors/`;
the list this panel reads, `connectors/available/`, from 0.94.0); this package draws them in two
places, as `<ag-ui-connectors>` and as a panel inside `<ag-ui-chat>`. Both are the same view.

**The wire** is the [connectors contract](contract/connectors.md): the routes, the entry and test bodies, the `<prefix>__<tool>` run-name split, and the events. Its siblings are the [skill editor](contract/skill-editor.md), [routines](contract/routines.md) and [MCP Apps bridge](contract/mcp-apps.md) contracts. This page is what the panel draws.

**The server floor** is a server that serves the connectors surface (the [django-ag-ui profile](contract/django-ag-ui-profile.md) names the release). The panel reads its list from
`connectors/available/`, which an older server does not serve, so against such a server the panel says
"Connectors could not be loaded." The chat itself, and the provenance line on a connector's
card, still work against 0.93.0.

```html
<ag-ui-connectors data-connectors-url="/agent/connectors/"></ag-ui-connectors>

<script type="module">
  import { defineConnectors } from "@artooi/agents-web-components/connectors";
  defineConnectors();
</script>
```

The element needs only its URL. It binds like the [editor elements](editors.md): `for` names a
chat's `id`, the `chat` property wins over `for`, and with neither it binds to the chat of an
enclosing `<ag-ui-agents>`. Bound to a chat directly, it reads the chat's `data-connectors-url`
when it has none of its own. Under a provider the URL is always the element's own. The provider
does set its chat's `data-connectors-url` from the entry's `connectors_url`, which a conforming
server lists from django-ag-ui 0.101.0; an entry without the key leaves the chat's own value.
Bound to a chat with `data-capabilities-url`, it follows the chat's
[capabilities document](contract/capabilities.md) as the other editor elements do: without
`connectors` among its `surfaces` it draws nothing, and a transcript row's Connect handed over by
`ag-ui-open-editor` opens nothing either. The first screen has no back arrow. A no-build
page loads `@artooi/agents-web-components/connectors/bundle`.

In the chat, set `data-connectors-url`: a Connectors row appears in the header's
[More menu](header-and-panel.md#the-header-row-and-its-more-menu), which is then always in the
row, and `openConnectors()` opens the same panel (`openConnectors(id)` on that connector's
screen). Add `data-connectors-button` for a header
button instead of the row; on a narrow panel it moves into More like the other optional
controls. Under `data-editors="external"` the row or button fires `ag-ui-open-editor` with
`editor: "connectors"` instead of opening the panel. `closeConnectors()` returns to the
conversation, and Escape or the back arrow steps back one screen at a time.

## Attributes

| Attribute | Read | Meaning |
| --- | --- | --- |
| `data-connectors-url` | live on the element; in the chat, at connect | The server's `connectors/` route. Without it the element shows nothing and `openConnectors()` does nothing. |
| `data-connectors-button` | in the chat, at connect | A header button for the panel instead of the More row. |
| `data-connector-presets` | when the add form opens | A JSON array of `{"name", "url", "token"?}`. A preset fills the name and fills and locks the URL. `"token": true` asks for a token instead of opening a sign-in popup, then tests the server at once. On `<ag-ui-connectors>` its own, else the bound chat's. |
| `for` | live | The `id` of the chat to bind to. |

## What it shows

**The list.** The panel reads `GET connectors/available/`: every connector the caller sees,
each marked `editable` by the host's policy. Writes still go to the editor's routes. Each row the
caller may edit is a connector with one of eight statuses, plus off: connected (with how many of
its tools are on), Needs authorization (Connect), Tools changed (Review), View changed (Review),
Sign in again (Connect), Refused by the URL policy (with the server's reason), Not reachable, and
Off (Turn on), and before all of them Cannot be used (with the host's reason). Opening the list tests
each enabled, signed-in connector the caller may edit once, which makes one connection to each server.

**A row the caller may not edit** is read only. It shows the name, the host (never the URL,
which the server leaves out), On or Off with no toggle, and the caller's own sign-in: Needs
authorization with Connect (the same popup as below), or Connected with Sign out, which sends
`DELETE connectors/<id>/authorize/` and removes only the caller's credential. A connector with
one credential for everyone says Connected for the team, or Not connected: ask an editor, with no
button: only an editor connects or signs out the shared credential. Opening the row repeats its
On or Off and sign-in as a line under the host, then lists, under Tools, the names of the tools
an editor turned on, read only, with no Edit, Remove, Test or Review. Nothing on a read-only row
writes the connector.

**Cannot be used.** A host may say why a connector may not be used, a plan that has ended for one:
django-ag-ui sends the text as `unavailableReason` from 0.140.0, on both lists and on the answer to
every editor write. The row reads Cannot be used (`connectorCannotBeUsed`), whether it is on, off or
not signed in, with the reason under it, and the connector's screen shows the reason too. Both offer
no Connect, no Test again and no Turn on, and the panel does not test it; Remove, Turn off and Sign
out stay. A read-only row is the same, with Sign out alone. The reason is set as text and wraps, and an
empty one leaves the status alone. A test, a Turn on or a token that the server refuses with a reason
the list had not carried yet (`409` `{"error": "<the reason>"}`) shows it in the same places, Sign
out keeps it on the screen, and the next read of the list says whether the connector may be used
again. A server that sends no reason
changes nothing. Nothing to opt into.

**Adding.** Name and URL, or a preset, and optionally "One credential for everyone"
(`sharedCredential: true` on the create): the credential you then connect is the connector's,
used by everyone who sees it, rather than each person's own. The flag cannot change later (remove
the connector and add it again). A host whose policy forbids it refuses the create, and the form
shows the server's message as it shows any refused create. Save and connect opens a popup in the same click (so the
browser allows it), creates the connector, and points the popup at its `authorize/` route. The
panel waits, with Open again (for a blocked or closed popup) and Cancel. The sign-in completes in
one of three ways. By the popup's message, when both hold:

- `event.origin` is the origin of `data-connectors-url` resolved against `document.baseURI`;
- `event.source` is the popup this panel opened.

A message from another origin, or from another window on the right origin, is ignored. A
provider page that sends `Cross-Origin-Opener-Policy` cuts the popup off from the panel, and so does
the panel's own page where it sends `same-origin`, Django's default: its callback cannot post to the
panel, and the popup reads closed at once. The panel then completes in one of the other two ways:

- **By the channel, as soon as the sign-in does.** While it waits it also listens on
  `new BroadcastChannel("ag_ui.connector_authorized")`, where django-ag-ui posts the same message from
  0.136.0. Any script of the page's origin can post there, so the panel takes it only as a reason to
  read the list again, and completes once the connector reads signed in. `ok: false` shows the line
  that it was not connected. The channel reaches pages of the callback's own origin only.
- **By the list.** When the popup reads closed the panel reads the list, and again each time the page
  regains focus. It is all there is with an older server, with the callback on another origin, or
  where `BroadcastChannel` is missing or refused (Firefox refuses it where storage is blocked).

Until then it keeps waiting, and it stops listening when the wait ends, on Cancel too.

The spinner goes once the popup reads closed and that read finds no sign-in, with a line that the
window seems to be closed (`connectorWindowClosed`). It says "seems" because a popup the browser cut
off reads closed while the person is still signing in there, and that sign-in completes as above. A
sign-in reported as failed ends the spinner too, and its line stays. A list that cannot be read
changes nothing on the screen. A blocked popup keeps its own line, with no spinner.

While a line says the sign-in is not under way (blocked, closed, failed or not checked), the heading
and the sentence under it (`connectorWaiting`, `connectorWaitingBody`) are hidden with the spinner,
for a screen reader too; the panel's bar still says which connector this is. Open again brings all
three back once it opens a window.

A Sign in again cannot go by the list, which reads the connector signed in all
along, so there the panel tests the connector instead, on the popup's message too. Only a test that
lists its tools completes the wait. When the test cannot be made, because the connector's server cannot be reached or the request
itself failed, the panel goes on waiting, and once the popup reads closed a line says the sign-in
could not be checked (`connectorUnchecked`). The next read asks again, and the line says what that one
found. Where the callback reported the sign-in, the line says so at once, with the popup
still open. A test of the tools that nobody answers, here, in the list or on a connector's screen, is
given up after a minute and counts as one that could not reach the server. A test the URL policy refuses ends the wait on the connector's screen, with the server's
reason. A plain Connect completes by the list alone, whether or not the connector's server is up.

Nothing to opt into. With a
token preset the token is posted to `authorize/` as `{"token": "..."}`; the server's flow reads it.

**The tools.** After the first test no tool is on, and Turn all on switches them all. Each tool
that is on asks before every call, or, where the server's policy allows it, can be set to Always
allow; where it does not, the choice is locked at Asks every time. The line above the tools says
whether that is so for none, some or all of them (`connectorAskNotice`,
`connectorAlwaysSomeForbidden`, `connectorAlwaysForbidden`).
Saving writes `PUT connectors/<id>/`, and the next run uses the new choice without a reload: the
server resolves the caller's connectors when each run starts.

**An always allow that ended.** django-ag-ui, from 0.139.0, ends a tool's always allow when the
connector's server called the tool read-only as it was approved and no longer does: a run asks before
each call again. The server still has the choice stored, and its test answers `alwaysAllowed: false`
for that tool. The tools screen starts such a row on Ask, so Save with it left there takes the stored
choice back, and a save made for another change renews nothing. Choosing Always allow on the row
renews it: Save sends that tool with `newAlwaysAllow: true`
([the contract](contract/connectors.md#renewing-an-always-allow-that-ended)). Ticking the box on the
approval card of its next call renews it the same way. An older server ends none and ignores the key,
so nothing changes with one. Nothing to opt into.

**Tools changed.** When a test finds new, changed or removed tools, only those leave the run until
approved: a new tool comes in off, a changed one stays on or off as it was, and a removed one is
listed. A changed tool starts on Ask even where the old version was set to Always allow, so
Approve changes renews that only if it is chosen again. Approve changes saves.

**View changed.** A server that serves views lists each tool's `viewUri`, its MCP App view. When an
approved tool names another view than the approved one (`viewChanged`), the tool keeps working
and only its view stays hidden: the row reads View changed, the tool is tagged View changed, and
Approve changes approves the view. Save sends each tool's `viewUri` as its test listed it, so
only a view the editor saw is approved; a test from an older server lists none, and Save sends
none. When a tool changed on the server after its test, the server refuses the Save (`409`,
`field: "tools"`), and the screen tests again and shows its message.

**Sign in again.** When the server holds a sign-in it can no longer read or refresh, a test or a
Save answers `409` with `status: "needs_sign_in"`: the row reads Sign in again, its screen says
so, and Connect signs in through the same popup. From django-ag-ui 0.136.0 the same answer also means
that no credential is stored for the caller, on a connector whose credential is not shared. The panel
tests a connector only while the list says the caller is signed in, so it draws that answer as Sign in
again only for someone who signed out elsewhere, in another tab for one. Once the list says they are
not signed in, and for a person who never was, the row reads Needs authorization.

**Off, Sign out and Remove.** Turn off keeps the sign-in and the choices. Sign out is on the screen of a connector the caller edits while it is
signed in, on or off, and sends `DELETE connectors/<id>/authorize/`: the connector and its tool
choices stay, the screen reads not connected and offers Connect again, and its next sign-in tests it
again. The caller's own sign-in goes at once. A credential that is everyone's asks first, on the
screen: "Sign everyone out of Linear?", and that everyone loses the connection until an editor
connects it again.

Remove deletes the connector, its sign-in and its tool choices, with `DELETE connectors/<id>/`, and
always asks first: "Remove Linear?", or "Remove Linear for everyone?" where the credential is
everyone's, with a line that says everyone loses the connector. The server's list says whether the
credential is shared, not who else sees the connector, so the first question does not say that only
the caller loses it.

Both questions open on the screen, over its footer, one at a time. Cancel or Escape sends nothing
and returns the focus to the button that asked. A refusal shows the server's message and leaves the
screen as it was. Until the server answers a sign-out or a removal, the screen's other writes,
Connect and Test again wait, and it cannot be called off. Sign out and Remove wait for each other
write, but not for the test, whose answer they drop. A waiting button keeps focus and a press does
nothing.

### A write answered late

Save, Save and connect, a preset's token, Turn on, Turn off, Sign out and Remove are all seen to when
the answer comes after the person left the screen that sent it. No other screen is replaced, though
the same connector's screen, opened since, is drawn again with what an accepted write saved. A
refusal is said in the status line and names the connector (`connectorRefusedElsewhere`), unless the
row it was pressed on is on screen again. An accepted write is in the list on the way back, or is read
into the list on screen, which then says what was done. A preset's token is still sent after its
connector is saved, and Save and connect closes the popup it opened blank once the form is left.

Once the panel was closed and opened again, a refusal always names the connector, an accepted write is
drawn without a line of its own, and a preset's token is not sent. While the panel is closed, and after
`reload()` or a new `user-key`, nothing is said.
Nothing to opt into. An approval card's Always allow is answered on the card, as before.

### The tools a connector's view calls

A server may list apart, as `appTools`, the tools a server offers only to its MCP App
view and never to a model (`_meta.ui.visibility` of `["app"]`). The tools screen draws them
under their own title, "Used by this connector's view", one switch each. A new one starts off,
and Turn all on leaves them alone; one the user approved and turned on starts on. Each locks at
Asks every time: the view asks the user in a card before every call (see
[MCP Apps views](server-pushed-ui.md#a-view-from-one-of-the-users-connectors)), and the server
refuses an always allow for one. Save sends every one, on or off, with `appOnly: true` and its
`viewUri` as listed, so the server checks it against its listing. A changed one the user had
approved reads Tools changed; a new one does not, since it stays off. They are left out of the
row's and the screen's count of tools on. A test from an older server lists none, and Save
sends none. A read-only connector's screen lists by name, under the same title, the ones its
editor turned on (`appTools` in its `available/` row).

## In the conversation

**Whose tool it is.** A server may name the connector on each of its tools'
`TOOL_CALL_START`, as `metadata.connector` (`{id, name, host}`, with `editable` and
`sharedCredential` from 0.94.0). The chat's card for that call then carries a line under its
head in every `data-tool-display` mode: "From Linear (mcp.linear.app), your connector" when
`editable` is `true`, and "From Linear (mcp.linear.app), a shared connector" otherwise, an older
server's connector with no `editable` included. It is read from the run, never from the panel's
list, so a chat without the panel says it too; a card read back from a stored conversation carries it too, when the
store kept the call's `metadata`. The name and host are set as text. A tool the server marks
read-only still asks before every call: the line says where the call goes, never that it is safe.
Nothing to opt into.

**Asking about a connector's call.** The approval interrupt for a connector's call carries the
same `metadata.connector`, and the approval card shows the same line under its prompt. When
the chat has `data-connectors-url`, the card also offers "Always allow delete_issue", named by
the tool's own name on the server: the run offers it as `<prefix>__<tool>` (the agent runtime's
connector toolset; the prefix and the split are [the contract's](contract/connectors.md#in-the-run), which the server follows), and the box takes what follows the first `__`. It is left out for a
connector whose `editable` is `false`, whose always-allow
answer the server would not apply: that card says instead "Every call to a shared connector asks
you first." It is also left out when the call's connector metadata says `canAlwaysAllow: false`,
and that card says "Every call to this tool asks you first." An older server's connector, with no `editable`, keeps the box.

Approving with the box ticked approves the call at once; the write runs beside the resumed
run and never holds it. The write reads the list, finds the connector by id and puts its entry
back whole, every approved tool as it was and this one always allowed and marked
`newAlwaysAllow: true`, which renews one that had
ended (see *An always allow that ended*, above). A policy that refuses (a `403` whose JSON body
has an `error` string, such as "You may not always allow delete_issue."), or a `409` that says why the
connector may not be used, shows the server's words in the box's place, or `approvalToolAsks` where the refusal names none; any other failure, a `403` that is not that JSON (a CSRF failure page, say: the write goes through
the chat's `request()`, so it needs the CSRF header the chat's `headers` or `getHeaders` set,
as [the editors do](editors.md)), or a tool the entry has not approved and
allowed, shows "Always allow delete_issue was not saved, so it will ask again
next time." The call stays approved either way. Unticked, or denied, nothing is written. Two
ticked cards in one batch write one after the other, so the second keeps the first's tool. The
chat's own connectors list reloads once a write is saved; an `<ag-ui-connectors>` elsewhere on
the page shows it the next time it loads its list, or when you call its `refresh()`, since
`ag_ui.connectors_changed` is the server's event and the chat does not forge one. A tools screen starts each tool's choices from
the entry that list returned, so Save does not undo an Always allow saved here. A test it kept
that says `alwaysAllowed: false` for a tool the entry always allows may only be older than that
save, so it is dropped and the connector tested again, which tells the two apart. A host's own `approvalRenderer` draws neither
the line nor the box.

**A connector's MCP App view is drawn only when both ends opt in.** An `mcp-apps` activity
whose `serverId` starts with `connector-` (the agent runtime names each connector's toolset
`connector-<id>`) is drawn by `./mcp-apps` when the server stamped it with its connector
(a server that serves views) and the page registered a
`sandboxProxyUrl`: read-only, under a line naming its connector, its `connectDomains` cut to
the host's allow-list. Otherwise it is one line, the `connectorViewWithheld` string, in place
of the view, and the call's card stands as a plain result. A view from any other server is
unchanged. See [MCP Apps views](server-pushed-ui.md#a-view-from-one-of-the-users-connectors).

**When a connector was left out.** A connector the caller has not connected offers the run no
tools, so no call names it. A server may say so once per run, after
`RUN_STARTED`, with the CUSTOM event `ag_ui.connectors_need_connect`
(`CONNECTORS_NEED_CONNECT_CUSTOM_NAME`), whose value is `{connectors: [{id, name, host, editable,
sharedCredential}]}`. The chat draws one row per connector where the event arrives (part
`connector-connect`, `data-connector-id` its id): "Linear (mcp.linear.app) is not connected, so
its tools were left out of this answer." with a Connect button, which calls
`openConnectors(id)`: the panel opens on that connector's screen, where Connect signs in. A
connector with `sharedCredential: true` and `editable: false` is connected by an editor for the
team, so its row says "Ask an editor to connect Team drive." and has no button. Without
`data-connectors-url` a row draws its text alone. The name and host are set as text.

A row is drawn once per run's answer: each run whose event names the connector draws it beside
its own text, so a second question in the thread that still runs without the connector gets its
own Connect, and a second event within one run draws none. A reattach redraws the transcript
before it replays the run, so the replayed run shows one row too. Every row of a connector goes
when the caller signs in to it in the chat's panel, or when an `ag_ui.connectors_changed` names
its id. It is never stored with the
thread, so a reopened thread shows no row. With `data-editors="external"`, Connect fires
`ag-ui-open-editor` with `connectorId` in its detail, and a bound `<ag-ui-connectors>` opens on
that connector; a sign-in there does not clear the chat's row, which goes with the thread view.
The page still receives the event as `ag-ui-custom`. Nothing to opt into.

## Parts

The `data-*` attributes named here are for scripts and tests: a page's CSS reaches a state by
[its part name](theming.md#parts-and-slots).

| Part | What it is |
| --- | --- |
| `connector-rows` | The list. |
| `connector-row` | One connector; `data-status` is `connected`, `auth`, `changed`, `view-changed`, `sign-in`, `refused`, `unreachable`, `unavailable` or `off`, and on a read-only row (`data-read-only`, with `data-enabled`) `connected`, `auth`, `team`, `team-missing` or `unavailable`. |
| `connector-row-off` | Beside `connector-row`, while the connector is off. |
| `connector-row-button` | The row's main button, which opens the connector. |
| `connector-name`, `connector-host`, `connector-meta` | A row's name, its host, and the line around its status. |
| `connector-status` | The row's status line. |
| `connector-status-connected`, `connector-status-attention`, `connector-status-refused`, `connector-status-unreachable`, `connector-status-team-missing` | Beside `connector-status`: connected, by the caller's sign-in or the team's; asking for something (to connect, to review, to sign in again); its server refused; its server not answering; and waiting for an editor to connect the team's credential. A connector you may edit has none while it is off: its row is `connector-row-off`. One that may not be used has none either: its row holds a `connector-reason`. |
| `connector-reason` | Why the server was refused, or why the host says the connector may not be used, in its row and on the connector's screen. |
| `connector-state` | A read-only row's On or Off. |
| `connector-detail-status` | A read-only connector's screen: its On or Off and sign-in, as a line under the host; carries the row's `data-status`. |
| `connector-action` | The row's own button: Connect, Review or Turn on, and on a read-only row Connect or Sign out. Also Connect, and a read-only connector's Sign out, on the connector's own screen. |
| `editor-button` | On every button here that reads a word except the two of `connector-seg`, beside its own name; the skill editor's and the routines' buttons carry it too. |
| `connector-add` | Add a connector, under the list and in the empty state. |
| `connector-save` | The add form's Save and connect, and a tools screen's Save or Approve changes. |
| `connector-cancel` | Cancel, on the add form, the waiting screen and the questions Sign out and Remove ask. |
| `connector-open-again` | The waiting screen's button that opens the popup again (Open again). |
| `connector-remove`, `connector-toggle`, `connector-sign-out`, `connector-test` | On the screen of a connector the caller edits: Remove, Turn off or Turn on, Sign out while it is signed in, and Test again. |
| `connector-sign-out-question` | What that Sign out asks where the credential is everyone's, at the end of the screen. |
| `connector-sign-out-prompt`, `connector-sign-out-note`, `connector-sign-out-agree` | In it, the question, what signing out does to everyone else, and the Sign out that sends it. |
| `connector-remove-question` | What that Remove asks, at the end of the screen. |
| `connector-remove-prompt`, `connector-remove-note`, `connector-remove-agree` | In it, the question, what is lost with the connector, and the Remove that sends it. |
| `connector-turn-all-on` | Turn all on, above a connector's tools. |
| `connector-shared` | The add form's "One credential for everyone" switch. |
| `connector-shared-label`, `connector-shared-hint`, `connector-shared-input` | That switch's words, the line under them and its box, beside `editor-switch-label`, `editor-hint` and `editor-switch-input`. |
| `connector-empty` | The empty state, with its Add button. |
| `connector-unavailable` | The line shown when the list could not be read, over `editor-retry`, its Try again. |
| `connector-form` | The add form. |
| `connector-field-label`, `connector-field-hint`, `connector-field-error`, `connector-form-error` | The form's words, beside `editor-label`, `editor-hint` and `editor-error`. |
| `connector-preset-input`, `connector-name-input`, `connector-url-input`, `connector-token-input` | Its fields; a name, address or token that is refused is also `connector-input-invalid`. |
| `connector-notice` | A notice paragraph: on the add form, the waiting screen and a connector's screen. |
| `connector-wait` | The waiting screen while the popup signs in; its spinner turns at `--ag-ui-tool-spin-duration`. |
| `connector-spinner` | That spinner, which is also the [`spinner`](theming.md#the-spinner) every element has. |
| `connector-url` | The server's address, on the waiting screen and the connector's own. |
| `connector-tools` | A connector's tool list. |
| `connector-tools-head`, `connector-count` | The line over that list, and its count of tools. |
| `connector-app-tools` | The tools only the connector's view calls, under their title. |
| `connector-app-tools-title`, `connector-app-tools-note` | That title, and the note under it. |
| `connector-tool` | One tool; `data-status` is the test's `approved`, `changed` or `new`, and an approved tool whose view changed carries `data-view-changed`. |
| `connector-tool-off`, `connector-tool-removed` | Beside `connector-tool`, while the tool is off, and once the server no longer has it. |
| `connector-tool-name`, `connector-tool-description` | A tool's name and what it does. |
| `connector-tool-switch`, `connector-tool-input` | A tool's switch and its box, beside `editor-switch` and `editor-switch-input`. |
| `connector-ask`, `connector-locked` | The line that says a tool asks on each call, and "Asks every time" where that cannot be changed. |
| `connector-tag` | A tool's New, Changed, View changed or Removed tag. |
| `connector-tag-new`, `connector-tag-changed`, `connector-tag-view-changed`, `connector-tag-removed` | Beside `connector-tag`, for each of those. |
| `connector-seg` | A tool's Ask and Always allow pair. |
| `connector-seg-button` | Each button of that pair; the chosen one is also `connector-seg-button-pressed`. |
| `new-connector-button` | The Add button in the view's bar, beside `header-button`. |
| `connector-provenance` | In the chat, the line on a connector's tool-call card and its approval card; `data-connector-id` is its id. |
| `approval-always` | On a connector call's approval card, the Always allow box and its label. Once answered it stays only if it was ticked and the call approved. |
| `approval-always-note` | The line in the box's place when its write was refused or failed. |
| `approval-always-asks` | The line in the box's place on a read-only connector's card, or on the card of a tool the user may not always allow: every call asks. |
| `connector-connect` | In the chat's transcript, the row for a connector a run left out for want of the caller's credential; `data-connector-id` is its id. |
| `connector-connect-button` | That row's Connect. |

## Strings

Every label is a key of the strings table, overridable like the chat's
([Internationalization](i18n.md)): `connectors`, `connectorAdd`, `connectorConnected`,
`connectorNeedsAuth`, `connectorChanged`, `connectorRefused`, `connectorCannotBeUsed`, `connectorUnreachable`,
`connectorOff`, `connectorAsk`, `connectorAlwaysAllow`, `connectorAsksEveryTime`,
`connectorTurnAllOn`, Sign out's question `connectorSignOutPrompt` and `connectorSignOutShared`,
Remove's `connectorRemovePrompt` and `connectorRemoveBody`, with `connectorRemoveSharedPrompt` and
`connectorRemoveSharedBody` in their place where the credential is everyone's, and the
rest of the `connector*` keys in `ConnectorsStrings`. Templates take
`{name}`, `{on}` and `{count}`, and `connectorRefusedElsewhere` also `{reason}`. In the chat, `connectorProvenance` (`{name}`, `{host}`) is the
line on a connector's card, `connectorProvenanceShared` the same for a connector the caller
may not edit, and `connectorViewWithheld` the line in place of its view; a drawn view's
`connectorViewProvenance`, `connectorViewProvenanceShared`, `connectorViewRefusedDomains`,
`connectorViewSignIn`, `connectorViewConfirmLink` and `connectorViewConfirmTool` are in
[MCP Apps views](server-pushed-ui.md#a-view-from-one-of-the-users-connectors); `approvalSharedAsks`
is the line in a read-only connector's approval card, and `approvalToolAsks` the line for a tool
the user may not always allow, or whose refused save names no rule;
`approvalAlwaysAllow` (`{tool}`) labels the approval card's box and `approvalAlwaysAllowFailed`
(`{tool}`) is the line when its write failed. `connectorNeedsConnect` (`{name}`, `{host}`) is the
transcript row for a connector a run left out, with `connectorConnect` on its button, and
`connectorNeedsEditor` (`{name}`) the row for a shared one the caller cannot edit.

## Events

- A run that saves or removes a connector sends the CUSTOM event `ag_ui.connectors_changed`
  (`CONNECTORS_CHANGED_CUSTOM_NAME`, value `{id, name}`). An open list in the chat, or in an
  element bound to it, loads again.
- A person's own change to a connector fires no event. When your code changed one, call the element's
  `refresh()`: see [Keeping a list fresh](editors.md#keeping-a-list-fresh).
- A run that left connectors out for want of the caller's credential sends the CUSTOM event
  `ag_ui.connectors_need_connect` (`CONNECTORS_NEED_CONNECT_CUSTOM_NAME`);
  the chat draws a row for each, as [above](#in-the-conversation).
- The popup's callback page posts `{type: "ag_ui.connector_authorized", id, ok}`
  (`CONNECTOR_AUTHORIZED_MESSAGE`) to its opener, and from django-ag-ui 0.136.0 on the
  `BroadcastChannel` of that name.
- The element answers `ag-ui-open-editor` with `editor: "connectors"`, as the editor elements do.
