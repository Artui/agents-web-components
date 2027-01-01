"""Record django-ag-ui's answers mount into ``tests/fixtures/answers.json``.

Every body is what the released ``AnswersServer`` answers: the GET's 404, a
POST's stream, the stored answer, a running one, the 409 and the replay of
``answers/<skill>/events/``, for a per-principal skill and a shared one (whose
bodies say ``can_regenerate: false`` and whose regenerate answers 403). Nothing
is typed by hand. It reuses django-ag-ui's own test helpers, so it runs from a
checkout of the released tag, with the published wheel installed over it::

    git -C ../django-ag-ui worktree add --detach ../dag-0102 v0.102.0
    cp scripts/record_answer_fixtures.py ../dag-0102/
    (cd ../dag-0102 && uv sync -q && uv pip install --reinstall --no-deps django-ag-ui==0.102.0 \
        && ANSWER_FIXTURE=<this repository>/tests/fixtures/answers.json \
        .venv/bin/python -m pytest record_answer_fixtures.py -p no:cacheprovider --no-cov -q)

``-k cancelled`` records only runs that outlive their request (``detach=True``) and are
cancelled while they write, each followed through ``events/`` as by a second tab: one with
nothing stored, then a regenerate of a stored answer. Each takes the server about ten
seconds. A release that ends such a stream with a ``cancelled`` outcome (0.151.0 and later)
writes ``tests/fixtures/cancelled_outcome_answer.json``; an older one writes
``cancelled_answer.json``. Ids and timestamps change on each run, so regenerate and diff
rather than patch by hand.
"""

from __future__ import annotations

import asyncio
import functools
import json
import os
from importlib.metadata import version
from pathlib import Path
from typing import Any

import pytest
from django.http import HttpRequest
from django.test import AsyncRequestFactory
from django_ag_ui import AnswerSkill, AnswersServer, AnswerSubject
from django_ag_ui.config.build_ag_ui_config import build_ag_ui_config
from django_spec_agents.contrib.store.default_conversation_store import (
    DefaultConversationStore,
)
from django_spec_agents.contrib.store.default_run_store import DefaultRunStore
from django_spec_agents.registry.tool_registry import ToolRegistry
from pydantic_ai.models.function import AgentInfo, FunctionModel
from tests.authed_request_factory import authenticated_user

OUT = Path(os.environ["ANSWER_FIXTURE"])
RECORDED: dict[str, Any] = {
    "generator": "scripts/record_answer_fixtures.py",
    "djangoAgUi": version("django-ag-ui"),
}
SKILL = "explain-event"
SHARED = "explain-shared"


class _Model:
    def __init__(self, text: str, *, hold: bool = False) -> None:
        self.text = text
        self.calls = 0
        self.release = asyncio.Event()
        if not hold:
            self.release.set()

    def model(self) -> FunctionModel:
        async def stream_fn(messages: list[Any], info: AgentInfo) -> Any:
            self.calls += 1
            words = self.text.split(" ")
            for i, word in enumerate(words):
                yield word + (" " if i < len(words) - 1 else "")
            await self.release.wait()

        return FunctionModel(stream_function=stream_fn)


class _Subjects:
    def __call__(self, request: HttpRequest, subject_id: str) -> AnswerSubject | None:
        if subject_id != "42":
            return None
        return AnswerSubject("Event 42", "v1", None)


class _Public:
    def __call__(self, subject_id: str) -> AnswerSubject | None:
        if subject_id != "42":
            return None
        return AnswerSubject("Event 42", "v1", None, id="event:42")


def _server(
    model: _Model, run_store: Any, conv_store: Any, *, detach: bool = False
) -> AnswersServer:
    skill = AnswerSkill(SKILL, "Explain event {label}.", _Subjects())
    shared = AnswerSkill(
        SHARED, "Explain event {label}.", _Subjects(), shared_subject=_Public()
    )
    return AnswersServer(
        ToolRegistry(),
        skills=[skill, shared],
        id="board",
        model=model.model(),
        csrf_exempt=True,
        run_store=run_store,
        conversation_store=conv_store,
        detach=detach,
        config=build_ag_ui_config(heartbeat_seconds=0, run_timeout_seconds=300),
    )


