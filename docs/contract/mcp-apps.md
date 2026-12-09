# The MCP Apps bridge contract

An MCP App is a view a tool ships: the agent pushes an `mcp-apps` activity naming it, and the
`./mcp-apps` entry frames the view and relays its requests to the host's route, `url` of
`registerMcpApps`. This page is the contract that route answers and the activity that names the
view. It is written from one conforming server, django-ag-ui ([its profile](django-ag-ui-profile.md)).
Its schema is [`mcp-apps.schema.json`](mcp-apps.schema.json), and it states only the required
part. Registering the entry, the sandbox proxy and the host's allow-lists are on
[server-pushed UI](../server-pushed-ui.md#mcp-apps-views).

The examples are quoted from `tests/fixtures/mcp_apps_route.json`, recorded by
`scripts/record_mcp_apps_route_fixture.py`, and `tests/fixtures/mcp_apps_route_errors.json`
(`scripts/record_mcp_apps_route_errors_fixture.py`), both against django-ag-ui installed from PyPI,
and from `tests/fixtures/connector_views.json`.

## The route

One route, `POST <url>` with a JSON body, which carries the host's
[headers and credentials](../authentication.md) (the CSRF token among them):

| Key | Type | Meaning |
| --- | --- | --- |
| `serverId` | string | The `serverId` of the activity: the toolset the view came from. |
| `method` | `"tools/call"` or `"resources/read"` | The only two methods the route answers. |
| `params` | object | MCP's own: `{"name", "arguments"}` for a call, `{"uri"}` for a read. |

```json
{
  "method": "tools/call",
  "params": {
    "arguments": {
      "kind": "bar"
    },
    "name": "render"
  },
  "serverId": "charts"
}
```

## The answers

A success is `200 {"result": <object>}`: the MCP result object, relayed as the toolset returned it
(`content`, `structuredContent`, `isError` of a call; `contents` of a read). The component resolves
to that object, and a body whose `result` is not an object is a failure.

```json
{
  "body": {
    "result": {
      "content": [
        {
          "text": "render ran",
          "type": "text"
        }
      ],
      "isError": false,
      "structuredContent": {
        "arguments": {
          "kind": "bar"
        }
      }
    }
  },
  "status": 200
}
```

A read:

```json
{
  "body": {
    "result": {
      "contents": [
        {
          "mimeType": "text/html;profile=mcp-app",
          "text": "<html><body>chart</body></html>",
          "uri": "ui://charts/bar.html"
        }
      ]
    }
  },
  "status": 200
}
```

A refusal is `{"error": {"code": <integer>, "message": <string>}}`, which the component rejects
with as an error carrying the code and the HTTP status, so the bridge answers the view with the
same JSON-RPC code. The codes django-ag-ui uses:

| Code | Meaning | HTTP status |
| --- | --- | --- |
| `-32601` | a method other than the two | `200` |
| `-32602` | invalid params, an unknown `serverId`, or a connector's view the user must re-approve | `200` |
| `-32603` | the server failed or timed out | `200` |
| `-32001` | not authenticated; also a connector the caller must connect or sign in to again | `401`; `200` for a connector |
| `-32006` | forbidden | `403` |
| `-32005` | rate limited | `429` |

A refused call is therefore **`200` with an `error` body**, and only the three refusals of the
page itself (auth, forbidden, throttle) are non-2xx. The component reads the envelope either way;
a non-2xx answer that is not that envelope rejects with the status and no code.

```json
{
  "body": {
    "error": {
      "code": -32602,
      "message": "The agent has no server 'nope'"
    }
  },
  "status": 200
}
```

```json
{
  "body": {
    "error": {
      "code": -32005,
      "message": "rate limited"
    }
  },
  "status": 429
}
```

A connector's view is refused in the same envelope when the user has to act:

```json
{
  "status": 200,
  "body": {
    "error": {
      "code": -32001,
      "message": "Sign in to Linear again to see this view"
    }
  }
}
```

```json
{
  "status": 200,
  "body": {
    "error": {
      "code": -32602,
      "message": "'search_issues': it changed on its server since the user approved it; the user re-approves it."
    }
  }
}
```

## A connector's view

A connector's view is relayed by the same route. Its `serverId` is `connector-<id>`, the toolset
id of the [connectors contract](connectors.md#in-the-run), and `tools/call` names one of the tools
the connector's editor allowed, view-only ones (`appTools`) included; a tool the connector does
not allow is `-32602`:

```json
{
  "status": 200,
  "body": {
    "error": {
      "code": -32602,
      "message": "'close_issue' is not one this connector allows."
    }
  }
}
```

```json
{
  "status": 200,
  "body": {
    "result": {
      "content": [
        {
          "type": "text",
          "text": "{\n  \"closed\": \"ENG-1\"\n}"
        }
      ],
      "structuredContent": {
        "closed": "ENG-1"
      },
      "isError": false
    }
  }
}
```

## The activity

The view itself is an `ACTIVITY_SNAPSHOT` with `activityType: "mcp-apps"`, and the `content` is
read as:

| Key | Type | Meaning |
| --- | --- | --- |
| `resourceUri` | string | Required: the `ui://` resource the view is read from. |
| `toolInput` | object | Required: the arguments the tool was called with. |
| `result` | object | Required: the tool's stored result, which the view shows when drawn from a stored thread. |
| `serverId` | string | Required to draw the view (without it the component draws a notice): the `serverId` the route is asked with. |
| `serverHash` | string | A stable stand-in for the server, which the component does not read. |
| `connector` | `{"id", "name", "host", "editable"?, "sharedCredential"?}` | Stamped by a server that serves connector views. |
| `connectDomains` | `[string]` | The origins the view asked to connect to, with `connector`. |

`connector` and `connectDomains` are a pair: a view stamped with only one is read as unstamped.
An unstamped view of a `connector-` server is withheld by the component. As recorded, a view of
one of the user's own connectors:

```json
{
  "type": "ACTIVITY_SNAPSHOT",
  "messageId": "view-1",
  "activityType": "mcp-apps",
  "content": {
    "resourceUri": "ui://linear/issues.html",
    "toolInput": {
      "query": "open bugs"
    },
    "result": {
      "content": [
        {
          "type": "text",
          "text": "2 open bugs"
        }
      ]
    },
    "serverId": "connector-7",
    "serverHash": "connector-7",
    "connector": {
      "id": "7",
      "name": "Linear",
      "host": "mcp.linear.app",
      "editable": true,
      "sharedCredential": false
    },
    "connectDomains": [
      "https://api.linear.app"
    ]
  }
}
```

## What is unrecorded

The recorded success bodies' `result` is the stub toolset's, since a real MCP App toolset needs a
live server: the envelope, the status and the codes are django-ag-ui's own, and the shape of
`content` and `contents` is MCP's, which the component passes through unread. A connector view's
success body is recorded in `connector_views.json` (`appToolCall`) from the connectors editor's
own relay.
