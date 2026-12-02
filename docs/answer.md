# One-click answers

`<ag-ui-answer>` puts an "Explain" button beside one thing in your page: an event, an
invoice, a failed job. A click asks a django-ag-ui **answers mount** (0.93.0+) for the
answer about that subject, and draws it. The user never types a prompt: the server owns the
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

The server half is django-ag-ui's `AnswersServer`, mounted at the path `src` names; see
[Answers](https://artui.github.io/django-ag-ui/answers/) in its documentation.

## Attributes

| Attribute | What it is |
| --- | --- |
| `src` | The answers mount, such as `/answers/`. The element asks `<src>answers/<skill>/` and follows `<src>threads/<id>/events/`. |
| `skill` | The answer skill's name, as the server's `AnswerSkill` names it. |
| `subject` | The subject's id. The server resolves it, and answers 404 for one the caller may not see. |
| `version` | Your subject's version. **Never sent**: a change discards the answer shown, and the next open asks again. |

A change to `src`, `skill` or `subject` discards the answer the same way, and cancels any
request in flight.

## What a click does

It opens on a click or a keyboard activation of its button (Enter or Space), **never on
hover**: a miss starts a run the server pays for, so a stray mouseover must not.

1. **`GET answers/<skill>/?subject=<id>`.** A stored answer (`200`, `status: "done"`) is
   drawn at once, with no POST.
2. **A `404` POSTs `{"subject": "<id>"}`** and draws the run's AG-UI stream as it arrives.
   Exactly one POST goes, however often the button is pressed while it runs.
3. **A running answer** (`200`, `status: "running"`, or a POST's `409`) is followed through
   the run log, `threads/<id>/events/?after=0`, and its final text drawn.
4. **Regenerate POSTs `{"subject": "<id>", "regenerate": true}`**, which the server answers
   by deleting the stored answer and running it again.

The element sends no tools, messages, state or context, and no `RunAgentInput`: the mount
serves no free-form endpoint, and the server builds every run itself. A stream that ends
before its run finished, or a run that errors, shows the failure rather than half an answer;
closing and opening again asks once more.

The answer is markdown drawn by the chat's own renderer, which sanitises it: scripts, event
handlers and images never reach the page.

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
answer.getHeaders = () => ({ "X-CSRFToken": readCookie("csrftoken") });
```

See [Authenticating requests](authentication.md) for the cross-origin case.

## Text and styling

`strings` overrides the English text (`open`, `loading`, `generating`, `regenerate`,
`failed`); anything slotted into the element replaces the button's label. It reads the same
`--ag-ui-*` tokens as the other elements, and exposes the parts `trigger`, `panel`, `body`,
`status` and `regenerate`. `state` reads `idle`, `loading`, `generating`, `done` or
`failed`, and `open` whether the panel shows.

## Installing

`@artooi/agents-web-components/answer` is its own entry, and
`@artooi/agents-web-components/answer/bundle` the same as a vendored file. The main bundle
does not carry it, so nothing changes for a host that does not import it. The vendored file
inlines the protocol packages it reads the stream with, and none of the chat.
