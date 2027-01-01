# The tools contract

`data-tools-url` points the chat at a catalog of the tools the agent runs on the server. Their
JSON Schema never reaches the browser, so without it a server-side tool's card shows a prettified
name. This page is the contract that catalog answers: what `ToolCatalog` asks for, and what it
reads. It is written from one conforming server, django-ag-ui ([its profile](django-ag-ui-profile.md)).
Its schema is [`tools.schema.json`](tools.schema.json): the required part, and the entry's optional
`result` the card reads. Only the required part counts toward the [version](index.md#version).

Every example below, the nested one aside, is quoted from `tests/fixtures/tools.json`, recorded by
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
| `arguments` | object, optional | Argument name to how it reads to a person: `title`, `format` (a string that is wholly a real `date` or `date-time` is drawn through `Intl`, any other as written), `oneOf: [{"const", "title"?}]` choices, `x-hidden: true` to leave it out of the readable list, `properties` for an object's fields and `items` for a list's elements ([nested arguments](#nested-arguments)). |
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

### Nested arguments

A node of `arguments` can hold further nodes: `properties` for an object, field name to node, and
`items` for a list, one node for every element. Each is a node like the outer ones, with the same
optional keys, and a node may hold nothing else. A malformed nested key costs only itself.

The component reads every level a server sends. A card that asks a person about the call opens every
level of its arguments; any other tool card opens three levels of fields, the arguments being the
first, and three lists inside one another. A value without a node is labelled by its own key, so a
server may stop at the depth it chooses, but an `x-hidden` it did not send cannot be followed. The
component reads no `$ref`, so a server resolves them first. A tool card's arguments are drawn from both
keys, and so is [a result that opens its nested values](../tool-calls.md#nested-objects-and-lists).

`x-hidden` keeps an argument out of the list and not secret: a card that asks
[says how many it leaves out](../tool-calls.md#arguments-a-card-leaves-out), and its View raw shows them.

From `tests/fixtures/tool_arguments.json`, recorded by `scripts/record_tool_arguments_fixture.py`
against django-spec-agents, a list of objects with an object in each:

```json
{
  "lines": {
    "items": {
      "properties": {
        "sku": {
          "title": "Product code"
        },
        "ship_on": {
          "format": "date"
        },
        "ship_to": {
          "properties": {
            "city": {
              "title": "Town"
            },
            "valid_from": {
              "format": "date"
            },
            "geo_hash": {
              "x-hidden": true
            }
          }
        }
      }
    }
  }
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