def _route(server: AnswersServer, name: str) -> Any:
    patterns, _, _ = server.urls
    pattern = next(p for p in patterns if p.name == name)
    return functools.partial(pattern.callback, **pattern.default_args)


def _request(
    method: str, path: str, body: Any = None, headers: Any = None, pk: int = 1
) -> HttpRequest:
    factory = AsyncRequestFactory()
    if method == "POST":
        request = factory.post(
            path, data=json.dumps(body), content_type="application/json"
        )
    else:
        request = factory.generic(method, path, headers=headers)
    request.user = authenticated_user(pk=pk)
    return request


async def _get(server: AnswersServer, skill: str = SKILL, pk: int = 1) -> Any:
    request = _request("GET", f"/answers/{skill}/?subject=42", pk=pk)
    return await _route(server, "answer")(request, skill=skill)


async def _post(server: AnswersServer, skill: str = SKILL, **body: Any) -> Any:
    body.setdefault("subject", "42")
    request = _request("POST", f"/answers/{skill}/", body)
    return await _route(server, "answer")(request, skill=skill)


async def _events(server: AnswersServer, skill: str = SKILL, pk: int = 1) -> Any:
    request = _request(
        "GET",
        f"/answers/{skill}/events/?subject=42&after=0",
        headers={"Accept": "text/event-stream"},
        pk=pk,
    )
    response = await _route(server, "answer_events")(request, skill=skill)
    assert response["Content-Type"].startswith("text/event-stream"), response.content
    return response


async def _until_idle(server: AnswersServer, skill: str = SKILL) -> None:
    for _ in range(300):
        if json.loads((await _get(server, skill)).content)["status"] != "running":
            return
        await asyncio.sleep(0.01)


async def _raw(response: Any) -> bytes:
    return b"".join([c if isinstance(c, bytes) else c.encode() async for c in response])


def _meta(response: Any) -> dict[str, Any]:
    return {"status": response.status_code, "content_type": response["Content-Type"]}


def _write_json(name: str, response: Any) -> dict[str, Any]:
    body = response.content.decode()
    RECORDED[name] = {**_meta(response), "body": body}
    return json.loads(body)


def _write_sse(name: str, response: Any, raw: bytes) -> None:
    RECORDED[name] = {**_meta(response), "body": raw.decode()}


@pytest.mark.django_db(transaction=True)
async def test_record() -> None:
    run_store, conv_store = DefaultRunStore(), DefaultConversationStore()
    first = _Model("**Event 42** was *created* by the importer.")
    server = _server(first, run_store, conv_store)

    _write_json("get404", await _get(server))

    response = await _post(server)
    _write_sse("postStream", response, await _raw(response))

    for _ in range(300):
        done = await _get(server)
        if json.loads(done.content)["status"] != "running":
            break
        await asyncio.sleep(0.01)
    _write_json("getDone", done)

    _write_json("postCurrent", await _post(server))
    assert first.calls == 1

    held = _Model("**Event 42** was *regenerated*.", hold=True)
    server = _server(held, run_store, conv_store)
    stream = (await _post(server, regenerate=True)).streaming_content
    async for chunk in stream:
        if b"regenerated" in (chunk if isinstance(chunk, bytes) else chunk.encode()):
            break
    _write_json("getRunning", await _get(server))
    _write_json("post409", await _post(server, regenerate=True))

    live = await _events(server)
    live_meta = _meta(live)
    note: dict[str, Any] = {"live_meta": live_meta}
    try:
        live_raw = await asyncio.wait_for(_raw(live), timeout=1.0)
        note["live_terminated_while_held"] = True
        note["live_bytes"] = len(live_raw)
    except TimeoutError:
        note["live_terminated_while_held"] = False
    RECORDED["eventsLiveProbe"] = note

    held.release.set()
    async for _chunk in stream:
        pass
    await _until_idle(server)
    events = await _events(server)
    _write_sse("eventsReplay", events, await _raw(events))

    third = _Model("**Event 42** was *regenerated again*.")
    server = _server(third, run_store, conv_store)
    response = await _post(server, regenerate=True)
    _write_sse("postRegenerate", response, await _raw(response))

    # Reader 1 starts the shared answer; reader 2 finds it running, follows it and reads it.
    shared = _Model("**Event 42** was *explained* for everyone.", hold=True)
    server = _server(shared, run_store, conv_store)
    stream = (await _post(server, SHARED)).streaming_content
    async for chunk in stream:
        if b"everyone" in (chunk if isinstance(chunk, bytes) else chunk.encode()):
            break
    _write_json("sharedGetRunning", await _get(server, SHARED, pk=2))
    shared.release.set()
    async for _chunk in stream:
        pass
    await _until_idle(server, SHARED)
    events = await _events(server, SHARED, pk=2)
    _write_sse("sharedEventsReplay", events, await _raw(events))
    _write_json("sharedGetDone", await _get(server, SHARED, pk=2))
    _write_json("sharedPost403", await _post(server, SHARED, regenerate=True))
    assert shared.calls == 1
    OUT.write_text(json.dumps(RECORDED, indent=2, ensure_ascii=False) + "\n")


