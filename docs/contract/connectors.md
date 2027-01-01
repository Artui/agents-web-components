# The connectors contract

`data-connectors-url` points the chat at a server that keeps the remote MCP servers ("connectors")
a user adds to their agent. This page is the contract that server answers: what the connectors
panel (`<ag-ui-connectors>`, or the chat's own) asks for, what it reads from the answers, and
what a run says about a connector on the wire. It is written from one conforming server,
django-ag-ui ([its profile](django-ag-ui-profile.md)). Its schema is
[`connectors.schema.json`](connectors.schema.json), and it states only the required part. What
the panel draws, and its attributes, parts and strings, are on [Connectors](../connectors.md).

Every example below, except one marked as not recorded, is quoted from `tests/fixtures/connectors.json`,
`tests/fixtures/connector_views.json`, `tests/fixtures/connector_states.json` and
`tests/fixtures/connectors_need_connect.json`, recorded by `scripts/record_connectors_fixture.py`,
`scripts/record_connector_views.py`, `scripts/record_connector_states.py` and the
`ag_ui.connectors_need_connect` encoder of django-ag-ui installed from PyPI.

## Routes

`<url>` is the attribute's value, ending in a slash (`/agent/connectors/`; the component adds it
when missing); `<id>` is the connector id, URL-encoded. **The item routes carry a trailing slash,
`<url><id>/`, and that is part of the contract**: Django cannot redirect a `PUT` to add one, so a
server must answer the slash form and the component always sends it. Every request carries the
host's [headers and credentials](../authentication.md); every write is a JSON body.

| Route | Answers | Required by the component |
| --- | --- | --- |
| `GET <url>` | `200 {"connectors": [entry, ...]}`: the caller's own | the Always allow write reads it |
| `POST <url>` with `{"name", "url", "sharedCredential"?}` | `201` an entry; `400` `{"error", "field"}`; `403` | add |
| `GET <url>available/` | `200 {"connectors": [...]}`: every connector the caller sees | yes: the panel's list (django-ag-ui 0.94.0) |
| `PUT <url><id>/` with `{"name", "tools"}` | `200` an entry; `403`; `409` | save the tool choices |
| `PATCH <url><id>/` with `{"enabled"}` | `200` an entry; `400`; `409` when turning on one that may not be used | turn off and on |
| `DELETE <url><id>/` | `204`; `404` | remove |
| `POST <url><id>/test/` with `{}` | `200` a test; `409`, `422` or `502` with a condition word | tools screen |
| `GET <url><id>/authorize/` | `302` to the provider; the popup is pointed here | Connect |
| `POST <url><id>/authorize/` with `{"token"}` | `200 {"id", "authorized"}` | a token preset |
| `DELETE <url><id>/authorize/` | `204`; `403` when the credential is shared and the caller may not edit | Sign out: the caller's own credential, or everyone's where it is shared |

