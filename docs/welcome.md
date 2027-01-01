# Welcoming a new person

A person who opens the chat for the first time sees an empty panel. With `data-welcome` they see what the agent does,
in words that are ready before any model is asked. It is off without the attribute, and has two forms:

| `data-welcome` | What the person sees | When it suits |
| --- | --- | --- |
| `card` | A card in the empty conversation. It leaves with the first message. | The words are an introduction: read once, then in the way. |
| `message` | A message at the top of every conversation, marked Ready-made. It stays. | The words invite an answer, such as a question or a numbered choice, or should be there to read again. |

Both say the same things to the same people. What only the message does is under [The message](#the-message). Any other
value draws nothing and logs a console warning.

```html
<ag-ui-chat
  endpoint="/agent/"
  data-threads-url="/agent/threads/"
  user-name="Ada"
  data-welcome="card"
  data-welcome-text="I find orders, explain what happened to them and draft replies."
  data-starters='["Which orders are late?", "Summarise today"]'
></ag-ui-chat>
```

## What the card says

The message says the same.

| Line | Who sees it | Where it comes from |
| --- | --- | --- |
| Hello | everyone | `user-name`, in the strings `greeting` and `greetingNoName`. Left out of the card where the [greeting](theming.md#the-greeting-on-an-empty-page) already says it. |
| One sentence on what the agent does | everyone | `data-welcome-text`, else `identity.description` of the [capabilities document](contract/capabilities.md), else no line. |
| What to know about this chat | a new person | `data-welcome-facts`, else the lines below. |

Your starters (`data-starters`) stay under the card. The card is in the empty conversation only: it leaves with the
first message, is never stored, and the model is not told of it.

The chat's own lines are about its controls, and a control this chat does not have gets no line:

- **The page**: the agent is told which page the person is on, and how to turn that off. Only where the
  [place chip](host-seams.md#where-the-user-is-the-place-chip) is on show.
- **Approvals**: a card in the chat asks when a step needs an OK. Not where `approvalRenderer` or
  `confirmationRenderer` is set, since your page then asks in its own way. Set those before the chat is in the page.
- **Stop**: it ends an answer and undoes nothing. Every chat has it.

They do not say that the agent asks before it changes anything. The chat cannot know that, so if it is true of your
agent, say it yourself:

```html
<ag-ui-chat data-welcome="card" data-welcome-facts='["I ask before I send anything to a customer."]'></ag-ui-chat>
```

`data-welcome-facts` is a JSON list and replaces all of the chat's lines; `[]` leaves them out. Anything that is not a
list is ignored, and JSON that cannot be read is reported on the console. Every line is drawn as text, never as markup.
To translate or reword the chat's lines instead, use the strings `welcomePlace`, `welcomeApproval` and `welcomeStop`:
[Internationalization](i18n.md).

## Who is new

A person is new while the conversation on screen is the only one they have. Conversations that a routine started, and
those that another conversation started, do not count. Somebody who deletes all their conversations is new again.

To decide it yourself, set `data-newcomer="true"` or `data-newcomer="false"`. The chat then does not ask for the list,
except with `data-welcome="message"` when a saved conversation opens, to learn who started it.

**Without a list on the server, set `data-newcomer`.** With no `data-threads-url` the chat knows only the
conversations of this browser tab, so everybody is new in every new tab.

## When it is drawn

With `data-welcome` the chat asks for the conversation list once an empty conversation is on view, so a collapsed chat
asks when it is opened. Until the answer is there, the empty state (greeting, card and starters) is not shown. This
lasts half a second at most, and a list that answers later, fails or cannot be read gives the card without the facts.

Nothing is drawn again after that, so the page does not move under the person. Your page can still change the card: all
four attributes and `user-name` are live. A change made while the chat is collapsed or its conversation has
messages is drawn when an empty conversation is next on view, and `ag-ui-welcome` and `welcomeShown` keep saying what
the person was told until then. The message is always on view in an open chat, so there a change is drawn at once, and
the next run is told the new words. If your page gets its credentials late, call `reload()`, which decides again.

### In a panel as tall as its content

An `embedded` chat that nothing limits is as tall as what it holds. It grows once when the card is drawn, and the full
card makes it much taller, most of all in a narrow column. In a low window the person then has to scroll your page to
reach the message box. Two things help:

- **Give the panel a height.** Put it in a box that has one, or set `--ag-ui-height`. A `height` on the element itself
  does not do it. The message box then stays in view and the card scrolls behind it, starting at its first line. The
  other placements have a height already.
- **Say less.** One short line in `data-welcome-facts`, or `[]`, makes the card clearly shorter.

```css
.assistant-pane { height: 480px; } /* the box around the chat */
ag-ui-chat { --ag-ui-height: 480px; } /* or this, without a box */
```

## The message

```html
<ag-ui-chat
  endpoint="/agent/"
  data-threads-url="/agent/threads/"
  data-welcome="message"
  data-welcome-text="I can find an order, or draft a reply to a customer. Which one?"
></ag-ui-chat>
```

It is the first thing in the conversation, above the starters and later above the replies. It is there again after a
reload, in a second tab and in every conversation the person opens. It looks like an answer, with two differences: the
mark `Ready-made` over its words, which a screen reader reads first, and no Copy, Retry or rating.

- **It is drawn, not stored.** Your server never receives it as a message, it is in no export, and no conversation is
  listed before the person writes. An older conversation therefore shows today's words, not the ones it began with.
- **Not in a conversation that a routine or another conversation started.** The person did not open that one. The chat
  learns it from the list, so a list that fails, or takes longer than half a second, gives the short message there too.
- **It says hello itself.** The centred [greeting](theming.md#the-greeting-on-an-empty-page) of a page is off with this
  form, and the message box is at the foot from the start.
- **Its link to [How this works](#how-this-works)** is on the full message only, the one a new person sees.
- **`slot="empty"` does not replace it.** That slot takes the place of the starters, under the message.

### What the model is told

The person may answer the message, so each run is told of it while it is on view. It goes as an entry of the run's
`context`, never as a message:

```json
{
  "description": "Ready-made text shown above this chat, written by the site and not by you. The user may be answering it.",
  "value": "Hello there\nI can find an order, or draft a reply to a customer. Which one?"
}
```

The `value` is what the message says on screen at that moment, your own words in `slot="welcome"` included. One thing
differs: the hello is the one without a name, since `user-name` is never sent. A name you write into the slot yourself
is sent with the rest. Keep the words short, because every turn carries them.

**Your server has to pass the context on.** django-ag-ui does, unless its `CLIENT_CONTEXT` setting is off. Without it
the model does not know what "the second one" is.

To say it in your own way, or not at all, set `getWelcomeContext`. It is given the entry and returns the one to send, or
`null` for none:

```js
chat.getWelcomeContext = ({ value }) => ({ description: "Our opening message to the customer", value });
```

## How this works

Nobody has to remember the first screen. While `data-welcome` is set, the header's
[More menu](header-and-panel.md#the-header-row-and-its-more-menu) has an item **How this works**, and the card and the
full message end with a link of the same name. Both open a panel in place of the conversation, for every person:

1. What a new person is told, by the same rules: your `data-welcome-facts`, else the lines about this chat's controls.
   An empty list leaves them out here too, unless the panel would then have nothing to say.
2. A line for each of these that the chat has, with an **Open** button. What it does not have gets no line.

| Line | When the chat has it | What Open does |
| --- | --- | --- |
| Skills | `data-skill-editor-url`, or a skill to pick under `data-slash-commands` | Opens the [skill editor](skills.md#the-skill-editor), else the `/` palette |
| Routines | `data-routines-url` | Opens the [routines](skills.md#routines) |
| Widgets | `data-widgets-url` | Goes to the page `data-widgets-page` names. Without that attribute the line has no button |
| Connectors | `data-connectors-url` | Opens the [connectors](connectors.md) |

With `data-capabilities-url`, a line is there only for what the server's document declares. Under
`data-editors="external"`, Open asks your page for the editor, as the header's buttons do.

**`data-widgets-page`** is the address of your page with the [saved widgets](widget.md), because the chat has no list of
them itself. It is an `http:` or `https:` address or one of your page's own
scheme, such as `capacitor:`, and may be relative; with any other the line has no button.
The button is a link that opens in the same tab. A plain click on it fires
[`ag-ui-link`](messages.md#links-in-an-answer) first, with a `messageId` of `null`, so a single-page app can route it.

**A line of your own** goes in `slot="how-it-works"`, at the foot of the panel:

```html
<ag-ui-chat endpoint="/agent/" data-welcome="card" data-widgets-url="/agent/widgets/" data-widgets-page="/dashboard/">
  <p slot="how-it-works">Questions about an order? <a href="/help/">Ask the order desk</a>.</p>
</ag-ui-chat>
```

**Help of your own instead.** The item and the link first fire `ag-ui-how-it-works`. Cancel it and the chat opens
nothing:

```js
chat.addEventListener("ag-ui-how-it-works", (event) => {
  event.preventDefault();
  window.open("/help/agent/");
});
```

`chat.openHowItWorks()` opens the panel from your own button, and does not fire the event.

**Leaving it out.** `data-hidden-controls="how-it-works"` takes the item out of the menu. The link is a part, so
`ag-ui-chat::part(welcome-how) { display: none }` takes it off the card and the message.

The words are strings: `howItWorks` is the item, the link and the title, and the lines are `howItWorksSkills`,
`howItWorksRoutines`, `howItWorksWidgets` and `howItWorksConnectors`. The parts are `how-rows`, `how-row`, `how-words`,
`how-name`, `how-text` and `how-open`, and the facts have the parts they have in the welcome.

## Your own words, and your own look

- **`slot="welcome"`** replaces the words, for every person. The card or the message around them, the starters under it
  and the timing stay, and so do the message's mark and the link to How this works. `slot="empty"` replaces the card as it replaces the starters:
  none is drawn, and nothing is asked for it.
- **Parts**: `welcome` (the card) or `welcome-message` (the message, beside the parts every answer has), each with
  `welcome-newcomer` beside it for a new person. In both, `welcome-hello`, `welcome-text`, `welcome-facts` (the list) and
  `welcome-fact` (each line). `welcome-mark` is the message's mark, and the string `welcomeMark` its words. `welcome-how` is the link to
  [How this works](#how-this-works).

```html
<ag-ui-chat endpoint="/agent/" data-welcome="card">
  <p slot="welcome">I am the order desk. <a href="/help/">How I work</a></p>
</ag-ui-chat>
```

## Knowing what was shown

`ag-ui-welcome` fires once for each empty conversation, when its welcome is shown, with
`{ form: "card" | "message", newcomer: boolean }`. It fires again if your page then changes `data-newcomer`, and not when
a saved conversation is opened with the message above it. For a page that listens later, `chat.welcomeShown` holds the
same object, or `null` while there is none.

```js
chat.addEventListener("ag-ui-welcome", ({ detail }) => {
  analytics.track("chat welcome", { newcomer: detail.newcomer });
});
```

The event says what the person was told, and not that a card was drawn. On a page that shows the greeting, a card with
only hello to say is not drawn, and the event still fires: the greeting said it.
