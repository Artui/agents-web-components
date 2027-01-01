# One-click answers

`<ag-ui-answer>` puts an "Explain" button beside one thing in your page: an event, an
invoice, a failed job. A click asks a conforming server's **answers mount** for the answer about
that subject, and draws it. It needs a server that serves
`answers/<skill>/events/`, the route the element follows a running answer through. The user never types a prompt: the server owns the
prompt, the tools and the context, and the element only names a skill and a subject id.

```html
<ag-ui-answer src="/answers/" skill="explain-event" subject="42" version="2026-11-30T10:00Z">
  Explain
</ag-ui-answer>
<script type="module">
  import { defineAnswer } from "@artooi/agents-web-components/answer";
  defineAnswer();
</script>
```

The server half is an answers mount at the path `src` names; the [django-ag-ui profile](contract/django-ag-ui-profile.md) says how django-ag-ui serves it. On an older
mount a stored or new answer still draws, but a running one shows the failure, since
those releases have no `answers/<skill>/events/`.

## Attributes

| Attribute | What it is |
| --- | --- |
| `src` | The answers mount, such as `/answers/`. The element asks `<src>answers/<skill>/` and follows `<src>answers/<skill>/events/`. |
| `skill` | The answer skill's name, as the server's `AnswerSkill` names it. |
| `subject` | The subject's id. The server resolves it, and answers 404 for one the caller may not see. |
| `version` | Your subject's version. **Never sent**: a change resets the answer shown (see below). |
| `data-answer-note` | A note drawn under the finished answer, such as where it was answered from. Unset draws none. See [Your own content](#your-own-content). |
| `data-cancel-on-stop` | Stop also asks the server to cancel the run, for a mount whose runs outlive their request. Unset, or `false`, sends nothing. See [Cancelling the run too](#cancelling-the-run-too). |
| `data-message-actions` | A comma list of `copy` and `feedback`: the copy and rating row under a finished or stopped answer. Unset draws none. See [Copy and rating](#copy-and-rating). |
| `data-stall-seconds` | Fail an answer whose stream sends no event for this many seconds; heartbeat comments do not count. Unset, or not a positive number, watches nothing. See [A run that goes quiet](#a-run-that-goes-quiet). |

A change to `src`, `skill`, `subject` or `version` resets the element: it drops the answer
shown, cancels any request in flight, and keeps `open`, the property and the attribute alike.
An open element then GETs the new answer, and never POSTs: a `404` shows the `empty` state
with its generate control. A closed element stays closed and sends nothing, and the next open
asks. Setting an attribute to the value it already has changes nothing.

## What a click does

It opens on a click or a keyboard activation of its button (Enter or Space), **never on
hover**: a miss starts a run the server pays for, so a stray mouseover must not.

1. **`GET answers/<skill>/?subject=<id>`.** A stored answer (`200`, `status: "done"`) is
   drawn at once, with no POST.
2. **A `404` POSTs `{"subject": "<id>"}`** and draws the run's AG-UI stream as it arrives.
   Exactly one POST goes, however often the button is pressed while it runs.
3. **A running answer** (`200`, `status: "running"`, or a POST's `409`) is followed through
   its run log, `answers/<skill>/events/?subject=<id>&after=0`, and its final text drawn.
   The route serves both a per-principal answer and a shared one, under the same gate as
   the `GET`; the element never asks `threads/<id>/events/`, which never serves a shared
   answer.
4. **Regenerate POSTs `{"subject": "<id>", "regenerate": true}`**, which the server answers
   by running it again. From django-ag-ui 0.104.0 the stored answer is kept until the new run
   completes; before it, the stored answer was deleted first. See
   [A regenerate that fails](#a-regenerate-that-fails).

## Stopping an answer

While an answer is written, a **Stop** control (the `stop` part) shows under it, and
`stop()` does the same from code. Stopping aborts the element's request, keeps the text drawn
so far, and puts the element in the `stopped` state: the status reads "Stopped.", and
Regenerate is offered. `stop()` does nothing in any other state, a GET in flight included.

By default nothing is sent to the server. A mount that ties the run to its request ends the run
when the request goes. On one whose runs outlive their request, the run carries on, is paid for,
and may store its answer. So Regenerate right after a stop may meet that run still going: the
server answers `409`, and the element follows the run it started and draws its answer, which is
the same answer, not a new one.
Regenerate after that run has finished writes a new one. A reader who may not regenerate
(`can_regenerate: false`) gets the generate control instead, which POSTs `{"subject": "<id>"}`
and so draws the stopped run's answer once it is stored.

### Cancelling the run too

Set `data-cancel-on-stop` when the mount lets a run outlive its request (django-ag-ui's
`AnswersServer(detach=True)`, 0.141.0 and later). The element cannot tell by itself, since the mount does
not say so.

```html
<ag-ui-answer src="/answers/" skill="explain-event" subject="42" data-cancel-on-stop>
</ag-ui-answer>
```

Stop then draws `stopped` as before and sends one `POST answers/<skill>/cancel/` with
`{"subject": "<id>"}`, under the headers, CSRF token and credentials of the answer's own POST. The
attribute is read at each stop.

- **Only a stop cancels**: the control or `stop()`, also for a run the element follows, such as one another
  tab started. Removing the element, closing the panel or changing its subject does not, and none of them
  takes back a cancel already on its way.
- **A cancel that is refused or fails shows nothing.** The element stays `stopped`, and the run goes on to
  its own end. A server refuses a reader who may not cancel a shared answer (`403`), and has nothing to
  cancel when no run is in progress (`404`), which a stop pressed before the run has started can also meet.
- **An accepted cancel does not promise that nothing is stored.** On django-ag-ui the run acts on it within
  about ten seconds, and then a previous answer stays. A run that completes first still stores its answer,
  and the next open or Regenerate may find it.
- **Asking again waits for the cancel's answer**, for 60 seconds at most, because the server cancels
  whichever run it finds for the subject. Regenerate in the seconds after that meets the run being
  cancelled: the server answers `409`, the element follows that run, and when it ends unfinished the answer
  fails, with Try again or Regenerate to write a new one. Where that run stored its answer first, it is shown.
- **A run cancelled elsewhere fails the answer** in an element that follows it, in another tab or browser
  ([A run that was cancelled or timed out](#a-run-that-was-cancelled-or-timed-out)).

## A run that was cancelled or timed out

django-ag-ui 0.151.0 and later end the stream of a run that was cancelled, or that passed the server's run
timeout, with a `RUN_FINISHED` whose `outcome` is `{"type": "cancelled"}`. The server stores none of its text,
so the element does not show it as the answer. Once the response has closed, it fails as on a `RUN_ERROR`:
the `failed` state and `ag-ui-answer-error`, or for a regenerate, the answer the server kept
([A regenerate that fails](#a-regenerate-that-fails)). This holds for the element's own POST as for a run it
follows, such as one cancelled in another tab.

**Known limit: on django-ag-ui 0.150.0 and older such a run looks finished.** That stream ends as a whole
one does, so the element shows the text it got as the answer, and the next open shows what the server has
stored. A run the element itself asked to cancel is checked against the stored answer there too.

## A run that goes quiet

A stream that closes before its run finished, or is cut, fails at once. A run that dies while
its connection stays open does not close anything: django-ag-ui keeps a quiet stream alive with
`: django-ag-ui heartbeat` comments (every `heartbeat_seconds`, 15 by default), and a server
that hangs mid-run may hold the connection open with nothing at all. Without a limit the
element shows "Writing the answer..." for as long as the connection lasts.

`data-stall-seconds` sets that limit. When a stream (a POST's, a regenerate's or a followed
run's) sends no AG-UI event for that many seconds, the element closes it and fails, as on any
other broken stream: the `failed` state and `ag-ui-answer-error`, or for a regenerate, the
answer the server kept (below). Only an event counts; comments, the heartbeat among them, do
not restart the count. The limit runs from the moment the stream opens, and each event starts it
over.

```html
<ag-ui-answer src="/answers/" skill="explain-event" subject="42" data-stall-seconds="60">
</ag-ui-answer>
```

It is off by default. Choose a limit longer than the longest quiet stretch of a healthy run: a
tool call the server runs between two events sends only heartbeats while it works, and a limit
shorter than that fails answers that would have finished. The attribute is read when each
stream opens, so a change applies to the next one. `stop()` and a reset end the watch with the
request.

## Trying a failed answer again

Under "Could not load the answer." stands **Try again** (the `retry` part). It repeats the request that failed
and nothing more: a GET that failed is a GET again, a POST that failed is the same POST. So an answer opened
from code still starts no run by itself: where the GET then answers `404`, the element shows its generate
control. One press sends one request, since the button goes as the request leaves. A regenerate whose stored
answer is still shown has Regenerate instead.

## A regenerate that fails

When a regenerate fails (a refusal, a cut or quiet stream, a cancelled run, or a `RUN_ERROR`), the element
GETs the answer again. From django-ag-ui 0.104.0 the server keeps the stored answer until a
regenerate completes, so the GET returns it, and the element draws it again in the `failed`
state, with the status "Could not regenerate the answer." (`strings.regenerateFailed`), the
answer's copy and rating row and footer, and Regenerate offered where the body's
`can_regenerate` allows it, which POSTs `regenerate: true` again. `ag-ui-answer-error` fires
once the GET has answered, so its detail carries the kept answer's fields.

Against an older server the stored answer was deleted before the regenerate ran, so the GET
answers `404` and the body stays empty under "Could not load the answer.", as it did before.
A GET that finds the run still going, or that fails, leaves the same. A stopped regenerate is
not a failed one: it keeps its partial text in the `stopped` state and asks for nothing. Closing
and opening the panel again GETs the stored answer and shows it as `done`.

## Shared answers and Regenerate

A skill the server shares (`AnswerSkill(shared_subject=...)`) keeps one answer per subject
and version for every reader `subject` admits, and the element reads it like any other. Every
JSON body carries `can_regenerate`: when it is `false` the Regenerate button is hidden, and
when it is `true` or absent (a `409` carries none) it shows. A shared skill without a
`can_regenerate` predicate says `false` to everyone.

A reader whose own click writes a fresh shared answer reads no body before the stream, so
Regenerate shows when the stream finishes, and hides once the element has read the stored
answer ([After a stream](#after-a-stream)) and that body says `can_regenerate: false`. A press
before then, or where that read fails, is answered by the server with `403`, and the element
GETs the stored answer again and draws it in the failed state, where that body's
`can_regenerate: false` hides Regenerate
([A regenerate that fails](#a-regenerate-that-fails)). The bodies' `degraded` flag (a run whose tool
call failed) is not drawn. A page that wants a note reads the element's `degraded` property, which
holds the latest body's flag: after a fresh or regenerated stream it is `false` until the element has
read the stored answer ([After a stream](#after-a-stream)).

The element sends no tools, messages, state or context, and no `RunAgentInput`: the mount
serves no free-form endpoint, and the server builds every run itself. A stream that ends
before its run finished, a run that errors or ends as cancelled, or, under `data-stall-seconds`,
one that goes quiet, shows the failure rather than half an answer; closing and opening again asks once more.

The answer is markdown drawn by the chat's own renderer, which sanitises it: scripts, event
handlers and images never reach the page.

## Opening from code

`open` is a property and an attribute, reflected both ways as `<details>` does: a click
sets the attribute, and setting either opens or closes the panel. **An open from code only
ever GETs.** It draws a stored answer, follows a running one, and on a `404` shows the
`empty` state ("No answer yet.") with a generate control, never a POST: a page that writes
`<ag-ui-answer open>` into a list of a hundred rows starts no run. The user's click on the
generate control, or on the trigger after closing, writes the answer as a click always has.

```html
<ag-ui-answer open src="/answers/" skill="explain-event" subject="42"></ag-ui-answer>
```

The attribute may come before `src` in the markup, and the element may be defined before or
after the markup is parsed: it reads `open` once it is connected, so the GET goes to the
right URL once. A change of `src`, `skill`, `subject` or `version` keeps `open`, so
`el.open = true; el.subject = "43"` and the reverse order both end open, with one GET for
subject 43; the GET the first order started for the old subject is cancelled before it is sent.

**`generate()`** is how code writes an answer. It POSTs `{"subject": "<id>"}`, the request a
click sends on a `404`, and opens the panel. On an answer already shown it regenerates
(`{"subject": "<id>", "regenerate": true}`) where `canRegenerate` is true, and does nothing
where it is false. It does nothing while a POST or a followed run is in flight, so it never
starts a second run; called while an open's GET is in flight, it takes over with its POST.
The server answers a POST for a stored answer with that answer, so a call never pays twice.

```js
const answer = document.querySelector("ag-ui-answer");
answer.open = true; // GET only: draws a stored answer, or the empty state
document.querySelector("#explain-all").addEventListener("click", () => answer.generate());
```

## Events

Each transition fires one event on the element, bubbling and composed, so a listener on the
document hears every answer on the page. Every attempt fires at most one `streaming` and
ends in one of `loaded`, `done`, `regenerated` or `error`, and one `stored` may follow `done` or
`regenerated`; an attempt cut short by a reset
(a change of `src`, `skill`, `subject` or `version`) or a later attempt (a `generate()` over an
open's GET) fires nothing more. An open element's reload after a reset is a new attempt, so it
fires `loaded` for the new answer (`status: "done"`, or `"empty"` on a `404`).

| Event | When |
| --- | --- |
| `ag-ui-answer-loaded` | A stored answer is drawn from a JSON body (a GET, or a POST the server answered with the stored answer), or an open from code found none (`status: "empty"`). |
| `ag-ui-answer-streaming` | A run's stream opened: a new answer, a regenerated one, or a running one followed. |
| `ag-ui-answer-done` | A streamed answer finished and is drawn. |
| `ag-ui-answer-regenerated` | A regenerated answer finished and is drawn, in place of `done`. |
| `ag-ui-answer-stored` | After `done` or `regenerated`: the element read the stored answer, and `generatedAt`, `degraded` and `canRegenerate` are now that answer's. It does not fire when they could not be read ([After a stream](#after-a-stream)). |
| `ag-ui-answer-error` | The answer could not be read or written; `status: "failed"`. |
| `ag-ui-answer-stopped` | `stop()` or the Stop control ended an answer while it was written; `status: "stopped"`. |

The detail is an `AnswerEventDetail`: `{threadId, status, generatedAt, degraded,
canRegenerate}`, the element's properties at that moment, where `status` is the element's
`state` (the only value that exists on a stream). The names are exported as
`ANSWER_LOADED_EVENT`, `ANSWER_STREAMING_EVENT`, `ANSWER_DONE_EVENT`,
`ANSWER_REGENERATED_EVENT`, `ANSWER_STORED_EVENT`, `ANSWER_ERROR_EVENT` and
`ANSWER_STOPPED_EVENT`. A stop ends
its attempt with `stopped` in place of the others, and fires nothing more for it.

| Path | Events |
| --- | --- |
| Stored answer | `loaded` |
| `404`, then a click's POST | `streaming`, `done`, `stored` |
| Running answer, or a POST's `409` | `streaming`, `done`, and `stored` only if the server no longer calls the run running |
| Regenerate | `streaming`, `regenerated`, `stored` |
| Open from code on a `404` | `loaded` (`status: "empty"`) |
| A refusal, a cut or quiet stream, a cancelled run or a `RUN_ERROR` | `error`, after `streaming` if the stream had opened |
| A failed Regenerate | `error`, after `streaming` if the stream had opened, once the kept answer is drawn |
| Stop while it is written | `streaming`, `stopped` |
| Stop before the POST answers | `stopped` alone |

```js
document.addEventListener("ag-ui-answer-done", (event) => {
  console.log(event.target.getAttribute("subject"), event.detail.threadId);
});
```

A page that shows the date listens for `loaded` and `stored`, since `done` fires before the date is
known:

```js
for (const type of ["ag-ui-answer-loaded", "ag-ui-answer-stored"]) {
  document.addEventListener(type, (event) => {
    const { generatedAt } = event.detail; // null when no answer is stored
    showDate(event.target, generatedAt);
  });
}
```

## Links in the answer

A plain click on a link in the answer's body fires `ag-ui-link` on the element, bubbling,
composed and cancelable, as the chat does ([Links in an answer](messages.md#links-in-an-answer)).
The detail is a `LinkDetail`: the resolved `href` and the answer's `messageId` (the body's
`message_id`, else the streamed message's, else `null`). `preventDefault()` keeps the browser
from following the link; without a listener it opens in a new tab as before. A click with a
modifier key or another button fires nothing. `LinkDetail` is a type of the `./answer` entry
too; the name is `LINK_EVENT` in the root entry.

```js
document.addEventListener("ag-ui-link", (event) => {
  const url = new URL(event.detail.href);
  if (url.origin === location.origin) {
    event.preventDefault();
    router.push(url.pathname);
  }
});
```

## Answer fields

Read-only properties; each reads the latest JSON body, and a change of `src`, `skill`,
`subject` or `version` resets them.

| Property | What it is |
| --- | --- |
| `threadId` | The answer's thread (`thread_id`), or the stream's `RUN_STARTED` thread; `null` before either. |
| `runId` | The run that wrote it: the body's `run_id` when the server sends one (django-ag-ui 0.102.0 and later do); once a stream opens, that stream's `RUN_STARTED` run, or `null` if it names none. |
| `messageId` | The answer's message: the body's `message_id` when the server sends one (0.102.0 and later, once the answer is done), or the id the stream announced, which django-ag-ui stores the answer under. While a stream writes it is the latest message's. `null` before either, and after a stream that failed. |
| `generatedAt` | When it was written, the body's `generated_at` as sent (an ISO 8601 string); `null` from the moment a stream opens until `ag-ui-answer-stored`. |
| `degraded` | Whether a tool call of the run that wrote it failed; `false` from the moment a stream opens until `ag-ui-answer-stored`. |
| `canRegenerate` | Whether this reader may regenerate; `true` until a body says otherwise. |

A stream opening is a new answer, so it clears `runId`, `messageId`, `generatedAt` and
`degraded`; `runId` then takes the stream's run and `messageId` the message it writes.

### After a stream

The date and the degraded mark come only in a stored answer's body, and a stream does not say
whether this reader may regenerate. So once a streamed answer is drawn and `ag-ui-answer-done` or
`ag-ui-answer-regenerated` has fired, the element reads on until the response closes, then sends
one more `GET answers/<skill>/?subject=<id>`, with the headers and credentials of its other GETs.
It takes `generatedAt`, `degraded` and `canRegenerate` from the reply, shows or hides Regenerate
by the last (an absent `can_regenerate` reads as `true`), and fires `ag-ui-answer-stored`.

The GET is quiet. The state stays `done`, nothing but that button changes, nothing is announced
again, and the footer stays as it was drawn when the answer finished, with `restored: false`. A page that puts the date
in its footer adds it on `ag-ui-answer-stored`.

It is sent once, with no timer and no second try. `generatedAt` stays `null` and `degraded`
`false`, `canRegenerate` and the button stay as they were, and `stored` does not fire, when:

- the GET fails, or its reply is not a finished answer;
- the reply's `run_id` is not the run that was streamed, or is missing (a server older than
  django-ag-ui 0.102.0). A stream that names no run sends no GET, since no reply could match it;
- the element moved on first: a change of `src`, `skill`, `subject` or `version`, a regenerate, or
  the element leaving the document, moved to another place included. Each cancels the wait and the
  GET;
- the response never closes.

**An answer that was followed usually has no date.** The stream of a followed run ends just before
django-ag-ui marks the run finished, so the GET is still answered `running`. A POST's or a
regenerate's response closes after that mark, so its GET finds the finished answer.

A later load of the stored answer, after a change of `src`, `skill`, `subject` or `version`, sets
every field. So does the kept answer's body after a failed regenerate.

## Authenticating

An answers mount requires an authenticated user, and checks CSRF on its POST unless it is
`csrf_exempt`. The element authenticates as the chat does:

| Property | What it is |
| --- | --- |
| `headers` | Static headers sent with every request. |
| `getHeaders` | Read per request and laid over `headers`, for a CSRF token or a rotating credential. May return a promise. |
| `credentials` | The cookie policy, as `fetch`'s own `credentials`; unset keeps the browser default. |
| `trustedOrigins` | Origins besides the page's that may receive the headers without a console notice. |

```js
const answer = document.querySelector("ag-ui-answer");
answer.getHeaders = () => ({ "X-CSRFToken": readCookie("csrftoken") }); // the header and cookie names are the server's
```

See [Authenticating requests](authentication.md) for the cross-origin case.

## Text and styling

`strings` overrides the English text (`open`, `loading`, `generating`, `regenerate`, `retry`, `stop`,
`stopped`, `failed`, `regenerateFailed`, `empty`, `generate`, `answerNote`, and for the action row
`messageActions`, `copy`, `copied`, `copyFailed`, `feedbackUp`, `feedbackDown`); anything
slotted into the element replaces the button's label. It reads the same `--ag-ui-*` tokens as
the other elements (the action row's `--ag-ui-action-size` and `--ag-ui-action-icon-size`
included, and `--ag-ui-control-size-md`, the least height of its buttons), and exposes the parts `trigger`, `panel`, `body`, `status`, `stop`, `regenerate`, `retry`,
`generate` and `spinner`; for the content hooks `subtitle`, `avatar`, `avatar-assistant`, `message-footer` and
`answer-note`; and for the action row the chat's `message-actions`, `message-action`,
`message-action-copy`, `message-action-up`, `message-action-down` and `message-action-icon`.
"Loading the answer..." comes after 300 ms, so a stored answer that arrives at once shows no such line, and
it has the [spinner](theming.md#the-spinner), as "Writing the answer..." does.
`state` reads `idle`, `loading`, `generating`, `done`, `failed`, `empty` or `stopped`, and
`open` whether the panel shows.

## Copy and rating

`data-message-actions` gives a finished or stopped answer the chat's action row, under the
answer and above the status. It names what goes in it, as on `<ag-ui-chat>`: `copy` copies the
answer as drawn (plain text and HTML, so a table pastes as a table), and `feedback` draws the
rating pair. Unset, the element draws no row, so nothing changes for a host that does not set
it. The row is built for each answer: a regenerate, a stop or a reset takes the old one away,
its rating with it.

A rating fires `ag-ui-feedback`, bubbling and composed, with the chat's `FeedbackDetail`:
`{content, rating, withdrawn, messageId, threadId, runId?}`. `messageId` is the body's `message_id`, or
for a streamed answer the id of the message the stream wrote; `runId` is the element's
`runId`, left out when it is `null`. One rating at most is pressed: pressing the other button
releases the first and fires one event, for the new rating. Pressing the pressed button takes the
rating back, with `withdrawn: true`. The element stores nothing: listen for the event and keep
the rating where your product keeps its signal. An answer with no thread or message id to file
a rating under (a server older than django-ag-ui 0.102.0 sends no `message_id` on a stored
answer) gets copy and no rating pair, and a stop before any text gets no row.

```html
<ag-ui-answer src="/answers/" skill="explain-event" subject="42"
              data-message-actions="copy,feedback"></ag-ui-answer>
<script type="module">
  document.addEventListener("ag-ui-feedback", (event) => {
    const { rating, withdrawn, messageId, threadId } = event.detail;
    const stored = withdrawn ? null : rating;
    fetch("/ratings/", { method: "POST", body: JSON.stringify({ rating: stored, messageId, threadId }) });
  });
</script>
```

## Your own content

The element takes the same content hooks as `<ag-ui-chat>`, under the same names, so one
renderer serves either. Each is off until you set it, and an element with none set looks
and lays out as before.

| Hook | What it draws |
| --- | --- |
| `subtitle` slot | A line at the top of the panel, above the answer, such as what the answers are scoped to. Its box shows only while a node is slotted. |
| `assistant-avatar` slot | A copy of the slotted node beside the answer, while it is written and once it is shown. The node itself is never drawn; the copy loses its `slot` and every `id`. |
| `data-answer-note` | One muted line under the finished answer. A non-empty `strings.answerNote` replaces the attribute's text, so a translated page can keep one attribute. |
| `renderMessageFooter` | Your node under the finished answer, after the note. |

```html
<ag-ui-answer src="/answers/" skill="explain-event" subject="42"
              data-answer-note="Answered from your records">
  <span slot="subtitle">Answers about this account</span>
  <img slot="assistant-avatar" src="/static/assistant.svg" alt="">
</ag-ui-answer>
```

`renderMessageFooter(message)` gets a `FooterMessage`: `id` (the element's `messageId`, or
`undefined` when it is `null`), `content` (the answer's markdown), `metadata` (always
`undefined` here) and `restored` (`true` for a stored answer, and for a footer drawn again on
reconnect; `false` for one streamed just now). It returns a node or `null`. Keep it pure, as
the chat's contract asks: the element draws it again when it is moved in the document. Undo
what it mounts in `disposeMessageFooter(node)`, called once for each node that leaves: when
a new answer is asked for, on a change of `src`, `skill`, `subject` or `version`, and when
the element leaves the document. A hook or dispose that throws is logged and the answer still
draws. An answer that arrives while the element is out of the document gets its footer, with
`restored` true, when the element is connected again, not before.

The note and the footer sit in a `message-footer` part after the Regenerate control, the note
as `answer-note`; a failure or an empty answer gets neither. The avatar is the `avatar` and
`avatar-assistant` part, sized by `--ag-ui-avatar-size` (28px) and rounded by
`--ag-ui-avatar-radius` (50%); the Regenerate control and the footer line up with the text,
not the avatar. A `user-avatar` slot draws nothing here, since the element shows no user
message, and there is no `heading` part, since it has no title.

## Installing

`@artooi/agents-web-components/answer` is its own entry, and
`@artooi/agents-web-components/answer/bundle` the same as a vendored file. The main bundle
does not carry it, so nothing changes for a host that does not import it. The element reads
its run's stream with a small SSE reader of its own, so neither route carries the protocol
packages or any of the chat: the vendored file is about 130 KB minified (about 45 KB
gzipped), and a host bundling the npm entry ships about the same.