A refusal carries `{"error": "<message>"}`, plus `field` when it is about one request field and
`status`, a **condition word** (not the HTTP status): `needs_sign_in` (`409`: the server holds a
sign-in it can no longer read or refresh, or holds [none for the caller](#the-test)), `unreachable`
(`502`), `refused` (`422`: the URL policy). A save refused because a tool changed since its test is `409` with `field: "tools"`.
An auth refusal is the server's own `401` or `403`.

```json
{
  "status": 401,
  "body": {
    "error": "authentication required"
  }
}
```

## An entry

A connector the caller may edit, from the editor's list, `available/` and every write:

| Key | Type | Meaning |
| --- | --- | --- |
| `id`, `name`, `url` | string | Required: a row missing any is dropped. |
| `host` | string | The URL's host; what the panel and the conversation show. |
| `enabled` | boolean | Absent reads as on. |
| `authorized` | boolean | Whether the caller is signed in. |
| `sharedCredential` | boolean | One credential for everyone, connected by an editor; fixed at create. |
| `editable` | `true` | Only in `available/`. |
| `allowedTools` | `[string]` | The tools turned on. |
| `approvedTools` | `[{"name", "schemaHash", "appOnly"?}]` | The reviewed snapshot; a tool without a `schemaHash` is dropped. |
| `alwaysAllowedTools` | `[string]` | The tools whose calls skip the question. |
| `unavailableReason` | string | Why the connector may not be used, on a read-only row too; [absent](#a-connector-that-may-not-be-used) when it may. |

```json
{
  "status": 200,
  "body": {
    "id": "1",
    "name": "Linear",
    "url": "https://mcp.linear.app/mcp",
    "host": "mcp.linear.app",
    "enabled": true,
    "sharedCredential": false,
    "authorized": true,
    "allowedTools": [
      "delete_issue",
      "search"
    ],
    "approvedTools": [
      {
        "name": "search",
        "schemaHash": "78d9d5e932ee7dbc718bb62fdf2228e51fa52dc7884fa0403494be8110af81ef"
      },
      {
        "name": "delete_issue",
        "schemaHash": "cda84ccaa0753bc8534681974bf36cb907bb896f10001f71cf05da767c389774"
      }
    ],
    "alwaysAllowedTools": [
      "search"
    ]
  }
}
```

### A row the caller may not edit

`available/` lists such a row with `editable: false`, **no `url`** and no approved snapshot; the
component reads a row as read only by that flag alone. `tools` and `appTools` are the names an
editor turned on.

```json
{
  "id": "4",
  "name": "Shared wiki",
  "host": "mcp.wiki.example",
  "enabled": true,
  "editable": false,
  "sharedCredential": false,
  "authorized": true,
  "tools": [
    "create_issue",
    "search"
  ]
}
```

### A connector that may not be used

A host may say why a connector the caller sees may not be used. `unavailableReason` carries the text,
on both lists and on the answer to every write of the editor (django-ag-ui 0.140.0). Absent, or no
string, it may be used; an empty string is a reason too. The component shows it as text, offers no
Connect, test or turning on, and sends no test.

```json
{
  "id": "2",
  "name": "Shared wiki",
  "host": "mcp.wiki.example",
  "enabled": true,
  "editable": false,
  "sharedCredential": false,
  "authorized": false,
  "tools": [],
  "appTools": [],
  "unavailableReason": "The plan of Acme ended on 1 March: <b>renew it</b> to use this connector."
}
```

A test, `GET` and `POST` of `authorize/`, and a `PATCH` that turns the connector on answer `409` with
the reason as `error`, and **neither `field` nor `status`**: that is how the component tells it from
the other `409`s. Removing, turning off and signing out are not refused. Nor is saving the tool choices,
unless the save adds an always allow, or a tool in it carries `viewUri` (`null` included) or
`"appOnly": true`: from django-ag-ui 0.149.0 that is a `409` too.

```json
{
  "status": 409,
  "body": {
    "error": "The plan of Acme ended on 1 March: <b>renew it</b> to use this connector."
  }
}
```

## Adding, refusing, and signing in

A create sends `sharedCredential` only when it is `true`. The server refuses a URL its policy
forbids, and a missing name:

```json
{
  "status": 400,
  "body": {
    "error": "A private address: only https to a public host.",
    "field": "url"
  }
}
```

Connect opens a popup in the same click as the create and points it at `<url><id>/authorize/`,
which redirects to the provider; the sign-in ends on a callback page that posts
`{"type": "ag_ui.connector_authorized", "id", "ok"}` to its opener, from the origin of
`data-connectors-url`. A server should post the same object on
`new BroadcastChannel("ag_ui.connector_authorized")` too, as django-ag-ui does from 0.136.0: it reaches
the pages of the callback's own origin when the browser cut the popup off from the page that opened
it. The component takes that one as a hint and reads `available/` before it shows the connector as
connected; without it, it reads the list when the page regains focus. As recorded:

```json
{
  "message": {
    "type": "ag_ui.connector_authorized",
    "id": "1",
    "ok": true
  },
  "origin": "http://testserver"
}
```

A token preset posts `{"token": "..."}` to `authorize/` instead and reads `{"id", "authorized"}`
back:

```json
{
  "status": 200,
  "body": {
    "id": "1",
    "authorized": true
  }
}
```

## The test

`POST <url><id>/test/` lists the server's tools against the approved snapshot. Each tool carries
`name` and `schemaHash` (required: a tool without either is dropped), and `status` (`new`,
`approved` or `changed`; anything else reads as `new`), `allowed`, `alwaysAllowed`,
`canAlwaysAllow` (whether the policy lets the tool be always allowed), `description`,
`inputSchema`, and for a server that serves views `viewUri` (string or `null`) and `viewChanged`.
`removed` names the approved tools the server no longer lists; `appTools` lists, in the same shape,
the tools the server offers only to its view.

`alwaysAllowed` is the stored answer while it still holds. From django-ag-ui 0.139.0 it is also
`false` once the always allow has ended: the server called the tool read-only when it was approved
and no longer does, so a run asks before each call. The entry's `alwaysAllowedTools` still names the
tool. A client opens such a tool on Ask. A test that says nothing about it leaves the entry's answer
to stand. The first test, with nothing approved:

```json
{
  "status": 200,
  "body": {
    "tools": [
      {
        "name": "search",
        "description": "Search issues.",
        "inputSchema": {
          "type": "object",
          "properties": {
            "query": {
              "type": "string"
            }
          }
        },
        "schemaHash": "78d9d5e932ee7dbc718bb62fdf2228e51fa52dc7884fa0403494be8110af81ef",
        "status": "new",
        "allowed": false,
        "alwaysAllowed": false,
        "canAlwaysAllow": true
      },
      {
        "name": "delete_issue",
        "description": "Delete an issue for good.",
        "inputSchema": {
          "type": "object"
        },
        "schemaHash": "cda84ccaa0753bc8534681974bf36cb907bb896f10001f71cf05da767c389774",
        "status": "new",
        "allowed": false,
        "alwaysAllowed": false,
        "canAlwaysAllow": false
      }
    ],
    "removed": []
  }
}
```

A test that finds a changed tool, a new one and a removed one:

```json
{
  "status": 200,
  "body": {
    "tools": [
      {
        "name": "search",
        "description": "Search issues.",
        "inputSchema": {
          "type": "object"
        },
        "schemaHash": "250e5a28fe9e0afa93dc12cd70fde93fb236e8adfe1c3cf47ee193a76cbf2113",
        "status": "changed",
        "allowed": true,
        "alwaysAllowed": true,
        "canAlwaysAllow": true
      },
      {
        "name": "create_issue",
        "description": "Open an issue.",
        "inputSchema": {
          "type": "object"
        },
        "schemaHash": "679de9a610adf78d3f5ab39575e680ab513aee0de6fcfb8561b168950d9a0aad",
        "status": "new",
        "allowed": false,
        "alwaysAllowed": false,
        "canAlwaysAllow": true
      }
    ],
    "removed": [
      "delete_issue"
    ]
  }
}
```

A test of a server with views:

```json
{
  "status": 200,
  "body": {
    "tools": [
      {
        "viewUri": "ui://linear/issues.html",
        "viewChanged": true,
        "name": "search_issues",
        "description": "Search issues.",
        "inputSchema": {
          "type": "object",
          "properties": {
            "query": {
              "type": "string"
            }
          },
          "additionalProperties": false,
          "required": [
            "query"
          ]
        },
        "schemaHash": "210e65e053fc5e334d51b46a1cb9be659f14da587efacbe37440c4e53cd4cf36",
        "status": "approved",
        "allowed": true,
        "alwaysAllowed": false,
        "canAlwaysAllow": true
      },
      {
        "viewUri": null,
        "viewChanged": false,
        "name": "create_issue",
        "description": "Create an issue.",
        "inputSchema": {
          "type": "object",
          "properties": {
            "title": {
              "type": "string"
            }
          },
          "additionalProperties": false,
          "required": [
            "title"
          ]
        },
        "schemaHash": "52b347b81d955ab71e2d80fdff1bdf19f7f218356146daa3f687f29ed992ad34",
        "status": "approved",
        "allowed": true,
        "alwaysAllowed": false,
        "canAlwaysAllow": true
      }
    ],
    "appTools": [
      {
        "viewUri": "ui://linear/issues.html",
        "viewChanged": false,
        "name": "close_issue",
        "description": "Close an issue.",
        "inputSchema": {
          "type": "object",
          "properties": {
            "id": {
              "type": "string"
            }
          },
          "additionalProperties": false,
          "required": [
            "id"
          ]
        },
        "schemaHash": "00ce80f5aa7ef1710acedd1f49e897b85dc29028c2973109811f33f8a4ee3a3b",
        "status": "new",
        "allowed": false,
        "alwaysAllowed": false,
        "canAlwaysAllow": false
      }
    ],
    "removed": []
  }
}
```

A test that could not complete:

```json
{
  "status": 502,
  "body": {
    "error": "The server did not list its tools.",
    "status": "unreachable"
  }
}
```

```json
{
  "status": 409,
  "body": {
    "error": "Sign in to this connector again.",
    "status": "needs_sign_in"
  }
}
```

`needs_sign_in` has two meanings, both ended by a sign-in: the server holds a sign-in it can no longer
read or refresh, as above, or it holds no credential for the caller, on a connector whose credential
is not shared. django-ag-ui answers the second from 0.136.0, on a test and on a save that approves
views or records a new always allow, and does not call the connector's server. `authorized` in the list tells the two apart: it is
`false` for a caller who never signed in, or has signed out.

```json
{
  "status": 409,
  "body": {
    "error": "Sign in to this connector first.",
    "status": "needs_sign_in"
  }
}
```

## Saving the choices

`PUT <url><id>/` replaces every tool's choice: `{"name", "tools": [{"name", "schemaHash",
"allowed", "alwaysAllowed", "viewUri"?, "appOnly"?, "newAlwaysAllow"?}]}`, each `schemaHash` and `viewUri` **as the
test listed it**, so the server can check it against its own listing. The always allow of a
tool the policy does not allow is `403`; a tool that changed on the server after its test is `409`
with `field: "tools"`:

```json
{
  "name": "Linear",
  "tools": [
    {
      "name": "search_issues",
      "schemaHash": "210e65e053fc5e334d51b46a1cb9be659f14da587efacbe37440c4e53cd4cf36",
      "allowed": true,
      "alwaysAllowed": false,
      "viewUri": "ui://linear/issues.html"
    },
    {
      "name": "create_issue",
      "schemaHash": "52b347b81d955ab71e2d80fdff1bdf19f7f218356146daa3f687f29ed992ad34",
      "allowed": true,
      "alwaysAllowed": false,
      "viewUri": null
    }
  ]
}
```

```json
{
  "status": 403,
  "body": {
    "error": "You may not always allow delete_issue.",
    "field": "tools"
  }
}
```

```json
{
  "status": 409,
  "body": {
    "error": "search_issues changed on the server since it was reviewed: test again.",
    "field": "tools"
  }
}
```

### Renewing an always allow that ended

**An always allow that ended is still stored**, so a tool sent back with `alwaysAllowed: true` alone
looks like any other save and renews nothing. A tool sent with `viewUri` as well is recorded as the
server lists it now, which does renew it. A client that sends the `viewUri` back therefore sends
`alwaysAllowed: false` for an ended tool unless the person chose Always allow for it.

`newAlwaysAllow: true` on a tool marks the one the person has just chosen (django-ag-ui 0.139.0).
That tool, and no other, is recorded as a new always allow, and the server lists the connector's
tools once to do it. The approval card's write marks the ticked tool, and the tools screen marks an
ended tool the person set back to Always allow:

```json
{
  "name": "Linear",
  "tools": [
    {
      "name": "search",
      "schemaHash": "78d9d5e932ee7dbc718bb62fdf2228e51fa52dc7884fa0403494be8110af81ef",
      "allowed": true,
      "alwaysAllowed": true,
      "newAlwaysAllow": true
    },
    {
      "name": "delete_issue",
      "schemaHash": "cda84ccaa0753bc8534681974bf36cb907bb896f10001f71cf05da767c389774",
      "allowed": true,
      "alwaysAllowed": false
    }
  ]
}
```

It comes with `alwaysAllowed: true`. On a tool without it, and as a value that is not a boolean, it is
a `400` on `tools`:

```json
{
  "status": 400,
  "body": {
    "error": "'tools' is a list of {name, schemaHash, allowed, alwaysAllowed[, viewUri, appOnly, newAlwaysAllow]}.",
    "field": "tools"
  }
}
```

Because the server is listed, a marked save can be refused as a test or a stale review is, and a
refused one stores nothing:

- `409` on `tools` when the server no longer lists the tool, or lists it under another `schemaHash`
  or audience.
- `409` on `tools` when the connector's stored tools changed while the save waited for that listing,
  an always allow taken back for one, so a slow save never undoes it.
- `409` with `"status": "needs_sign_in"` when the run is signed in as the agent and the person saving
  is not.

```json
{
  "status": 409,
  "body": {
    "error": "search is no longer listed by the server: test again.",
    "field": "tools"
  }
}
```

A server older than django-ag-ui 0.139.0 ignores `newAlwaysAllow` and stores the always allow as it
did before.

## In the run

A run says which connector a call belongs to, and when it left one out. All are AG-UI events.

**`<prefix>__<tool>` is the run's name for a connector's tool, and the split is a contract
key.** The server names a connector's tool call `<prefix>__<tool>` (`linear__delete_issue`); the
component takes **what follows the first `__`** as the connector's own tool name, which is what
the Always allow write puts in `allowedTools` and `alwaysAllowedTools`. A server that names its
calls another way gets no Always allow box. The connector's toolset id is `connector-<id>`, which
an [`mcp-apps`](mcp-apps.md) view's `serverId` carries.

`TOOL_CALL_START` names the connector in `metadata.connector`, and the approval interrupt of the
call carries the same object:

```json
{
  "type": "TOOL_CALL_START",
  "metadata": {
    "connector": {
      "id": "1",
      "name": "Linear",
      "host": "mcp.linear.app",
      "editable": true,
      "sharedCredential": false
    }
  },
  "toolCallId": "call-1",
  "toolCallName": "linear__delete_issue",
  "parentMessageId": "m-1"
}
```

```json
{
  "type": "RUN_FINISHED",
  "threadId": "t-1",
  "runId": "r-1",
  "outcome": {
    "type": "interrupt",
    "interrupts": [
      {
        "id": "ask-1",
        "reason": "tool_approval",
        "toolCallId": "call-1",
        "metadata": {
          "kind": "approval",
          "connector": {
            "id": "1",
            "name": "Linear",
            "host": "mcp.linear.app",
            "editable": true,
            "sharedCredential": false
          }
        }
      }
    ]
  }
}
```

`editable` and `sharedCredential` came with django-ag-ui 0.94.0; a server without `editable` is
read as a connector the caller may edit. A connector the caller may not edit gets no Always allow
box:

```json
{
  "connector": {
    "id": "4",
    "name": "Shared wiki",
    "host": "mcp.wiki.example",
    "editable": false,
    "sharedCredential": false
  }
}
```

`canAlwaysAllow`, an optional boolean beside them, is about the call's own tool: whether the caller
may always allow it, the same answer the test route gives per tool. `false` on a connector the
caller may edit draws a line in the box's place that says every call to the tool asks. Only
`false` does that. A server that leaves the key out gets the box, and refuses the write with the
`403` above if its policy does not let the tool be always allowed. This example is **not recorded**:
it is written by hand, since no released server sends the key yet.

```json
{
  "connector": {
    "id": "1",
    "name": "Linear",
    "host": "mcp.linear.app",
    "editable": true,
    "sharedCredential": false,
    "canAlwaysAllow": false
  }
}
```

`ag_ui.connectors_changed` (value `{"id", "name"}`) says a run saved or removed a connector, and
`ag_ui.connectors_need_connect` (value `{"connectors": [{"id", "name", "host", ...}]}`, the same
object) says a run left connectors out for want of the caller's credential:

```json
{
  "type": "CUSTOM",
  "name": "ag_ui.connectors_changed",
  "value": {
    "id": "7",
    "name": "Linear"
  }
}
```

```json
{
  "type": "CUSTOM",
  "name": "ag_ui.connectors_need_connect",
  "value": {
    "connectors": [
      {
        "id": "7",
        "name": "Calendar",
        "host": "mcp.calendar.example",
        "editable": false,
        "sharedCredential": false
      },
      {
        "id": "6",
        "name": "Team chat",
        "host": "mcp.chat.example",
        "editable": false,
        "sharedCredential": true
      },
      {
        "id": "2",
        "name": "Down",
        "host": "down.example",
        "editable": true,
        "sharedCredential": false
      }
    ]
  }
}
```

A connector's view is an `mcp-apps` activity stamped with `connector` and `connectDomains`; see
[the mcp-apps contract](mcp-apps.md#a-connectors-view).
