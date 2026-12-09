# The skill editor contract

`data-skill-editor-url` points the chat at a server that stores skills a user writes. This page is
the contract that server answers: what `SkillEditorClient` (which `<ag-ui-skills>` and the
chat's panel use) asks for, and what it reads from the answers. It is written from one conforming
server, django-ag-ui ([its profile](django-ag-ui-profile.md)). Its schema is
[`skill-editor.schema.json`](skill-editor.schema.json), and it states only the required part.

Every example below is quoted from `tests/fixtures/skill_editor.json`, recorded by
`scripts/record_skill_editor_fixture.py` against django-ag-ui installed from PyPI.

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

One key is optional, `scope` (a string, such as `personal` or `shared`), which a server adds when
skills can be shared; the component shows it and never writes it back:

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
