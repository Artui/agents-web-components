# The skills contract

`data-skills-url` points the chat at a server's catalog of skills: the prompts the chips and the
`/` palette offer. This page is the contract that catalog answers: what `SkillCatalog` asks for,
and what it reads. It is written from one conforming server, django-ag-ui
([its profile](django-ag-ui-profile.md)). Its schema is [`skills.schema.json`](skills.schema.json),
and it states only the required part. Writing skills is a separate surface, the
[skill editor](skill-editor.md).

Every example below is quoted from `tests/fixtures/skills.json`, recorded by
`scripts/record_skills_fixture.py` against django-ag-ui installed from PyPI.

## The route

`<url>` is the attribute's value, used as it is. The request carries the host's
[headers and credentials](../authentication.md).

| Route | Answers | Required by the component |
| --- | --- | --- |
| `GET <url>` | `200` an array of skills | yes |

The chat reads it when it connects, and again: when the signed-in user changes (dropping the
previous user's catalog first), when a run reports a stored skill changed, when its skill editor
saves one, on `refreshSkills()` (which a bound `<ag-ui-skills>` calls after each write), and on
`reload()`. An answer overtaken by a later read is dropped. A refusal or a body that is not an
array leaves the server's skills out; a read that fails outright (the network, or a body that is
not JSON) keeps the last catalog. The page's own skills (`data-skills`, `setSkills()`) still show
either way, and win a name both hold.

## A skill

| Key | Type | Meaning |
| --- | --- | --- |
| `name` | string | The `/name` token, and the key the catalogs merge on. |
| `title` | string | The chip's and the palette's label. |
| `description` | string, optional | The palette's second line. |
| `prompt` | string, optional | Text the chat fills from the page's skill context and sends. Absent, a pick sends the bare `/name` for the agent to resolve, and the wording never reaches the browser. |
| `sendImmediately` | boolean, optional | `false` pre-fills the composer instead of sending. Absent means send. Read only with a `prompt`. |
| `chip` | boolean, optional | Also show the skill as a chip; the palette shows every skill. |
| `managed` | object, optional | Who manages the skill: `{"by": "Northwind"}`, in the shape [the skill editor](skill-editor.md#who-manages-a-row) states. It changes nothing about picking the skill. The palette does not show it; the skill editor does. |

An entry without a string `name` and `title`, or with a `prompt` that is not a string, is dropped.

django-ag-ui writes `sendImmediately` only when it is `true`, so a django-ag-ui skill with a
prompt is sent on pick whatever its own default says; the component reads an absent key as send.
As recorded, a server-resolved skill, one that sends at once as a chip, and one with only a
prompt:

```json
{
  "status": 200,
  "body": [
    {
      "name": "triage",
      "title": "Triage the inbox",
      "description": "Sort new tickets by urgency."
    },
    {
      "name": "summarise",
      "title": "Summarise this page",
      "prompt": "Summarise {page_title} in three bullet points.",
      "sendImmediately": true,
      "chip": true
    },
    {
      "name": "draft-reply",
      "title": "Draft a reply",
      "prompt": "Draft a reply to {customer}."
    }
  ]
}
```

A server that also stores skills per user lists the caller's enabled, user-invocable ones after
its own, without a prompt and with the name as the title; a stored skill whose name the server's
own catalog already holds is left out:

```json
{
  "status": 200,
  "body": [
    {
      "name": "triage",
      "title": "Triage the inbox",
      "description": "Sort new tickets by urgency."
    },
    {
      "name": "summarise",
      "title": "Summarise this page",
      "prompt": "Summarise {page_title} in three bullet points.",
      "sendImmediately": true,
      "chip": true
    },
    {
      "name": "draft-reply",
      "title": "Draft a reply",
      "prompt": "Draft a reply to {customer}."
    },
    {
      "name": "weekly-report",
      "title": "weekly-report",
      "description": "Summarise the week."
    }
  ]
}
```

## Refusals

A refusal is the server's own status and body; the chat reads it as no server skills. As recorded,
a caller who is not signed in, and a signed-in caller the server's own rule turns away:

```json
{
  "status": 401,
  "body": {
    "error": "authentication required"
  }
}
```

```json
{
  "status": 403,
  "body": {
    "error": "forbidden"
  }
}
```
