# Welcoming a new person

A person who opens the chat for the first time sees an empty panel. With `data-welcome="card"` they see a card that
says what the agent does, in words that are ready before any model is asked. It is off without the attribute.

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

`card` is the only form there is. `message`, or any other value, draws nothing and logs a console warning.

## What the card says

| Line | Who sees it | Where it comes from |
| --- | --- | --- |
| Hello | everyone | `user-name`, in the strings `greeting` and `greetingNoName`. Left out where the [greeting](theming.md#the-greeting-on-an-empty-page) already says it. |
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

To decide it yourself, set `data-newcomer="true"` or `data-newcomer="false"`. The chat then does not ask for the list.

**Without a list on the server, set `data-newcomer`.** With no `data-threads-url` the chat knows only the
conversations of this browser tab, so everybody is new in every new tab.

## When it is drawn

With `data-welcome` the chat asks for the conversation list once an empty conversation is on view, so a collapsed chat
asks when it is opened. Until the answer is there, the empty state (greeting, card and starters) is not shown. This
lasts half a second at most, and a list that answers later, fails or cannot be read gives the card without the facts.

Nothing is drawn again after that, so the page does not move under the person. Your page can still change the card: all
four attributes, `user-name` and `strings` are live. A change made while the chat is collapsed or its conversation has
messages is drawn when an empty conversation is next on view, and `ag-ui-welcome` and `welcomeShown` keep saying what
the person was told until then. If your page gets its credentials late, call `reload()`, which decides again.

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

## Your own words, and your own look

- **`slot="welcome"`** replaces everything inside the card, for every person. The card, the starters under it and the
  timing stay. `slot="empty"` replaces the card as it replaces the starters: none is drawn, and nothing is asked for it.
- **Parts**: `welcome` (the card, with `welcome-newcomer` beside it for a new person), `welcome-hello`, `welcome-text`,
  `welcome-facts` (the list) and `welcome-fact` (each line).

```html
<ag-ui-chat endpoint="/agent/" data-welcome="card">
  <p slot="welcome">I am the order desk. <a href="/help/">How I work</a></p>
</ag-ui-chat>
```

## Knowing what was shown

`ag-ui-welcome` fires once for each empty conversation, when its welcome is shown, with
`{ form: "card", newcomer: boolean }`. It fires again if your page then changes `data-newcomer`. For a page that listens
later, `chat.welcomeShown` holds the same object, or `null` while there is none.

```js
chat.addEventListener("ag-ui-welcome", ({ detail }) => {
  analytics.track("chat welcome", { newcomer: detail.newcomer });
});
```

The event says what the person was told, and not that a card was drawn. On a page that shows the greeting, a card with
only hello to say is not drawn, and the event still fires: the greeting said it.
