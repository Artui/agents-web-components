# The skill editor contract

`data-skill-editor-url` points the chat at a server that stores skills a user writes. This page is
the contract that server answers: what `SkillEditorClient` (which `<ag-ui-skills>` and the
chat's panel use) asks for, and what it reads from the answers. It is written from one conforming
server, django-ag-ui ([its profile](django-ag-ui-profile.md)). Its schema is
[`skill-editor.schema.json`](skill-editor.schema.json), and it states only the required part.

Every example below is quoted from `tests/fixtures/skill_editor.json`, recorded by
`scripts/record_skill_editor_fixture.py` against django-ag-ui installed from PyPI, except those under
[Scopes](#scopes), which are marked as not recorded.

## Routes

`<url>` is the attribute's value; the component adds the trailing slash when it is missing, and
`<id>` is the skill id, URL-encoded. Every request carries the host's
[headers and credentials](../authentication.md), and every write is a JSON body with
`Content-Type: application/json`.

| Route | Answers | Required by the component |
| --- | --- | --- |
| `GET <url>` | `200 {"skills": [skill, ...]}` | yes: the list |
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

Two keys are optional. `scope` (a string, such as `personal` or `shared`) is where the skill is, which
a server adds when skills can be shared. The component shows it, and a replace never changes it: only
[a move](#scopes) does. `scopes` lists where the caller may move it. As recorded, with `scope` alone:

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

`GET <url>` lists every skill the caller may write, disabled ones included. A body without a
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

These examples are **not recorded**: no released server sends them yet, and the component does not
send a move or a create's `scope` yet. A list with both keys:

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
        "scope": "personal",
        "scopes": ["shared"]
      }
    ],
    "createScopes": ["personal", "shared"]
  }
}
```

The answer to `{"scope": "shared"}` on it:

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
    "enabled": true,
    "scope": "shared",
    "scopes": ["personal"]
  }
}
```

And when the name is taken in that scope:

```json
{
  "status": 400,
  "body": {
    "error": "A shared skill is already named 'weekly-report'.",
    "field": "name"
  }
}
```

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
