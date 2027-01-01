# The skill editor contract

`data-skill-editor-url` points the chat at a server that stores skills a user writes. This page is
the contract that server answers: what `SkillEditorClient` (which `<ag-ui-skills>` and the
chat's panel use) asks for, and what it reads from the answers. It is written from one conforming
server, django-ag-ui ([its profile](django-ag-ui-profile.md)). Its schema is
[`skill-editor.schema.json`](skill-editor.schema.json), and it states only the required part.

The examples below are quoted from `tests/fixtures/skill_editor.json`, recorded by
`scripts/record_skill_editor_fixture.py` against django-ag-ui installed from PyPI. Those of
[read-only skills](#skills-the-caller-may-only-read) and of [who manages a row](#who-manages-a-row) are
written by hand, since no server has sent those keys yet, and a test validates each against the schema.

## Routes

`<url>` is the attribute's value; the component adds the trailing slash when it is missing, and
`<id>` is the skill id, URL-encoded. Every request carries the host's
[headers and credentials](../authentication.md), and every write is a JSON body with
`Content-Type: application/json`.

| Route | Answers | Required by the component |
| --- | --- | --- |
| `GET <url>` | `200 {"skills": [skill, ...]}` | yes: the list |
| `GET <url>?include=readonly` | the same, with the skills the caller may only read | no: [read-only skills](#skills-the-caller-may-only-read) |
| `POST <url>` with a draft | `201` a skill; `400` `{"error", "field"}`; `409` at the server's limit | create |
| `PUT <url><id>/` with a draft | `200` a skill; `400`; `404` | replace |
| `PATCH <url><id>/` with `{"enabled"}` | `200` a skill; `404` | turn off and on |
| `PATCH <url><id>/` with `{"scope"}` | `200` a skill; `400`; `403`; `404` | no: a [move between scopes](#scopes) |

A refusal of any route carries `{"error": "<message>"}`, and a `400` also `"field"`, the draft
field it is about. An auth refusal is the server's own `401` or `403`; a write that is not
`application/json` is `415`.

## A skill

| Key | Type | Meaning |
| --- | --- | --- |
| `id` | string | What the item routes take. |
| `name` | string | Kebab-case: lowercase ASCII letters and digits in words joined by single hyphens, at most 64 characters (the server enforces it and answers `400` with `field: "name"`). |
| `description` | string | One line the model reads to decide whether to load the skill. |
| `body` | string | The skill's instructions. |
| `userInvocable` | boolean | The user may run it from the skills menu. |
| `modelInvocable` | boolean | The model may load it. |
| `enabled` | boolean | Off keeps it, and takes it out of the run. |

All seven are required: the component drops a listed entry missing any of them or typed otherwise,
because a half-read skill would save back over the real one. The draft a create or a replace sends
is the same without `id` and `enabled` (a turn off or on is a `PATCH`).

As recorded:

```json
{
  "status": 201,
  "body": {
    "id": "1",
    "name": "weekly-report",
    "description": "Summarise the week.",
    "body": "Collect the tickets.",
    "userInvocable": true,
    "modelInvocable": false,
    "enabled": true
  }
}
```

The other keys are optional. `editable` and `copyable` belong to
[a skill the caller may only read](#skills-the-caller-may-only-read), and `managed` says
[who manages the skill](#who-manages-a-row). `scope` (a string, such as `personal` or `shared`) is where the skill is, which
a server adds when skills can be shared. The component shows it, and a replace never changes it: only
[a move](#scopes) does. `scopes` lists where the caller may move it. As recorded from a
server that moves none, with `scope` alone:

```json
{
  "status": 200,
  "body": {
    "skills": [
      {
        "id": "1",
        "name": "weekly-report",
        "description": "Summarise the week per team.",
        "body": "Collect the tickets.",
        "userInvocable": true,
        "modelInvocable": false,
        "enabled": true,
        "scope": "personal"
      },
      {
        "id": "102",
        "name": "team-handbook",
        "description": "Summarise the week.",
        "body": "Collect the tickets.",
        "userInvocable": true,
        "modelInvocable": false,
        "enabled": true,
        "scope": "shared"
      }
    ]
  }
}
```

## The list

`GET <url>` lists every skill the caller may write, disabled ones included, and no other: those the
caller may only read are sent [when they are asked for](#skills-the-caller-may-only-read). A body without a
`skills` array is a failed read:

```json
{
  "status": 200,
  "body": {
    "skills": []
  }
}
```

One key is optional, `createScopes`: the [scopes](#scopes) a create may use.

## Skills the caller may only read

All of this is optional. A server may also let a caller read a skill that the caller uses and may not
change, such as one a colleague shares or [a team manages](#who-manages-a-row). It sends such a skill only
when the request asks for it:

```text
GET <url>?include=readonly
```

The answer is [the list](#the-list) with those skills added, each with `editable: false`:

<!-- def: list -->
```json
{
  "skills": [
    {
      "id": "1",
      "name": "weekly-report",
      "description": "Summarise the week.",
      "body": "Collect the tickets.",
      "userInvocable": true,
      "modelInvocable": false,
      "enabled": true
    },
    {
      "id": "102",
      "name": "renewal-brief",
      "description": "Prepare a renewal call.",
      "body": "Read the account, then list the open risks.",
      "userInvocable": true,
      "modelInvocable": true,
      "enabled": true,
      "editable": false,
      "managed": { "by": "Northwind" }
    }
  ]
}
```

| Key | Type | Meaning |
| --- | --- | --- |
| `editable` | boolean | `false`: the caller may read the skill and not write it. Absent, the caller may write it. |
| `copyable` | boolean | `false`: an element offers no copy of this read-only skill. Absent, it may. |

**A server never sends `editable: false` to a request that did not ask.** A component older than these keys
offers Edit on every skill it gets, and it does not ask. An element reads a skill as read only by that
flag alone, never by `managed` or by an empty `scopes`.

- **A server without this part** ignores the parameter and answers the plain list, or answers `400`, `404` or
  `405`, as one that refuses a parameter it does not know does. A client that gets one of those reads the plain
  list instead. Any other value of `include` adds nothing.
- **Whoever is sent a skill can read it**, its `body` included: a read-only skill has all seven required keys.
  A server leaves out a skill whose text the caller should not see. It may leave out a disabled one too.
- **Every write to it is refused**, a `PUT` or either `PATCH`, with `403` or `404`, whatever the list said.
  `editable` only tells an element what to offer, and an element offers no write on such a skill, even if
  it has `scopes`.
- **A copy is an ordinary create**: a `POST` with the skill's `name`, `description`, `body`, `userInvocable`
  and `modelInvocable`, once the person has changed what they like and saved. It names no original, and later
  changes of the original do not reach it. The server checks it as it does any create. `copyable: false` keeps
  nothing secret, since the caller has read the text.
- **The list may hold two skills of one name**, the original and the caller's copy. `id` tells them apart.

`<ag-ui-skills>` and the chat's own panel ask for these skills, and open each read only. A server that answers the
query with 400, 404 or 405 is asked again for the plain list.

## Who manages a row

A skill here, a skill in [the catalog](skills.md) and [a widget](widgets.md#who-manages-a-widget) may say who
manages it, as `managed`. It is for a row that someone made for others to use, such as a skill a vendor's
team keeps for its customers. Only `by` is required in it:

<!-- def: skill -->
```json
{
  "id": "102",
  "name": "renewal-brief",
  "description": "Prepare a renewal call.",
  "body": "Read the account, then list the open risks.",
  "userInvocable": true,
  "modelInvocable": true,
  "enabled": true,
  "editable": false,
  "copyable": true,
  "managed": {
    "by": "Northwind",
    "reason": "Customer Success keeps it up to date with each release.",
    "link": { "url": "https://help.example/templates", "label": "About templates" },
    "custom": { "templateId": "renewal-brief-3" }
  }
}
```

| Key of `managed` | Type | Meaning |
| --- | --- | --- |
| `by` | string, not empty | Who manages the row, as a person reads it: "Managed by Northwind". |
| `reason` | string, optional | A sentence or two on why, or on what to do to have it changed. |
| `link` | `{"url", "label"}`, optional | Where to read more. Both are required in it, and `url` is absolute, `https:` or `http:`. |
| `custom` | object, optional | The app's own keys, for the page. |

- **It is a label and locks nothing.** What the caller may do is said by `editable`, by a widget's `deletable`
  and `scopes`, and checked by the server at each write. A row may have `managed` and be editable, as it is for
  the team that manages it, or be read only without it.
- **Absent, the row is an ordinary one.** An element reads a `managed` that is no object, or has no `by`, as
  absent, and leaves out a `reason` or a `link` of another form. It never drops the row for it.
- **Only the server says it.** A server takes `managed`, `editable` and `copyable` from no write, and an element
  sends none of them, in a copy either.
- **The texts are plain text**, never read as Markdown or HTML.
- **The link is untrusted**, as is anything a server sends. An element parses `url` and shows a link only if it
  is an absolute `http:` or `https:` URL, so never for `javascript:`, `data:` or a relative path. It opens it
  only when the person picks it, in a new tab with `rel="noopener noreferrer"`. It never fetches, frames or
  prefetches it, and never sends the host's headers there.
- **`custom` is where an app puts keys of its own.** An element draws nothing from it, and where it hands the
  row to the page it hands `custom` on as it was served. The page reads it as it would any answer of the
  server's, and nothing secret belongs in it. An unknown key anywhere else is valid too, but an element may drop
  it, and a later release of this contract may give it a meaning.

`<ag-ui-skills>` and the chat's own panel show `by` on the row, and `reason` and `link` where a skill opens read
only. They hand `managed` to the page in `ag-ui-skills-loaded`, and `<ag-ui-skills>` in its `skills` too.

## Scopes

All of this is optional: a server whose skills cannot move sends neither `scopes` nor `createScopes`,
and still conforms.

| Key | Where | Meaning |
| --- | --- | --- |
| `scopes` | a skill | An array of strings: the scopes this caller may move the skill to, `[]` for none. Absent means the server offers no move. A skill that has it has `scope` too. |
| `createScopes` | the list | An array of strings: the scopes a create may use, the server's default first. Absent means the server offers no choice. |
| `scope` | the draft of a `POST` | One of `createScopes`. Without it the server uses its default. A `PUT` ignores it. |

A move is `PATCH <url><id>/` with `{"scope": "<one of the skill's scopes>"}`. The body holds exactly one
of `scope` and `enabled`; both, or neither, is a `400`. The answers:

- `200` with the whole skill, its `scope` the one asked for. Asking for the scope it already has changes
  nothing.
- `400` with `error` and a `field`: `scope` when the skill cannot go there, or `name`, `description` or
  `body` when that part of the skill is what the new scope refuses, such as a name already taken there.
  `scopes` promises only that the caller may ask.
- `403` when the caller may not write the skill in that scope.
- `404` when the caller cannot see or write the skill.

After a move the caller may no longer see the skill, so a client reads the list again. A move sends no
`ag_ui.skills_changed`: that event exists only inside a run.

Send the move only for a skill that has `scopes`. A server older than the move answers it `400`, not
`404`, so the status does not say whether the route is there.

As recorded, a list with both keys:

```json
{
  "status": 200,
  "body": {
    "skills": [
      {
        "id": "103",
        "name": "weekly-report",
        "description": "Summarise the week.",
        "body": "Collect the tickets.",
        "userInvocable": true,
        "modelInvocable": false,
        "enabled": true,
        "scope": "personal",
        "scopes": [
          "shared"
        ]
      },
      {
        "id": "104",
        "name": "team-handbook",
        "description": "Summarise the week.",
        "body": "Collect the tickets.",
        "userInvocable": true,
        "modelInvocable": false,
        "enabled": true,
        "scope": "shared",
        "scopes": [
          "personal"
        ]
      }
    ],
    "createScopes": [
      "personal",
      "shared"
    ]
  }
}
```

The answer to `{"scope": "shared"}` on the first of them:

```json
{
  "status": 200,
  "body": {
    "id": "103",
    "name": "weekly-report",
    "description": "Summarise the week.",
    "body": "Collect the tickets.",
    "userInvocable": true,
    "modelInvocable": false,
    "enabled": true,
    "scope": "shared",
    "scopes": [
      "personal"
    ]
  }
}
```

A move after which the caller no longer sees the skill, here a colleague's that was shared. It offers no
other move, and the next list does not hold the skill:

```json
{
  "status": 200,
  "body": {
    "id": "105",
    "name": "weekly-report",
    "description": "d",
    "body": "b",
    "userInvocable": true,
    "modelInvocable": true,
    "enabled": true,
    "scope": "personal",
    "scopes": []
  }
}
```

A name taken in the scope asked for, a skill that cannot go there, and a caller who may not write the
result:

```json
{
  "status": 400,
  "body": {
    "error": "Another skill in the same scope is already named 'weekly-report'.",
    "field": "name"
  }
}
```

```json
{
  "status": 400,
  "body": {
    "error": "Nobody made this skill, so turn it off instead.",
    "field": "scope"
  }
}
```

```json
{
  "status": 403,
  "body": {
    "error": "This skill may not be written by this caller."
  }
}
```

The component shows Share or Stop sharing where `scopes` names the other of `personal` and `shared`, asks
before it sends the move, and reads the list again after a `200`. It offers a new skill's scope where
`createScopes` holds two or more, each with [a word to show](../skills.md#whose-skill-it-is); otherwise it
sends no `scope`.

## Writes and refusals

A turn off is `PATCH` with `{"enabled": false}`, answered with the whole skill:

```json
{
  "status": 200,
  "body": {
    "id": "1",
    "name": "weekly-report",
    "description": "Summarise the week per team.",
    "body": "Collect the tickets.",
    "userInvocable": true,
    "modelInvocable": false,
    "enabled": false
  }
}
```

A name that is not kebab-case, and a missing description:

```json
{
  "status": 400,
  "body": {
    "error": "Skill name 'Late Delivery' must be kebab-case: lowercase ASCII letters and digits in words joined by single hyphens, at most 64 characters.",
    "field": "name"
  }
}
```

```json
{
  "status": 400,
  "body": {
    "error": "A skill needs a description.",
    "field": "description"
  }
}
```

The other refusals, as recorded: an unknown id (`404`), a write that is not JSON (`415`), no
sign-in (`401`), a caller who may not write the skill (`403`), and the cap on enabled skills (`409`):

```json
{
  "status": 404,
  "body": {
    "error": "not found"
  }
}
```

```json
{
  "status": 409,
  "body": {
    "error": "A caller sees at most 100 enabled skills."
  }
}
```

## The conformance kit

The [kit](conformance.md) reads the list, then asks for it again with `?include=readonly`, where a `400`, a
`404` or a `405` reads `absent`: the server does not offer it. It fails a server whose plain list holds a skill with `editable: false`. It tries no write
on a read-only skill, because it writes only to the one it created.

## The event

A run that writes a skill sends the CUSTOM event `ag_ui.skills_changed` with `value.name`, the
skill's name. An open skills menu or editor loads again. As recorded:

```json
{
  "type": "CUSTOM",
  "name": "ag_ui.skills_changed",
  "value": {
    "name": "weekly-report"
  }
}
```
