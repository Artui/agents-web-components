# Named agents

People can make an agent of their own, give it a name such as "Weekly report", tell it how to work, and ask it
by that name. The Agents panel is where they find these agents, ask one, and create or change one. It is
drawn in two places: inside `<ag-ui-chat>`, and as `<ag-ui-named-agents>` on a page of your own. Both are the
same view, and neither is there until your page, or the directory of `<ag-ui-agents>`, gives its address.

**It needs a server** that serves the [named agents contract](contract/named-agents.md): django-ag-ui 0.152.0 or
later, or any other server that does. The server holds every rule and every agent. The panel shows what it
sends.

An agent here is one that a person made and named. The agents that
[`<ag-ui-agents>`](agents.md#several-agents-under-one-provider) switches between are the ones a developer set up
in code: [the two side by side](contract/named-agents.md#not-the-agents-directory).

## Turn it on

**In the chat**, give it the address:

```html
<ag-ui-chat endpoint="/agent/" data-named-agents-url="/agent/named-agents/"
  data-routines-url="/agent/routines/"></ag-ui-chat>
```

The header's [More menu](header-and-panel.md#the-header-row-and-its-more-menu) then has an **Agents** row, which
opens the panel in place of the conversation. `openNamedAgents()` opens it too, and `openNamedAgents(id)` opens
it on that agent's page. `closeNamedAgents()` goes back to the conversation. `data-routines-url` is optional:
with it, an agent's page shows its [scheduled work](#scheduled-work). Both attributes are read [when the chat
connects](quickstart.md#when-each-attribute-is-read).

**On a page of your own**, use the element:

```html
<ag-ui-named-agents data-named-agents-url="/agent/named-agents/"></ag-ui-named-agents>

<script type="module">
  import { defineNamedAgents } from "@artooi/agents-web-components/named-agents";
  defineNamedAgents();
</script>
```

It works alone with its address, or beside a chat: `for` names the chat's `id`, and the element then uses the
chat's address and its requests. It follows the rules that [every editor element](editors.md) follows, such as
how it binds, sends its CSRF header, and is styled. A page without a build step loads
`@artooi/agents-web-components/named-agents/bundle`.

To have the chat's Agents row open your element instead of the panel, set
[`data-editors="external"`](editors.md) on the chat.

**Under `<ag-ui-agents>`** there is nothing to set. Each entry of the directory may send its own
`named_agents_url`, and the panel then shows the named agents of the agent on screen. So the panel may appear
because your server began to send that key. To leave the row out, set
[`data-hidden-controls="named-agents"`](header-and-panel.md#leaving-controls-out-of-the-header) on the chat.

With `data-capabilities-url`, the panel is there only if the server's [capabilities
document](contract/capabilities.md) names `named-agents`.

## What a person sees

**The list** has every named agent the person may see, in the server's order: its name, whether it is On, Off or
Paused, what it is for, and why it was paused. From ten agents on there is a search box, which looks in the
names and in what they are for. **Ask it** is on each agent that is on and that the person may ask. A **+** in
the bar makes a new one, for a person who may.

**An agent's page** opens from its row. From the top:

1. On, Off or Paused, with the reason, and a switch for a person who may turn it on and off.
2. **Name**, **What it is for** and **How it should work**. They are fields for a person who may change them, and
   text for everyone else.
3. [**Scheduled work**](#scheduled-work).
4. [**Limits**](#limits), and the tools it **may use on its own**.
5. **Answers for it**: [who answers for the agent](#answering-for-an-agent).
6. Its handle, the fixed name the server knows it by.

**New agent** asks for the three texts. The server makes the handle, and says what else the agent starts with.

There is no way to delete an agent here. A person turns it off.

### Who may do what

The server says what each person may do, and the panel draws only that:

| The server sends | The person may |
| --- | --- |
| `canMention: true` on an agent | ask it, while it is on |
| `canWrite: true` on an agent | change its texts, and turn it on and off |
| `canSetLimits: true` on an agent | set its limits, and choose the tools it may use on its own |
| `canCreate: true` on the list | make a new one |

Without any of them a person reads. **Everyone who sees an agent can read how it should work**, and the field
says so to the person who writes it.

The server checks each change again. One it refuses is shown in the server's words, under the field at fault
where it names one, and what was typed stays. The texts and the limits are saved apart, so saving one keeps what
was typed in the other.

### Scheduled work

The [routines](skills.md#routines) that run as the agent are listed on its page, each with its name, when it
runs, and Paused if it is. They come from the routines address: the chat's `data-routines-url`, or the element's
own, else that of the chat or provider it is bound to. Without that address, or where the chat's capabilities
document does not name `routines`, the section is not there.

It lists only the routines this person may see, and says "None that you can see." when there is none. Nothing is
changed here: a routine is edited in the routines panel.

### Limits

An agent may have a most it can spend in one run, and a most in one day. Amounts are in US dollars, an empty
field is no limit, and a day starts at midnight UTC. They hold whoever asked for the run. **Save limits**
saves them, as Enter in an amount does.

**May use on its own** are the tools it may use in work that nobody asked for, such as its scheduled work. A
tool marked "Asks a person each time" still waits for a person. One marked "No longer offered" is a tool the
agent has and the server has stopped offering: it stays until somebody unticks it.

A person who may change the agent but not its limits reads them. To anyone else the server does not send the
amounts, and the page has no Limits.

### Answering for an agent

An agent works only while somebody answers for it. The code and the contract call that person its **steward**;
the page says "Answers for it".

When a person turns on an agent that nobody answers for, the page shows the server's words and asks: "Weekly
report works only while somebody answers for it. Will you?" **I will answer for it** turns it on, with that
person as its steward. **Cancel** leaves it off. If the server says that this person may not answer for it, the
page shows that and does not ask again.

## Ask it

**Ask it** closes the panel and puts `@Weekly report` in the message box, after what is already typed there. It
sends nothing: the person writes the rest and sends it. The message then carries the agent in
`metadata.mentions`, with the `kind` `agent` and the agent's handle as `id`, as [a chosen
mention](mentions.md#a-chosen-mention) does. It needs no `data-mentions-url`.

On an agent's page, Ask it is off while a text or a limit is not saved, since it closes the page, and a line
above it says: "Save your changes first, or Ask it will lose them." Saving, or typing the old value back,
turns it on again.

On `<ag-ui-named-agents>` the mention goes to the chat the element is bound to. Bound to no chat, it only fires
the event below.

**To open a chat of your own instead**, cancel `ag-ui-named-agent-ask`. Nothing else then happens, and the panel
stays as it is:

```js
document.addEventListener("ag-ui-named-agent-ask", (event) => {
  event.preventDefault();
  const { handle } = event.detail.agent;
  location.assign(`/agents/${encodeURIComponent(handle)}/`);
});
```

Your page can put such a mention in the message box itself, with
[`chat.mention()`](mentions.md#a-mention-from-your-page).

## A mark or picture of your own

Each agent has a place for a mark of yours, such as a team's letter or a picture: the slot
`named-agent-mark-<id>`, on its row and at the top of its page. Without a child in it, it takes no room.

The list tells your page which agents there are. `ag-ui-named-agents-list` fires each time it is read, on the
element that draws it, so fill the slots from there:

```js
document.addEventListener("ag-ui-named-agents-list", ({ target, detail }) => {
  for (const old of target.querySelectorAll('[slot^="named-agent-mark-"]')) {
    old.remove();
  }
  for (const agent of detail.agents) {
    const mark = document.createElement("img");
    mark.slot = `named-agent-mark-${agent.id}`;
    mark.src = `/agent-pictures/${encodeURIComponent(agent.id)}.png`;
    mark.alt = "";
    mark.width = mark.height = 24;
    target.append(mark);
  }
});
```

**Keys of the server's own**, such as `acme_team` for the team an agent belongs to, reach your page as they were
sent, in the `agent` or `agents` of all three events below. The panel draws none of them and sends none back.
Put an underscore in the name, as [the contract asks](contract/named-agents.md#keys-of-your-own).

## Events

All three are fired by `<ag-ui-chat>` for its own panel, and by `<ag-ui-named-agents>`. They bubble, so one
listener on the document hears both.

| Event | When | `detail` |
| --- | --- | --- |
| `ag-ui-named-agents-list` | The list was read | `{ agents }` |
| `ag-ui-named-agents-change` | The server kept a person's change | `{ id, change, agent }` |
| `ag-ui-named-agent-ask` | Ask it was pressed; cancelable | `{ agent }` |

`change` is `created`, `edited` (the texts), `enabled`, `disabled` or `limited` (the limits). Ignore a word you
do not know, since a later version may add one. To show a change made elsewhere, call the element's
[`refresh()`](editors.md#keeping-a-list-fresh).

## Words and looks

**Words.** The strings start with `namedAgent` ([every key](i18n.md#every-key)), in the chat's `strings` and in
the element's. To word a refusal yourself, add a string for its `code`:

```js
chat.strings = {
  namedAgents: "Assistants",
  "namedAgentRefused:name_too_long": "Keep the name under {limit} characters.",
};
```

**Looks.** The parts start with `named-agent-`, beside those all editors share: [every
part](theming.md#parts-and-slots). The glyphs of the row and of the + are the slots `icon-named-agents` and
`icon-new-named-agent`.
