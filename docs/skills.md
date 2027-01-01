# Skills and run notices

## Run notices: compaction and agent skills

Some things a run does are neither text nor a tool the user asked for — the server condensed
earlier turns to fit the context window, or the model pulled in an agent skill. Those render as
**run notices**: a muted one-line annotation inline in the transcript, styleable via the
`run-notice`, `run-notice-icon` and `run-notice-text` `part`s.

> **Two different things are called "skills".**
> The [prompt chips and slash palette](#skills-prompt-chips-and-slash-palette) below are a
> **human** affordance — prompts *the user* launches. An **agent skill** is a folder of
> instructions *the model* chooses to load mid-run. Only the second produces a run notice.

Neither notice needs configuration here — both appear when the server is set up to produce them.

**Compaction.** A conforming server emits a standard AG-UI `ACTIVITY_SNAPSHOT` with
`activityType: "compaction"` when a compaction capability trimmed the history; the notice reports
how many messages went. Server side, that means wrapping the capability in `CompactionObserver` —
the [django-ag-ui profile](contract/django-ag-ui-profile.md) links how django-ag-ui does it. Activity
events of any other type pass through untouched, so another producer on that channel is not
mistaken for a compaction.

**Agent skills.** There is no dedicated event for these: loading a deferred capability *is* an
ordinary `load_capability` tool call, which is what reaches the client. The component recognises
it, renders `Using skill <id>`, and suppresses the raw tool card that would otherwise appear
beside it — on the live stream and on restored history alike, so a reload shows the same
transcript. A `load_capability` call with no usable id falls back to a normal tool card rather
than being dropped, since it is still real activity.

**Guides.** A run on a server that offers guides names the guides it offered the agent once,
before its first text, in a `CUSTOM` event named `ag_ui.guides_offered` with value
`{ names: [...] }`. The component keeps the union of those names for the thread, so a guide
offered on an earlier run still counts; a new thread starts with none, and switching back to a
thread this element has shown finds its names again. A
`load_capability` call whose id is one of them renders `Reading the guide <id>` (part
`run-notice-guide`) in place of `Using skill <id>`; any other load, and every load from a server
that never sends the event, still reads as a skill. The event also reaches the page as
`ag-ui-custom`. After a reload the names come from the thread history `data-threads-url` returns
(`GET <threads>/<id>/`): its `guides_offered` list is the union over the thread's runs, and the
component reads it before drawing any stored message, so the transcript reads as it did live. A
reload that reconnects to a run still going (`data-detach-runs`) also gets the event again from
the run's replayed log. A history with no `guides_offered` key, as an older server returns it,
draws every stored load as a skill. A host's own `conversationStore` passes the names by
implementing the optional `guidesOffered(threadId)`, answered after its `loadMessages`.

The strings are overridable like every other — `historyCompacted` (token `{count}`),
`usingSkill` and `readingGuide` (token `{name}` each).

## Skills: prompt chips and slash palette

Skills are pre-defined prompts the user can launch from a chip or the `/`-command palette. They are
opt-in via two attributes:

```html
<ag-ui-chat endpoint="/agent/" data-prompt-chips="true" data-slash-commands="true"></ag-ui-chat>
```

A `Skill` is `{ name, title, description?, prompt?, sendImmediately?, chip? }`. Skills are merged
from three sources — **backend → embed → client** (later wins by `name`):

- `data-skills-url` — a JSON endpoint, fetched with the element's `headers`.
- `data-skills` — an inline JSON catalog.
- `setSkills(skills)` — set the client catalog from JS.

```js
chat.setSkills([
  // Server-resolved: no prompt here, so picking it sends the bare "/triage"
  // token and the agent decides what it means.
  { name: "triage", title: "Triage this", chip: true },
  // Client-side: the page owns the wording and fills the placeholders.
  { name: "summarize", title: "Summarize page", prompt: "Summarize {title}.", chip: true },
]);
```

While the palette is open, focus stays in the message field, which names the active row to a screen reader
(`aria-activedescendant`).

**Prefer omitting `prompt` for anything internal.** A skill is often where a project's workflow is
written down most plainly, and a catalog is either a plain `GET` or sits in the page source — so
shipping the wording to the browser publishes it. Without a `prompt` the component sends `/name`
and the agent expands it (from the harness `Skills` capability, or your own instructions); the text
never leaves the server. A server's skill registry may support this by leaving `prompt` unset.

A skill that *does* carry a `prompt` may use `{placeholder}` tokens; the `skillContext` property
(`() => Record<string, unknown>`) supplies the values, filled in before send. A missing placeholder
blocks the send and shows a hint instead.

```js
chat.skillContext = () => ({ title: document.title });
```

**Picking a skill sends it.** A chip that needs a second click to do anything is a two-step
shortcut. Set `sendImmediately: false` on a prompt-carrying skill to pre-fill the composer instead —
useful when the user is expected to edit before sending. A server-resolved skill always sends.

### The skill editor

With a server's stored skills, the element
can offer an editor for the skills the caller may write. Point `data-skill-editor-url` at the
mount's `skills/editor/` route:

```html
<ag-ui-chat
  endpoint="/agent/"
  data-skills-url="/agent/skills/"
  data-skill-editor-url="/agent/skills/editor/"
  data-skill-editor-button
  data-slash-commands="true"
></ag-ui-chat>
```

The editor opens in place of the conversation, below the header, from a "Manage skills" row at the foot of the
`/` palette (under `data-slash-commands`; alone under a bare `/` when nothing matches) and, with `data-skill-editor-button`, from a Skills button in the header (`openSkillEditor()` and
`closeSkillEditor()` drive it from your own chrome). It lists the skills the server says the caller
may write, off ones included, with "Turn on" on an off row; it creates, edits and turns skills off;
and "Draft one with the agent" closes it and sends `/create-skill`, whose draft comes back as an
approval card. It stays in the open conversation, since the reader opened the editor from it; the
[skills element](editors.md#the-skills-element), placed on a page of its own, drafts in a new one.
History, Checkpoints and New chat close the editor first. The server keeps every rule: a
refused save shows the server's message (`{"error"}`) under the field its `"field"` names (the server
0.84.0 and later name the field: `name`, `description`, `body`, `userInvocable`, `modelInvocable` or
`enabled`), and above the form when it names none.

#### Whose skill it is

With a server whose skill policy that defines `scope(request, skill)`, each editor entry
carries `scope`, and the row draws a badge after the skill's name: **Personal** for `"personal"`,
**Company** for `"shared"`. An entry without `scope` (an older server, or a policy without the
method) draws no badge, as before. The badge is the part `skill-scope`, and also
`skill-scope-<value>`, so a host can style each scope:

```css
ag-ui-chat::part(skill-scope) { color: gray; }
ag-ui-chat::part(skill-scope-shared) { color: teal; }
```

A space in a value is a `-` in the part's name: `"night shift"` is `skill-scope-night-shift`.

The words are strings keyed `skillScope:<value>`. Override the two the component knows, or name a
label for a scope your own policy returns; a scope with no label draws no badge, since its raw value
may be an internal name rather than words for a user. The same keys work on `<ag-ui-skills>`'s
`strings`:

```js
chat.strings = {
  "skillScope:shared": "Acme",
  "skillScope:team": "Team",
};
```

#### Sharing a skill, and taking it back

A server whose skill policy can move a skill says so on each entry with `scopes`, the scopes the caller
may move it to, and on the list with `createScopes`, the scopes a new skill may have
([the contract](contract/skill-editor.md#scopes)). The form's "Who can use it" then shows it:

- **A stored skill** has its badge there and, where the server allows the move, **Share** (from
  `"personal"` to `"shared"`) or **Stop sharing** (back). Either asks first. The question before a share
  says that everyone who sees the shared skills gets it and can have the agent repeat its
  instructions, that they should be checked for private details, and, for a skill the agent may load on its
  own, that it may do so for them too. The question before a take back says that everyone else loses the
  skill and that it returns to the person who made it.
- **A new skill** has a choice of scope where `createScopes` holds two or more, with the first, the server's
  default, chosen. A scope is offered by its `skillScope:<value>` word; where one has none there is no
  choice, and the server's default applies.

The move is of the skill as it is saved, so the button is off while the form holds changes, and a line
says to save them first. **Turn off** waits in the same way, since an accepted one leaves the form:
under the same line, or, where the server offers no move, one like it over the form's buttons. When it is done, the list and the `/` palette are read again: a colleague's skill
that was taken back is then gone from the list. A refusal stays on the form with the server's message,
under Name when the name is taken in the other scope.

There is nothing to switch on in the page, and nothing to switch it off: the server's policy decides, and
one that sends neither key has the form without this part. What "shared" means is the server's too. The words
assume that it is everyone who sees the shared skills; when yours is a team or a tenant, override
`skillShareWho` and `skillUnshareWho`:

```js
chat.strings = {
  "skillScope:shared": "Team",
  skillShareWho: "Everyone in your team can use it, and can have the agent repeat its instructions.",
};
```

**Writes are CSRF-checked by default** on the server, and each one sends `headers` and
`getHeaders()` as read at that moment, so a `getHeaders` returning the current CSRF token is all a
host needs:

```js
chat.getHeaders = () => ({ "X-CSRFToken": readCookie("csrftoken") }); // names per the server (the django-ag-ui profile)
```

The palette catches up without a reload: after each save or move from the editor, on every change of
`user-key`, and whenever a run sends `ag_ui.skills_changed` CUSTOM event (still
forwarded to the page as `ag-ui-custom`). A `user-key` handover also closes the editor and drops
what it held, the previous principal's skill bodies included.

The page hears each write the server kept, from the chat's own editor too, as `ag-ui-skills-change`:
see [Keeping a list fresh](editors.md#keeping-a-list-fresh).

#### A skill you may use and not change

Where [the server sends them](contract/skill-editor.md#skills-the-caller-may-only-read), the list also holds the
skills a person uses and may not change, such as one a vendor's team keeps for its customers. There is nothing to
switch on in the page. The editor asks for them, and a server that does not know the question gives the list
as it was.

- **On its row** such a skill looks like any other. Where the server says
  [who manages it](contract/skill-editor.md#who-manages-a-row), a line under its description reads "Managed by
  Northwind". A skill the person may change can carry that line too, and still opens in the form.
- **It opens read only**, under "View skill": who manages it, the reason and the link where the server gives them,
  its description, who can use it and its instructions. It has no fields, no Share and no Turn off. All of it
  is plain text. The link opens in a new tab, and only an absolute `https:` or `http:` address is shown.
- **Copy as my own** opens the new-skill form with its text, its name included, and nothing is saved before the
  person saves. The copy is theirs, and later changes of the original do not reach it. Where the server takes no second
  skill of that name, the form shows its refusal. A server that sends `copyable: false` has no such button.

To leave these skills out of the list:

```css
ag-ui-chat::part(skill-row-read-only),
ag-ui-skills::part(skill-row-read-only) { display: none; }
```

The number beside the title still counts them.

**`ag-ui-skill-copy`** (`SKILL_COPY_EVENT`, detail `{ id, draft }`, bubbling, composed and cancelable) fires
when Copy as my own is pressed, on `<ag-ui-chat>` and on `<ag-ui-skills>`. `id` is the skill that is copied, and
`draft` is what the form opens with: `name`, `description`, `body`, `userInvocable` and `modelInvocable`. Change
any of them in a listener and the form opens with your change:

```js
document.addEventListener("ag-ui-skill-copy", ({ detail }) => {
  detail.draft.name = `my-${detail.draft.name}`;
});
```

`preventDefault()` opens no form, for a page that has one of its own for `detail.draft`. That is also how a page
with [`data-editors="external"`](editors.md#the-editors-on-a-page-of-their-own) takes a copy elsewhere: without it, the copy opens in the panel
that showed the skill.

**Your own logo** takes the place of the words "Managed by Northwind" on the row and where the skill opens. Make
it a child of the chat, or of `<ag-ui-skills>`, in the slot `managed-mark-` followed by the skill's id:

```html
<ag-ui-skills data-skill-editor-url="/agent/skills/editor/">
  <img slot="managed-mark-102" src="/static/northwind.svg" alt="Managed by Northwind" height="20" />
</ag-ui-skills>
```

- On the row it is inside the button that opens the skill, so give an image or text, never a link, and say in its
  `alt` what the words said.
- One for a skill the list does not hold, or that nobody manages, shows nowhere, so a page that knows its ids
  can give them all at once. Otherwise read them from
  [`<ag-ui-skills>`' `skills`](editors.md#the-skills-element).
- To keep the words and put one logo before every one of them, style the part instead:
  `::part(managed-mark)::before`.

#### Styling the editor

Each row, field and button of the editor is a part, on `<ag-ui-chat>` and on `<ag-ui-skills>` alike.
`editor-button`, `editor-label`, `editor-hint` and `editor-error` are shared with the routines, and
each has a name of its own beside it:

```css
ag-ui-skills::part(editor-button) { border-radius: 0; }
ag-ui-skills::part(skill-save) { background: rebeccapurple; }
ag-ui-skills::part(skill-row-off) { opacity: 0.7; }
```

A state has its own part, since no attribute selector can follow `::part()`: `skill-row-off` on a
skill that is off, `skill-row-read-only` on one the person may not change, `skill-input-invalid` on a field the server refused. The whole list is in the
[parts table](theming.md#parts-and-slots).

### Routines

A server that serves routines gives a caller's routines: prompts the agent
runs on a schedule. Point `data-routines-url` at that mount's `routines/` route and the header
gains a Routines button that opens them in the full-panel view:

```html
<ag-ui-chat endpoint="/agent/" data-routines-url="/agent/routines/" data-threads-url="/agent/threads/"></ag-ui-chat>
```

Each row says its name, the first line of what it asks, its schedule in words (in the routine's
own timezone, named when it is not the viewer's), its next run in the viewer's time ("your time"
when the routine keeps another zone), or why it is paused, and its last result, which opens that
run's thread, with the time that run started when the server sends it. The result is plain text when the
server says that thread is not the viewer's (`canOpenThread: false`). Days and times are written in
the language of the page, from the nearest `lang` attribute. A run still going, after
Run now or as the list loaded, is asked after every few seconds until it settles, so its result
lands without a reload; nothing is asked while the tab is hidden or once the view has closed. Pause or Resume and Run now act on the
row. Delete is there too when the server says it can delete a routine (`canDelete` in its list;
see [the contract](contract/routines.md#deleting)). It asks first, saying the conversations the
routine started are kept, and the row stays, with the server's reason under it, when the server
refuses. The view's bar adds a routine, and a row opens its
form: name, prompt, a weekly or every-few-hours schedule, the timezone, and the tools each run
may use without asking. Those are the tools of the server's `grantable` list that are gated
(`destructive`), since granting one that asks no one changes nothing, plus any the routine
already holds, so it can be taken away. With none to offer, the form has no box for tools; when the
list's `grantable` cannot be read, the box stays and says so (`routineToolsUnread`). Each tool is named in
words (`list_projects` reads "List projects"). A destructive tool is marked, and granting it asks first, naming it destructive; the grant is then sent in `confirmDestructive`
on every save, as the server requires. Make this a routine, at the foot of the list, in the
header's More menu once a prompt is on screen, and as `makeRoutine()`, opens the form with the conversation's own prompts as the routine's, named as the header names the conversation: a
conversation opened with a bare `/name` is named by that skill's title, or the command in words
when the chat does not know the skill. The prompt keeps the command itself: a routine whose
prompt opens with `/name` runs that skill, which the server expands on each run, so the skill's
wording never passes through the browser.

A finished run that failed, was cancelled, ran out of time or waits for an answer says so in the row,
where the server and its queue say how it ended (django-ag-ui 0.139.0 or later; see
[the firings](contract/routines.md#pause-run-now-and-the-firings)); any other reads Finished. A
refused save shows its message under the field the server names, and above the form when it names
none. The words are the server's, unless you set a string for its code, such as
`routineRefused:name_too_long` (see [a refusal and its field](contract/routines.md#a-refusal-and-its-field)).

The page hears each write the server kept, from the chat's own panel too, as `ag-ui-routines-change`.
Run now fires nothing: see [Keeping a list fresh](editors.md#keeping-a-list-fresh).

Writes are JSON and carry `getHeaders()`, so a CSRF header reaches them as it reaches the skill
editor. With `data-threads-url` on the same mount, a thread a routine started carries a badge with
the routine's name in the thread list. `openRoutines()` and `closeRoutines()` open and close the
view; a principal change closes it.

The skill editor and routines can also stand on the page as elements of their own; see
[The editors on a page of their own](editors.md#the-editors-on-a-page-of-their-own).

#### Styling a routine's row

The row's parts let a page lay it out again, on `<ag-ui-chat>` and on `<ag-ui-routines>` alike. On a
narrow page, this puts the last result and the buttons above the text, each across the whole row:

```css
@media (max-width: 480px) {
  ag-ui-routines::part(routine-row-button) { order: 2; }
  ag-ui-routines::part(routine-actions) { flex-direction: column; align-items: stretch; }
  ag-ui-routines::part(routine-buttons) { margin-inline-start: 0; flex-wrap: wrap; }
}
```

`routine-row-button` is the button that opens the routine, `routine-actions` the box with the last
result and the buttons, and `routine-buttons` the box around the buttons alone, which by default keeps
them on one line at the row's end. A paused routine's row is also `routine-row-paused`. The rest are in
the [parts table](theming.md#parts-and-slots).

#### The time and timezone fields

The form's time is two selects, the hour (00 to 23) and the minute in steps of five, drawn by the
panel's tokens rather than the browser's time popup, and announced as one group named by the At
caption. `data-routine-minute-step` changes the step; a routine whose minute is off the step keeps
its exact minute as an option of its own, never rounded. The timezone is a text input suggesting
the browser's IANA zones (`Intl.supportedValuesOf("timeZone")`), set to the viewer's zone on a
new routine; an unknown zone is refused by the server, in its words.

Either field can be replaced by a control of your own, slotted on the element:

```html
<ag-ui-chat endpoint="/agent/" data-routines-url="/agent/routines/">
  <select slot="routine-time" aria-label="Run at">
    <option>07:00</option><option>08:00</option><option>18:00</option>
  </select>
  <select slot="routine-timezone" aria-label="Timezone">
    <option>UTC</option><option>Europe/Paris</option>
  </select>
</ag-ui-chat>
```

| Slot | Value |
| --- | --- |
| `routine-time` | `HH:MM`, 24-hour, as the wire carries it |
| `routine-timezone` | An IANA zone name |

The contract is a value, not a type: any element with a string `value` property. When the form
opens a routine it sets the control's `value` to the routine's (once per opening, so a re-render
of your control does not overwrite a choice in progress), and on save it reads `value`. Nothing
listens for `change`.
A `<select>` that has no option for the routine's value shows nothing chosen, so offer every value
your routines can hold. The form's caption cannot name a slotted control across the shadow
boundary: give yours its own `aria-label`. The slotted controls are yours to style; the
built-in fields stay in the form as the slots' fallback content.
