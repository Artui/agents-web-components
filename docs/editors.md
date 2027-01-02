# The editors on a page of their own

`<ag-ui-routines>`, `<ag-ui-skills>`, [`<ag-ui-connectors>`](connectors.md) and
[`<ag-ui-named-agents>`](named-agents.md) draw the same views the chat opens in its panel, as
elements of their own: an inline block that fills its container, for a settings page, a rail or
a dialog. Each works alone with only its URL, beside a chat, or under an
[`<ag-ui-agents>` provider](agents.md#several-agents-under-one-provider).

```html
<ag-ui-chat id="chat" endpoint="/agent/" data-routines-url="/agent/routines/"
  data-skill-editor-url="/agent/skills/editor/" data-editors="external"></ag-ui-chat>
<section class="settings">
  <ag-ui-routines for="chat"></ag-ui-routines>
  <ag-ui-skills for="chat"></ag-ui-skills>
</section>

<script type="module">
  import { defineChat } from "@artooi/agents-web-components/chat";
  import { defineRoutines } from "@artooi/agents-web-components/routines";
  import { defineSkills } from "@artooi/agents-web-components/skills";
  defineChat();
  defineRoutines();
  defineSkills();
</script>
```

The elements share these rules:

- **Binding.** `for` names a chat's `id`, looked up in the element's own root; a chat added
  later is picked up when it first reports its thread. Or set the `chat` property, which wins
  over `for` until it is set back to `null`. With neither, the element binds to the chat of an
  `<ag-ui-agents>` provider: the one its `agents` attribute names by id, else the nearest one
  around it, and loads again when the agent it moves to lists a different URL. A chat or
  provider whose element is not defined yet is waited for, then bound. Until it binds, an
  element with its own URL loads it alone, through `fetch`, and loads it again through the chat
  or provider once bound. **`provider`**
  *(read-only)* is that provider. Bound to nothing, the element works alone.
- **URL.** Its own URL attribute wins; else the bound chat's same attribute; else, under a
  provider, the URL the agent on screen lists in the directory. With none, the element draws
  nothing. **`url`** *(read-only)* is the one in use, and **`reload()`** reads it again from
  the list, dropping an open form with what was typed in it.
- **Refreshing.** An element does not see changes made elsewhere, such as in another tab or by
  your own code. After one, call **`refresh()`**: see [Keeping a list fresh](#keeping-a-list-fresh).
- **Requests.** Bound to a chat, they go through `chat.request()`; under a provider, through
  `provider.request()`, which sends the provider's `headers` and `getHeaders()`; so the headers
  and cookie policy are the ones the page already set. Alone, they go through `fetch` with the
  `credentials` attribute (`omit`, `same-origin` by default, or `include`). Either way the
  element's own `data-csrf-token`, or else the cookie `data-csrf-cookie` names, read at each
  request, is sent as `data-csrf-header` (`X-CSRFToken` by default, the value the
  [django-ag-ui profile](contract/django-ag-ui-profile.md) sets; a server with another header name sets `data-csrf-header`), winning per header.
  **`request(url, init?)`** is that `fetch`.
- **Opening from the chat.** With `data-editors="external"` on the chat, its Skills and Routines
  buttons, its Connectors and Agents entries, Make this a routine and the palette's Manage skills fire **`ag-ui-open-editor`**
  (`OPEN_EDITOR_EVENT`, detail `{ editor, fromConversation, connectorId? }`, where `editor` is `routines`,
  `skills`, `connectors` or `namedAgents`; bubbling, composed and cancelable) instead of opening the panel. A
  connect row's Connect adds `connectorId`, and a bound `<ag-ui-connectors>` opens on that
  connector. A bound element
  answers it: it calls `preventDefault()`, takes focus on its heading and, for Make this a
  routine, opens the new routine's form. Scroll it into view or open the dialog it sits in from
  your own listener. Without an element to answer, nothing opens.
- **Focus.** The list has no back arrow; a form's arrow steps back to the list. A redraw moves
  focus only when focus was already inside the element.
- **Styling.** The full-panel view's parts (`panel-view`, `panel-view-bar`, `panel-view-title`,
  `panel-view-sub`, `panel-view-actions`, `panel-view-status`, `panel-view-body`,
  `panel-view-footer`, `back-button`) and the view's own, as listed under
  [Theming](theming.md#theming-density-and-placement). The chat's colour, font and size tokens apply,
  plus `--ag-ui-danger`, `--ag-ui-on-danger` and the [control sizes](theming.md#control-sizes).
  The element takes the page's `color-scheme`, unless its `theme`
  attribute names `light`, `dark` or `auto`.
- **Capabilities.** An element bound to a chat (by `for` or the `chat` property) that has
  `data-capabilities-url` reads the chat's [capabilities document](contract/capabilities.md) first
  and requests nothing until then. The element has its title meanwhile, and closes unless the
  document declares its surface (`routines`
  for `<ag-ui-routines>`, `skill-editor` for `<ag-ui-skills>`, `connectors` for
  `<ag-ui-connectors>`, `named-agents` for `<ag-ui-named-agents>`): a chat that hides its Routines button has no bound Routines element
  either. A `surfaces` that is missing or not an array declares nothing, as for the chat. While the
  document holds it shut, the element leaves the chat's `ag-ui-open-editor` event unanswered. An
  element with its own URL and no chat, a chat whose `data-capabilities-url` is absent or empty,
  and an element under a provider behave as before.
- **A failed read.** When the chat could not read that document (no answer, an error status, or a
  body that is not a JSON object), the element says so under its title, "Routines could not be
  loaded." (or Skills, Connectors or Agents), in an alert a screen reader reads out, with **Try again**
  below it (parts `editor-unavailable` and `editor-retry`). The button has the chat read the
  document again, as [`chat.retryCapabilities()`](agents.md#when-the-document-could-not-be-read)
  does, and the element opens if its surface is now declared. Each read that fails, the button's
  included, fires `ag-ui-capabilities-error` on the chat. The chat's draft and a run in flight are kept. The chat then takes up
  the surfaces it was missing, once a run in flight settles, and the other elements bound to it
  ask again as it does. `chat.reload()` reads the document again too, but stops the run and clears the messages that wait.
- **Strings.** `strings` translates the view's text, merged over the English, with the same
  keys as the chat's `strings` for that view, plus `back` (the arrow's label) and `tryAgain`
  ([their defaults](i18n.md#the-editor-elements-own-keys)).

No editor element is in the main `/bundle`. Without a build step, load `/routines/bundle`,
`/skills/bundle`, `/connectors/bundle` or `/named-agents/bundle`; each carries the element and its view, and none of the chat or the provider.

## While a list loads, and when it does not

The title is there at once: in each element, and in the chat's own Routines, Skills, Connectors and
Agents panels, which have Back beside it. Back works while the panel loads, and a late answer does not open
it again. Once the wait has taken 300 ms, a line with the [spinner](theming.md#the-spinner) says
"Loading routines..." (or skills, connectors or agents).

A list that fails, or has not come within 60 seconds, says "Routines could not be loaded." in an
alert, with **Try again** under it. Pressed, the button turns busy, keeps the focus and reads the
list again. In the chat, the same is said when the panel's own code could not be fetched, and Try
again fetches it. A browser may keep a failed file as failed until the page is loaded again, and the
button then fails again.

Words and looks are the host's to change:

| What | String | Part |
| --- | --- | --- |
| The loading line | `routinesLoading`, `skillsLoading`, `connectorsLoading`, `namedAgentsLoading` | `editor-loading`, and `spinner` in it |
| A list that failed | `routinesUnavailable`, `skillsUnavailable`, `connectorsUnavailable`, `namedAgentsUnavailable` | `routine-unavailable`, `skill-unavailable`, `connector-unavailable`, `named-agent-unavailable` |
| A panel's code, or a capabilities document, that failed | the same | `editor-unavailable` |
| The button | `tryAgain` | `editor-retry`, and `spinner` in it while busy |

## While something is saved

A button that writes is busy from the press to the answer: it has the [spinner](theming.md#the-spinner),
keeps the focus, and pressing it again does nothing. So are Create and Save, a routine's Pause, Resume
and Run now, a skill's Turn on and Turn off, a connector's Turn on, Turn off, Sign out, Remove and
Save, and a named agent's switch, Save, and Save limits and tools. A routine's Delete and a skill's Share say so in a line under their question instead.

One routine, skill, connector or named agent takes one write at a time. Its other buttons that write, or that ask
before they do, are off until the answer, so a skill cannot be saved while it is turned off or shared. Other rows are free.

A form that is being written takes no typing until the answer, since what was typed would go when the
form closes. Accepted, it gives way to the list. Refused, it says why, and is free again with
everything in it. A form opened while its routine or skill is being written waits too, and is then
drawn again with what was saved.

**A write has no time limit**, unlike a list. The server may still keep a write the page gave up on, and
sending it again could then do it twice. So the button stays busy until the server answers or the connection
fails, and a failed connection frees everything and says that it could not be saved. Meanwhile:

- Back and Cancel work, and so does closing the panel. The write goes on, and the events below still
  tell of it.
- Coming back does not free the button, in the same element: its row, and its form, are busy until the
  answer. The list is then read again. What was typed in a form for a *new* one is gone once it is left,
  and the next such form is empty and free.
- A refusal that comes once the view is open again is said in its status line, naming the routine, skill
  or connector. One that comes while the view is closed is not said.
- A connector's own screen, opened again meanwhile, holds its tool choices. An accepted write draws it
  again with what was saved.
- `reload()`, and another `user-key` on the chat, start afresh: a write from before them holds nothing,
  and its refusal is not said. Setting `strings` on an element is no such start: the list is drawn afresh,
  and what is being written stays busy.

| What | Attribute | Part |
| --- | --- | --- |
| A busy button | `aria-busy="true"`, `aria-disabled="true"` | its own, and `spinner` in it |
| A button that waits | `aria-disabled="true"` | its own |
| A held form, or a held field | `inert` | `editor-held` |

What is off is drawn at [`--ag-ui-disabled-opacity`](theming.md#disabled-controls).

## Keeping a list fresh

**`refresh()`**, on all four elements, reads the list
again and draws it in place: the scroll position, the focus and the status line stay. When the read
fails, the list on screen stays as it is. With a form, a connector's screen or an agent's page open, that screen stays
with everything typed in it, and the list is read on the way back.

It returns a promise that never rejects. It resolves:

- once the new list is drawn, or its read has failed;
- at once while a form, a connector's screen or an agent's page is open, so before the list is read;
- at once while the element shows no list: off the page, without a URL, or while the chat's
  capabilities document holds it shut or could not be read.

Calls in one task share one read. A call while a read is out reads again, and both promises resolve
with the newer list.

**`ag-ui-routines-change`**, **`ag-ui-skills-change`** and **`ag-ui-named-agents-change`** say that a
person's write was kept by the server. Each fires once for each write, bubbles, is composed and cannot be cancelled. Its `detail` is
`{ id, change }`, where `id` is the routine, the skill or the agent and `change` is one of these words. That of a named
agent also has the `agent` as the server answered it.

| Event | `change` |
| --- | --- |
| `ag-ui-routines-change` (`ROUTINES_CHANGE_EVENT`, `RoutinesChangeDetail`) | `created`, `edited`, `paused`, `resumed`, `deleted` |
| `ag-ui-skills-change` (`SKILLS_CHANGE_EVENT`, `SkillsChangeDetail`) | `created`, `edited`, `enabled`, `disabled`, `shared`, `unshared` |
| `ag-ui-named-agents-change` (`NAMED_AGENTS_CHANGE_EVENT`, `NamedAgentsChangeDetail`) | `created`, `edited`, `enabled`, `disabled`, `limited` |

A later version may add a word, so ignore one you do not know.

The chat fires the same events, from `<ag-ui-chat>`, for what a person writes in its own Routines,
Skills and Agents panels. One listener on the document hears both, so a list on the page can follow the chat's
panel:

```js
document.addEventListener("ag-ui-routines-change", (event) => {
  const list = document.querySelector("ag-ui-routines");
  // The element that fired it shows its own write already.
  if (event.target !== list) {
    void list.refresh();
  }
});
```

What fires nothing:

- a write that was refused, or whose answer did not arrive or could not be read;
- a read, `refresh()` and `reload()`, so calling `refresh()` from either event does not loop;
- **Run now**, which starts a run and leaves the routine as it was;
- anything done to a connector: there is no event for connectors;
- a skill or a connector that a run saved, which the chat forwards as `ag-ui-custom`
  (`ag_ui.skills_changed`, `ag_ui.connectors_changed`);
- a change made elsewhere, such as in another tab.

An answer can come after the person has moved on. The event still fires, even once the element has
loaded again or left the page (then only a listener on the element itself hears it). A form opened
since then stays as it is, and the list has the write on the way back. A refusal that comes after its
form was left, or after its row went off screen, is said in the view's status line and names the
routine or the skill: `routineRefusedElsewhere`, `skillRefusedElsewhere`, and
`newSkillRefusedElsewhere` for a new skill sent without a name. For a named agent it is
`namedAgentRefusedElsewhere`. While the form or the row is still on
screen, the refusal is worded as before. The connectors do the same: see
[A write answered late](connectors.md#a-write-answered-late).

**A row's button keeps the person's place.** After Pause or Resume, a skill's or a connector's Turn
on, or a connector's Sign out, the list is drawn in place: it stays where it is scrolled to, and focus
stays on that control, or goes to the row once the control is gone. A deleted routine leaves no
control to return to, so focus goes to the next row, to the one before when the last was deleted, and
to New routine when none is left. It moves only where it was on the deleted row or on nothing: focus
the person has put elsewhere meanwhile stays there.

## The routines element

`<ag-ui-routines>` reads **`data-routines-url`** (the server's `routines/` route). The
list, Pause or Resume, Run now and the form are the chat's [routines](skills.md#routines) view.

- **Make this a routine** is at the foot of the list while the bound chat has a prompt on
  screen, and follows that conversation as it moves on. **`makeRoutine()`** opens the form the
  same way. Bound to nothing, it is absent.
- **The form's time and timezone** take a child of the element with `slot="routine-time"` or
  `slot="routine-timezone"`, and its `data-routine-minute-step`, as on the chat: see
  [The time and timezone fields](skills.md#the-time-and-timezone-fields).
- **A last result** fires **`ag-ui-routines-open-thread`** (`ROUTINES_OPEN_THREAD_EVENT`,
  detail `{ threadId }`, bubbling, composed and cancelable). Unless a listener prevents it, a
  chat bound by `for` or the property switches to that thread, and a provider opens it on the
  agent on screen. Alone, the event is all there is. A routine the server sends with
  `canOpenThread: false` shows its last result as plain text, which fires nothing.
- **A write** fires `ag-ui-routines-change`: see [Keeping a list fresh](#keeping-a-list-fresh).
- **Strings** are `AgUiRoutinesStrings`, the chat's routines keys (`routines`, `newRoutine`,
  `makeRoutine`, `pause`, `resume`, `runNow` and the form's) plus `back`, "Back to the routines"
  by default, and `tryAgain`.

## The skills element

`<ag-ui-skills>` reads **`data-skill-editor-url`** (the server's `skills/editor/` route, from
0.83.0). The list, Turn on and the form, with [Share and Stop
sharing](skills.md#sharing-a-skill-and-taking-it-back), are the chat's [skill editor](skills.md#the-skill-editor).

- **Draft one with the agent** starts a new conversation in the bound chat and sends
  `/create-skill` there, so the one open in that chat gains nothing. (The chat's own editor panel
  drafts in the open conversation instead.) Bound to nothing, the button is absent. A second press does nothing
  until that draft ends. Leaving the draft ends it here too, once a browser tool it is running has returned.
- **Starting it is a New chat.** A run in flight in that chat stops, as New chat stops it; with
  [`data-detach-runs`](concepts.md#runs-that-outlive-their-connection) the page only lets go of the run and the server
  finishes it. Turns waiting in the queue and files picked but not sent are dropped. Text typed in the
  composer stays, and a conversation with no message leaves no row in the history. Drafting also moves the focus to the
  chat's composer, unless the chat is collapsed.
- **To do that step yourself**, listen for **`ag-ui-skill-draft`** (`SKILL_DRAFT_EVENT`, no detail,
  bubbling, composed and cancelable). It fires first, and `preventDefault()` means the element
  starts nothing and sends nothing:

  ```js
  document.addEventListener("ag-ui-skill-draft", (event) => {
    event.preventDefault();
    // In the open conversation, or go to the page your chat is on.
    void event.target.chat.sendMessage("/create-skill");
  });
  ```
- **The palette follows.** After each write, the element calls the bound chat's
  `refreshSkills()`. When a run in that chat sends `ag_ui.skills_changed`
  CUSTOM event, the list is read again, as `refresh()` reads it.
- **A write** fires `ag-ui-skills-change`: see [Keeping a list fresh](#keeping-a-list-fresh).
- **Skills the person may not change** are in the list where the server sends them, and open read only, with Copy as
  my own and its event `ag-ui-skill-copy`:
  [A skill you may use and not change](skills.md#a-skill-you-may-use-and-not-change).
- **`skills`**, only read, is the list as last read or written, in its order: the `{ id, name, managed? }` of each
  (`ListedSkill`), never its text. `managed` says [who manages it](contract/skill-editor.md#who-manages-a-row)
  (`Managed`), with the server's own keys in `managed.custom`. It is empty before the first answer, so wait for one:

  ```js
  const element = document.querySelector("ag-ui-skills");
  await element.refresh();
  const managed = element.skills.filter((skill) => skill.managed !== undefined);
  ```

  Each read gives a copy. The chat has no such property.
- **Strings** are `AgUiSkillsStrings`, the chat's skill editor keys (`skills`, `newSkill`,
  `noSkills`, `draftSkill`, `writeSkill`, `turnOn`, `turnOff` and the form's) plus `back`,
  "Back to the skills" by default, and `tryAgain`.

## The named agents element

`<ag-ui-named-agents>` reads **`data-named-agents-url`** (the server's `named-agents/` route), and
**`data-routines-url`** for the scheduled work on an agent's page; each is found as any editor's address is.
What it shows, its Ask it and its events are on [Named agents](named-agents.md).

- **Strings** are `AgUiNamedAgentsStrings`: the chat's `namedAgent` keys, the routines' words for a
  schedule, `back`, "Back to the agents" by default, and `tryAgain`.