async def _cancelled(server: AnswersServer, **body: Any) -> dict[str, Any]:
    """Cancel a run while it writes, and record its own stream and a follower's."""
    response = await _post(server, **body)
    written: list[bytes] = []
    follow: asyncio.Task[bytes] | None = None
    async for chunk in response.streaming_content:
        written.append(chunk if isinstance(chunk, bytes) else chunk.encode())
        if b"short" in written[-1] and follow is None:
            events = await _events(server)
            follow = asyncio.create_task(_raw(events))
            busy = await _post(server, regenerate=True)
            request = _request("POST", f"/answers/{SKILL}/cancel/", {"subject": "42"})
            cancel = await _route(server, "answer_cancel")(request, skill=SKILL)
    assert follow is not None
    followed = await follow
    # With no wait: the element asks as soon as the stream has closed.
    after = await _get(server)
    return {
        "busy": busy,
        "cancel": cancel,
        "stream": (response, b"".join(written)),
        "follow": (events, followed),
        "after": after,
    }


@pytest.mark.django_db(transaction=True)
async def test_record_cancelled() -> None:
    RECORDED.clear()
    RECORDED["generator"] = "scripts/record_answer_fixtures.py"
    RECORDED["djangoAgUi"] = version("django-ag-ui")
    run_store, conv_store = DefaultRunStore(), DefaultConversationStore()

    def held() -> AnswersServer:
        model = _Model("**Event 42** was *cut short*.", hold=True)
        return _server(model, run_store, conv_store, detach=True)

    first = await _cancelled(held())
    _write_json("post409", first["busy"])
    _write_json("cancel202", first["cancel"])
    _write_sse("cancelledStream", *first["stream"])
    _write_sse("cancelledFollow", *first["follow"])
    assert first["after"].status_code == 404, first["after"].content
    _write_json("get404", first["after"])

    whole = _Model("**Event 42** was *created* by the importer.")
    server = _server(whole, run_store, conv_store, detach=True)
    await _raw(await _post(server))
    await _until_idle(server)
    again = await _cancelled(held(), regenerate=True)
    _write_sse("regenerateStream", *again["stream"])
    _write_sse("regenerateFollow", *again["follow"])
    assert again["after"].status_code == 200, again["after"].content
    _write_json("getKept", again["after"])

    ended = b'"outcome":{"type":"cancelled"}' in first["stream"][1]
    name = "cancelled_outcome_answer.json" if ended else "cancelled_answer.json"
    OUT.with_name(name).write_text(
        json.dumps(RECORDED, indent=2, ensure_ascii=False) + "\n"
    )
