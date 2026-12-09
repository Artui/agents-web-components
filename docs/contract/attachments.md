# The attachments contract

`data-attachments-url` points the chat's composer at a server that stores the files a user
attaches. This page is the contract that server answers: what `uploadAttachment` (the composer's
built-in upload handler) sends, and what it reads from the answer. It is written from one
conforming server, django-ag-ui ([its profile](django-ag-ui-profile.md)). Its schema is
[`attachments.schema.json`](attachments.schema.json), and it states only the required part.

Every example below is quoted from `tests/fixtures/attachments.json`, recorded by
`scripts/record_attachments_fixture.py` against django-ag-ui installed from PyPI.

## The promise

Declaring `attachments` promises more than the upload route: **the run reads
`metadata.attachments`**. The chat sends each uploaded file's ref on the user message, under
`metadata.attachments`, and a server that serves this surface tells its agent about those files
from there. A server that stores uploads but never reads that key accepts the file and never tells
the agent it was attached. In a [capabilities document](capabilities.md), naming `attachments` in
`surfaces` is that promise; [the run](run.md) lists the key with the other extras that ride on it.

`metadata` is where the refs travel because `@ag-ui/client` 1.0 strips every message key its schema
does not declare ([why](../extensions.md#why-metadata-not-message-keys)). A conversation stored by
an older release of this package has them at the top level of the message, so a reader takes
`metadata.attachments` first and falls back to the top level, as django-ag-ui does.

## Routes

`<url>` is the attribute's value, used as it is. Every request carries the host's
[headers and credentials](../authentication.md); the upload goes over `XMLHttpRequest` for its
progress events, so the cookie policy is its two-state `withCredentials` (set for `"include"`
only).

| Route | Answers | Required by the component |
| --- | --- | --- |
| `POST <url>`, multipart, the file under `file` | `201` a ref; a refusal with `{"error"}` | yes: the upload |
| `GET <url><id>/` | the bytes | no: the component never fetches it |
| `DELETE <url><id>/` | `204` | no: the component never deletes |

The component reads only the upload's answer. django-ag-ui also serves the download and the
delete under `<url><id>/`, scoped to the uploader; neither has a JSON body to record.

## A ref

| Key | Type | Meaning |
| --- | --- | --- |
| `id` | string | The opaque handle the agent reads the file by. |
| `name` | string | The file name, shown on the chip. |
| `mime` | string | The content type; a hint, the server is authoritative. |
| `size` | number | Bytes. |
| `url` | string, optional | Where the file can be fetched. Kept on the ref and sent with it; the component draws nothing from it. |

Any `2xx` is a success. A body missing any of the four required keys, or typed otherwise, fails
the upload: the chip shows an error and nothing rides on the message. As recorded:

```json
{
  "status": 201,
  "body": {
    "id": "00000000000000000000000000000001",
    "name": "notes.txt",
    "mime": "text/plain",
    "size": 10
  }
}
```

With `url`, which django-ag-ui sends when the store sets one:

```json
{
  "status": 201,
  "body": {
    "id": "00000000000000000000000000000002",
    "name": "chart.png",
    "mime": "image/png",
    "size": 8,
    "url": "/agent/attachments/00000000000000000000000000000002/"
  }
}
```

## Refusals

Any other status fails the upload, and the chip shows the body's `error` when it is a string
(otherwise `upload failed (<status>)`). As recorded, a request with no file under `file`, a file
over the server's limit, a type outside its allowlist, and a caller who is not signed in:

```json
{
  "status": 400,
  "body": {
    "error": "a single file under the 'file' field is required"
  }
}
```

```json
{
  "status": 413,
  "body": {
    "error": "file exceeds the 64-byte limit"
  }
}
```

```json
{
  "status": 415,
  "body": {
    "error": "content type 'text/html' is not allowed"
  }
}
```

```json
{
  "status": 401,
  "body": {
    "error": "authentication required"
  }
}
```

A signed-in caller the server's own rule turns away gets `403`:

```json
{
  "status": 403,
  "body": {
    "error": "forbidden"
  }
}
```

django-ag-ui's view mounted over no store answers every upload `410`. `AGUIServer` mounts no
`attachments/` route at all without a store, so the upload meets the framework's `404`, and its
[capabilities document](capabilities.md) leaves `attachments` out of `surfaces`:

```json
{
  "status": 410,
  "body": {
    "error": "attachments are disabled"
  }
}
```

A `GET` of an unknown or another user's id on the item route answers `404`; a `DELETE` answers
`204` whatever the id:

```json
{
  "status": 404,
  "body": {
    "error": "not found"
  }
}
```
