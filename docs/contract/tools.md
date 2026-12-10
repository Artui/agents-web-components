# The tools contract

`data-tools-url` points the chat at a catalog of the tools the agent runs on the server. Their
JSON Schema never reaches the browser, so without it a server-side tool's card shows a prettified
name. This page is the contract that catalog answers: what `ToolCatalog` asks for, and what it
reads. It is written from one conforming server, django-ag-ui ([its profile](django-ag-ui-profile.md)).
Its schema is [`tools.schema.json`](tools.schema.json): the required part, and the entry's optional
`result` the card reads. Only the required part counts toward the [version](index.md#version).

Every example below is quoted from `tests/fixtures/tools.json`, recorded by
`scripts/record_tools_fixture.py` against django-ag-ui installed from PyPI, through its tools view
rather than the catalog builder behind it.

## The route

`<url>` is the attribute's value, used as it is. The request carries the host's
[headers and credentials](../authentication.md).

| Route | Answers | Required by the component |
| --- | --- | --- |
| `GET <url>` | `200` an array of entries | yes |

The chat reads it when it connects, and again on `reload()`. A refusal or a body that is not an
array empties the catalog; a read that fails outright (the network, or a body that is not JSON)
keeps the last one. Without an entry a card falls back to the host's `toolSummaries` and then to
the prettified name, and the run is unaffected.

## An entry

| Key | Type | Meaning |
| --- | --- | --- |
| `name` | string | The tool's wire name, as `TOOL_CALL_START` names it. |
| `summary` | string | The card's label, unless the host's `toolSummaries` names the tool. |
| `summary_template` | string, optional | A label with `{name}` placeholders filled from the call's top-level arguments; the card shows `summary` when one cannot be filled. |
| `description` | string, optional | A longer line about the tool. |
| `arguments` | object, optional | Argument name to how it reads to a person: `title`, `format` (`date` and `date-time` are drawn through `Intl`), `oneOf: [{"const", "title"?}]` choices, and `x-hidden: true` to leave it out of the readable list. |
| `result` | object, optional | How the result's records read: `fields`, field name to `{"role", "kind"?}` (`role` is `label`, `handle` or `content`; `kind` names a value such as `moment`), and `rows`, the payload key the records sit under when the result is a list or a page. The card [titles each record by its label and leaves handles out](../tool-calls.md#a-list-result-drawn-as-titled-rows). |

An entry without a string `name` and `summary` is dropped. An optional key of the wrong type costs
only that key, a malformed argument only that argument, and a malformed `result` field only that
field (a `result` with no well-formed field, or a `rows` that is not a string, costs `result`).
`fields` need not name every key of a record: plain content with no kind is left out, and the
card draws it all the same. As recorded, a tool with every argument key, one with only the two
required, and a list spec's entry whose records are titled by `number`:

```json
{
  "status": 200,
  "body": [
    {
      "name": "file_ticket",
      "summary": "File a ticket",
      "summary_template": "File a ticket for {customer_ref}",
      "description": "File a support ticket.",
      "arguments": {
        "due_date": {
          "format": "date"
        },
        "status": {
          "oneOf": [
            {
              "const": "open",
              "title": "Awaiting reply"
            },
            {
              "const": "done",
              "title": "Closed"
            }
          ]
        },
        "customer_ref": {
          "title": "Customer"
        },
        "trace_id": {
          "x-hidden": true
        }
      }
    },
    {
      "name": "list_open_orders",
      "summary": "List open orders"
    },
    {
      "name": "list_invoices",
      "summary": "List invoices",
      "result": {
        "rows": "items",
        "fields": {
          "id": {
            "role": "handle"
          },
          "number": {
            "role": "label"
          },
          "due_at": {
            "role": "content",
            "kind": "moment"
          }
        }
      }
    }
  ]
}
```

## Refusals

A refusal is the server's own status and body; the chat reads it as an empty catalog. As recorded,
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
