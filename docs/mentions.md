# Mentions

A person writing a message can name someone or something your server knows: `@` for a person, `#` for a
conversation, or any other character the server offers. The composer opens a menu over what the server finds,
and the message then tells the agent the id of what was chosen, not only its name.

```html
<ag-ui-chat endpoint="/agent/" data-mentions-url="/agent/mentions/"></ag-ui-chat>
```

Without `data-mentions-url`, or with it empty, there is no menu and no request, and the same where a
[capabilities document](contract/capabilities.md) does not name `mentions`. The server side is
[the mentions contract](contract/mentions.md); with django-ag-ui it is `AGUIServer(mentions=[...])`, from 0.114.0.

## The menu

The menu opens when a trigger character starts a word: at the start of the message, after a space or a line
break, or after an opening bracket. It searches as the person types, after a pause of 150 milliseconds, and a space
ends the search. So `a@b.com` and `# Heading` open nothing.

A trigger is one character that is no letter, digit, space or `/`, and an emoji can be one. It has to be a single
code point: an emoji with a skin tone or a variation selector, or one joined from several, is more than one, and
its entry is dropped.

An emoji picker may add a variation selector or a skin tone after the emoji it inserts. Right after a trigger,
that character is no part of the search, so the server is not sent it. A pick replaces it with the rest, and
the message holds the trigger as the server offers it.

| Key | With a row active |
| --- | --- |
| Up, Down | Move, going round at either end |
| Enter, Tab | Put the row's name in the message, and a space after it |
| Shift+Enter, Shift+Tab | A new line, and the control before the field, as without a menu |
| Escape | Close the menu, for this mention, until its trigger is deleted |

Each search also says which conversation is open, as [`thread`](contract/mentions.md#searching), once something has
been sent in it. A server can then leave that conversation out of what `#` offers. A `conversationStore` of your
own without `isUnsent` names a new conversation too, so a server must accept an id it does not know.

A click or a tap on a row chooses it. Focus stays in the message field throughout, which names the active row
to a screen reader (`aria-activedescendant`), and a key an input method is composing with is left to it.

- **While a search is out** the last rows stay, and none is active, so Enter sends the message.
- **Before the first answer** there are no rows yet, and Escape already dismisses the mention. It does not
  stop a run in progress. A search that is out for 300 milliseconds with no rows to keep is said in the menu, with the
  [spinner](theming.md#the-spinner) (the string `mentionsSearching`).
- **When focus leaves the field** the menu closes, and an answer that lands afterwards opens nothing.
- **With no match** the menu says so (the string `mentionsNone`), and closes if a host emptied that string.
- **When a search fails** the menu says so (the string `mentionsFailed`), and the next one is asked as the person
  types on.
- **A line in the menu that says one of these three** is no option: no key chooses it, so Enter sends the message and the
  arrows move the caret. A screen reader hears it from the chat's status region. Escape or a space closes it.
- **The `/` palette** and this menu look alike and are never open together.

## A chosen mention

What was chosen stands in the message as its trigger and its name, `@Ana Silva`, and is ordinary text. A space follows
it, so the person can type on:

- **Closing punctuation** typed right after that space replaces it: `@Ana Silva` and `?` give `@Ana Silva?`. That is a
  comma, a full stop, a question mark, a closing bracket and the like, in any script, and an apostrophe. A straight
  double quote is not one, as it may open a quotation, and neither is a character that is one of your triggers.
- **A space** typed right after it is that space, and not a second one.
- **A space that is there already** is used, with the caret put after it, and none is added. Neither that space nor one the
  person typed is ever replaced.
- **No space is added** in front of closing punctuation, or where a `maxlength` would leave no room for a mark after it.

The space is no part of the mention: it is not in the reference, and a message does not end in it. Backspace takes
out the space first. Backspace at the end of the name takes out all of the mention. Changed in any other way it is no
longer a mention, and is sent as the text it is.
On send, the message carries
[a reference](contract/mentions.md#the-reference-on-a-message) for each mention still in the text, and its
name is marked in the bubble.

Undo and redo (Cmd+Z, Ctrl+Z) work on both edits, as on typing:

- **Undoing a choice** gives back what was typed, `@ana`, with the caret after it, and the menu offers its rows again.
  The message carries no reference for it. Redoing the choice makes it a mention again, with its space.
- **Undoing a Backspace** brings the mention back whole: it is sent with its reference, and Backspace takes out all of
  it again. The exception is two people or things of the same name chosen in one message. The text does not say
  which of them came back, so it is plain text, to be chosen again.

A page that sets [`draft`](header-and-panel.md#driving-the-conversation-from-your-own-chrome) replaces the text, and the mentions chosen in the old text go with it.
Appending (`chat.draft += " today"`) keeps them. Either way, what was typed before can no longer be undone.
A mention dismissed with Escape follows the same rule: an append leaves it dismissed, and after other text the menu
can open for a trigger again as the person types. Text put in front of the dismissed mention counts as other text.
A page that sends a message itself passes its mentions to
[`sendMessage`](quickstart.md#mentions-in-a-message-you-send).

## A mention from your page

To help a person ask about something your page shows, put the mention in the message box for them:

```js
chat.mention({ id: "42", kind: "person", label: "Ana Silva" });
```

It puts `@Ana Silva` and a space after what is already typed, and the caret behind it. It sends nothing. The message
then carries the same reference that choosing it from the menu gives, as long as the text stands. `id` and `kind` are
your server's words for what it names, and the server still resolves the id as the run's user.

- It always writes `@`, needs no `data-mentions-url` and asks the server nothing.
- It opens a collapsed chat and closes a panel that is over the conversation, and focuses the message box.
- What the draft already mentions is not put in twice. A blank `label` does nothing.

It is what **Ask it** does in the [Agents panel](named-agents.md#ask-it).

## When the triggers are read

Once when the chat connects, and again on `reload()` and when `user-key` changes. Each read and each
search goes through the chat's own [`request()`](authentication.md), so it carries `headers`,
`getHeaders` and the credentials mode. `data-mentions-url` is a
[connect-time attribute](quickstart.md#when-each-attribute-is-read).

In an [`<ag-ui-agents>`](agents.md) the mounted entry's `mentions_url` sets the attribute, so each agent has its
own menu, or none.

## Styling and words

The menu is drawn with the `/` palette's parts and adds its own beside them: `mention-palette`,
`mention-item`, `mention-item-label`, `mention-item-desc`, and `mention-note` for the line that says a search is
out, found nothing or failed. See [the parts table](theming.md). Its own strings are [`mentionsSearching`, `mentionsNone`
and `mentionsFailed`](i18n.md); the menu's name is the trigger's `label`, which the server sends.
