# The server contract

The web component speaks to a server over one contract, and this package owns it: the pages in
this section, a JSON Schema beside each surface that has bodies, and one version number. A server
conforms to the contract; it does not define it. django-ag-ui is one conforming server and
go-services another, and neither is privileged: what one server sets beyond the contract lives on
its profile page ([django-ag-ui's](django-ag-ui-profile.md)), which links back here.

## Surfaces

A surface is one set of routes the chat reaches, gated by its own attribute: a chat without the
attribute sends no request there. The run is the one surface every server serves. A server names
the others it serves in its [capabilities document](capabilities.md).

| Surface | Gate | Level | Page | Schema |
| --- | --- | --- | --- | --- |
| `run` | `endpoint` | 0 | [The run](run.md) | AG-UI's own |
| `threads` (`read/`, `children/`) | `data-threads-url` | 1 | [The threads contract](threads.md) | [`threads.schema.json`](threads.schema.json) |
| `thread-runs` (`events/`, `cancel/`, `tasks/`) | reached through `threads` | 2 | [The thread-runs contract](thread-runs.md) | [`thread-runs.schema.json`](thread-runs.schema.json) |
| `runs` (`resume/`, `fork/`) | `data-runs-url` | 2 | [The runs contract](runs.md) | [`runs.schema.json`](runs.schema.json) |
| `attachments` | `data-attachments-url` | 3 | [The attachments contract](attachments.md) | [`attachments.schema.json`](attachments.schema.json) |
| `transcribe` | `data-transcribe-url` | 3 | [The transcribe contract](transcribe.md) | [`transcribe.schema.json`](transcribe.schema.json) |
| `tools` | `data-tools-url` | 3 | [The tools contract](tools.md) | [`tools.schema.json`](tools.schema.json) |
| `skills` | `data-skills-url` | 3 | [The skills contract](skills.md) | [`skills.schema.json`](skills.schema.json) |
| `skill-editor` | `data-skill-editor-url` | 4 | [The skill editor contract](skill-editor.md) | [`skill-editor.schema.json`](skill-editor.schema.json) |
| `routines` | `data-routines-url` | 4 | [The routines contract](routines.md) | [`routines.schema.json`](routines.schema.json) |
| `connectors` | `data-connectors-url` | 4 | [The connectors contract](connectors.md) | [`connectors.schema.json`](connectors.schema.json) |
| `mcp-apps` | `registerMcpApps({url})` | 4 | [The MCP Apps bridge contract](mcp-apps.md) | [`mcp-apps.schema.json`](mcp-apps.schema.json) |

Two documents and three more surfaces sit beside the levels: the [capabilities document](capabilities.md)
(`data-capabilities-url`, schema [`capabilities.schema.json`](capabilities.schema.json)), and
the [agents directory and inbox](agents.md) (`data-agents-url`, `data-inbox-url`, schema
[`agents.schema.json`](agents.schema.json)), [answers](answers.md) (`<ag-ui-answer src>`, schema
[`answers.schema.json`](answers.schema.json)) and [widgets](widgets.md) (`data-widgets-url`, schema
[`widgets.schema.json`](widgets.schema.json)), which belong to other elements. `<ag-ui-widget>`
reads one saved widget, `<ag-ui-widgets>` the list of them, and a chat with `registerA2ui` saves one.
[Mentions](mentions.md) (`data-mentions-url`, schema [`mentions.schema.json`](mentions.schema.json))
are what the composer's [menu](../mentions.md) offers, to name a person or a conversation in a
message. [Named agents](named-agents.md) (`data-named-agents-url`, schema
[`named-agents.schema.json`](named-agents.schema.json)) are the agents people create, edit and turn off. That
surface is described ahead of the element that will read it: no attribute of that name works on a page yet.

## Levels

A level is a label for a page and for conformance; the capabilities document declares surfaces,
never a level. Each level adds surfaces to the one below.

- **Level 0**: the AG-UI run POST at `endpoint`, and nothing else. A bare
  `<ag-ui-chat endpoint>` sends no other request.
- **Level 1**: `threads`, the conversation list and its history.
- **Level 2**: `thread-runs` and `runs`, runs that outlive the page.
- **Level 3**: `attachments`, `transcribe`, `tools` and `skills`, what the composer offers.
- **Level 4**: `skill-editor`, `routines`, `connectors` and `mcp-apps`, the editors and apps.

## Version

The current contract version is **1**. It is an integer, the same as `CONTRACT_VERSION` in the
source and the `contractVersion` a [capabilities document](capabilities.md) declares. The release
of this package that changes a required part of the contract raises it by one; a release that
adds a surface's schema or an optional key, or changes only wording, does not. Retyping or
removing an optional key does not raise it either. Adding a surface beside the levels (level
`null`, gated by an attribute no other surface uses) does not either, since a server that does not serve it still
conforms; adding one at a numbered level does, because it unseats every server at that level.
Adding an optional route to a surface (`"optional": true` in the route map, a route a server may
answer `404` or `405` and still conform) does not either, at any level; adding a route a server
must serve does.

`docs/contract/versions.json` records the version and a hash of each schema, taken over its
required part: titles, descriptions and every property its object does not require are left out.
A key required only under a condition (`then`, `oneOf` and the like) counts as required, and so
does everything in the condition itself. A new `$defs` entry changes the hash, so an optional
key's shape is stated where the key is. `scripts/check-contract` runs in CI and fails when the
required part of a schema recorded on `main` changed, or the schema went away, and the version did
not rise. It hashes the route map whole too, `surfaces.json`, less any surface that `main`'s map
lacks and that sits at level `null` behind a gate no existing surface uses, and less any route
marked optional that `main`'s surface did not list. A surface added at a numbered level, with no
level, or behind a gate an existing surface uses, a route added without `"optional": true`, any
other change to or removal of an existing surface or route (making a route optional included), and
a route map deleted, needs the bump. Against a bare `--base-file`, which carries the
map's hash alone, the whole map is compared.

## Schemas

Each schema is hand-written JSON Schema (draft 2020-12) of what the component reads: the keys it
requires, and the type of each optional key the schema states. Every object allows other keys (`additionalProperties: true`), so a server's
additions never fail validation. A surface with several bodies keeps each under `$defs`
(`threads.schema.json#/$defs/row`), referenced by that pointer.

The schemas ship in the npm package as `docs/contract/*.schema.json`, and each one's `$id` is its
raw-GitHub URL on `main`, so a server can pin the package and validate against the version it
installed.

## Conformance

A conforming server records its own answers from its own encoder and validates them against these
schemas. This package does so for django-ag-ui: `scripts/record_*.py` record fixtures from the
release on PyPI into `tests/fixtures/`, and a test validates each body against its schema and
feeds it to the component's parser. A fixture change is regenerated and diffed, never edited by
hand.

A server's author checks a running server with the [conformance kit](conformance.md):
`agui-conformance`, a command in this package, takes the server's URLs under the element's
attribute names, sends each configured surface's requests (writes only with `--writes`),
validates every answer against this release's schemas and the run's stream against AG-UI's, and
reports each surface and the level reached. Which route answers which `$defs` is in the route map,
[`surfaces.json`](surfaces.json), shipped beside the schemas and hashed with them in
`versions.json`, so a newly required route raises the version as a schema change does. The same
checks are a library, `validateBody` and `probe` from
`@artooi/agents-web-components/conformance`, for a server's own tests in Node.
