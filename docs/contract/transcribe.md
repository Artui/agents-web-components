# The transcribe contract

`data-transcribe-url` gives the chat's composer a mic button that records a clip and has a server
turn it into text. This page is the contract that server answers: what `transcribeAudio` (the
built-in transcription handler) sends, and what it reads from the answer. It is written from one
conforming server, django-ag-ui ([its profile](django-ag-ui-profile.md)). Its schema is
[`transcribe.schema.json`](transcribe.schema.json), and it states only the required part.

Every example below is quoted from `tests/fixtures/transcribe.json`, recorded by
`scripts/record_transcribe_fixture.py` against django-ag-ui installed from PyPI. The transcript
itself comes from a stand-in backend: its words are the provider's, its shape is the server's.

## The route

`<url>` is the attribute's value, used as it is. The request carries the host's
[headers and credentials](../authentication.md).

| Route | Answers | Required by the component |
| --- | --- | --- |
| `POST <url>`, multipart, the clip under `audio` | `2xx` `{"text"}`; a refusal with `{"error"}` | yes |

The clip goes as one file named `recording.webm`, with the type the browser recorded in; a server
reads the type, not the name. The audio is the server's to discard: nothing in this contract
stores it.

## The transcript

| Key | Type | Meaning |
| --- | --- | --- |
| `text` | string | The words, written into the composer for the user to send. |

A body without a string `text` fails the clip. As recorded:

```json
{
  "status": 200,
  "body": {
    "text": "Summarise the open tickets."
  }
}
```

## Refusals

Any status outside `2xx` fails the clip, and the mic button shows the body's `error` when it is a
string (otherwise `transcription failed (<status>)`). As recorded, a request with no clip under
`audio`, a clip over the server's limit, a type outside its allowlist, and a caller who is not
signed in:

```json
{
  "status": 400,
  "body": {
    "error": "a single file under the 'audio' field is required"
  }
}
```

```json
{
  "status": 413,
  "body": {
    "error": "audio exceeds the 64-byte limit"
  }
}
```

```json
{
  "status": 415,
  "body": {
    "error": "content type 'video/mp4' is not allowed"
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

A server that limits how often a caller transcribes answers `429`. django-ag-ui adds the wait in
seconds, as `retry_after` and the `Retry-After` header; the component shows only `error`:

```json
{
  "status": 429,
  "body": {
    "error": "rate limited",
    "retry_after": 60
  }
}
```

django-ag-ui's view mounted over no transcription backend answers `410`. `AGUIServer` mounts no
`transcribe/` route at all without a backend, so the clip meets the framework's `404`, and its
[capabilities document](capabilities.md) leaves `transcribe` out of `surfaces`:

```json
{
  "status": 410,
  "body": {
    "error": "transcription is disabled"
  }
}
```
