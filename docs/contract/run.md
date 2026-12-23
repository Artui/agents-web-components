# The run

The one request every chat sends: an AG-UI run. This page says what a server must answer at
level 0, and what else rides on the run for a server that wants to read it. It restates no shape:
each extra links the row that owns it in [Wire extensions](../extensions.md).

## Level 0: the AG-UI run POST

`endpoint` is the attribute (or option) that points the chat at the server. The component posts an
AG-UI `RunAgentInput` there and reads the event stream back, through `@ag-ui/client`'s `HttpAgent`;
AG-UI's own schemas define both bodies, so this contract has no schema file for it. The one other
successful answer is a queued start, JSON carrying the run's `thread_id`, from a server that leaves
a [detached](#what-rides-on-the-run-beyond-ag-ui-10) run to a worker and serves its log; any other
JSON is reported as an error with its status and the start of its body. A bare
`<ag-ui-chat endpoint>` sends no other request: every other surface returns early without its
attribute, so a server that answers the run POST alone is a conforming level 0 server.

## What rides on the run beyond AG-UI 1.0

Everything below is optional for a server. Each row says what a server that ignores it loses.

| Rides on | Where it is defined | A server that ignores it |
| --- | --- | --- |
| `metadata.outcome` on a tool message | [Message metadata keys](../extensions.md#message-metadata-keys) | never learns a tool call failed or was declined: it settles as done |
| `metadata.attachments` on a user message | [Message metadata keys](../extensions.md#message-metadata-keys) | never tells the agent a file was attached |
| `metadata.mentions` on a user message (chosen in [the composer](../mentions.md), or passed to `sendMessage`) | [Message metadata keys](../extensions.md#message-metadata-keys) | never tells the agent what a [mention](mentions.md#the-reference-on-a-message) names |
| `forwardedProps.detach` | [RunAgentInput.forwardedProps keys](../extensions.md#runagentinputforwardedprops-keys) | the run is cancelled when the client disconnects, as before |
| `forwardedProps.a2uiAction` | [RunAgentInput.forwardedProps keys](../extensions.md#runagentinputforwardedprops-keys) | an action a surface sends starts a run the server cannot tell from an empty one |
| the `page_map`, `place` and `widget` context entries | [RunAgentInput.context entries](../extensions.md#runagentinputcontext-entries) | the agent is not told where the user is, what the page offers or which saved widget the conversation is about |
| `ag_ui.*` `CUSTOM` events (server to client) | [CUSTOM event names](../extensions.md#custom-event-names) | nothing is sent; the host page still sees each as `ag-ui-custom` |

The first two travel in `metadata` because `@ag-ui/client` 1.0 strips every message key its schema
does not declare ([why](../extensions.md#why-metadata-not-message-keys)). What a server that
ignores them causes is stated, with the floors, in [Compatibility](../building.md#compatibility):
the agent is never told about an attached file, and a failed or declined server-side tool call
settles as done. A server that serves a [capabilities document](capabilities.md) says which of
the two it reads.

A server's own additions to the stream (what django-ag-ui sends, and from which release) are on
its [profile](django-ag-ui-profile.md).
