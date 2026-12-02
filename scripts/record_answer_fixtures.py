"""Record django-ag-ui's answers mount into ``tests/fixtures/answers.json``.

Every body is what the released ``AnswersServer`` answers: the GET's 404, a
POST's stream, the stored answer, a running one, the 409 and the run log's
replay. Nothing is typed by hand. It reuses django-ag-ui's own test helpers,
so it runs from a checkout of the released tag::

    git -C ../django-ag-ui worktree add --detach ../dag-0930 v0.93.0
    cp scripts/record_answer_fixtures.py ../dag-0930/
    (cd ../dag-0930 && uv sync -q && ANSWER_FIXTURE=<this repository>/tests/fixtures/answers.json \
        uv run pytest record_answer_fixtures.py -p no:cacheprovider --no-cov -q)

Ids and timestamps
change on each run, so regenerate and diff rather than patch by hand.
"""

from __future__ import annotations

import asyncio
import json
import os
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
    "djangoAgUi": "0.93.0",
}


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


def _server(model: _Model, run_store: Any, conv_store: Any) -> AnswersServer:
    skill = AnswerSkill("explain-event", "Explain event {label}.", _Subjects())
    return AnswersServer(
        ToolRegistry(),
        skills=[skill],
        model=model.model(),
        csrf_exempt=True,
        run_store=run_store,
        conversation_store=conv_store,
        config=build_ag_ui_config(heartbeat_seconds=0, run_timeout_seconds=300),
    )


def _route(server: AnswersServer, name: str) -> Any:
    patterns, _, _ = server.urls
    return next(p for p in patterns if p.name == name).callback


def _request(
    method: str, path: str, body: Any = None, headers: Any = None
) -> HttpRequest:
    factory = AsyncRequestFactory()
    if method == "POST":
        request = factory.post(
            path, data=json.dumps(body), content_type="application/json"
        )
    else:
        request = factory.generic(method, path, headers=headers)
    request.user = authenticated_user(pk=1)
    return request


async def _get(server: AnswersServer) -> Any:
    request = _request("GET", "/answers/explain-event/?subject=42")
    return await _route(server, "answer")(request, skill="explain-event")


async def _post(server: AnswersServer, **body: Any) -> Any:
    body.setdefault("subject", "42")
    request = _request("POST", "/answers/explain-event/", body)
    return await _route(server, "answer")(request, skill="explain-event")


async def _events(server: AnswersServer, thread_id: str) -> Any:
    request = _request(
        "GET",
        "/answers/threads/x/events/?after=0",
        headers={"Accept": "text/event-stream"},
    )
    return await _route(server, "thread_events")(request, thread_id=thread_id)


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
    body = _write_json("getDone", done)
    thread_id = body["thread_id"]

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

    live = await _events(server, thread_id)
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
    for _ in range(300):
        if json.loads((await _get(server)).content)["status"] != "running":
            break
        await asyncio.sleep(0.01)
    events = await _events(server, thread_id)
    _write_sse("eventsReplay", events, await _raw(events))

    third = _Model("**Event 42** was *regenerated again*.")
    server = _server(third, run_store, conv_store)
    response = await _post(server, regenerate=True)
    _write_sse("postRegenerate", response, await _raw(response))
    OUT.write_text(json.dumps(RECORDED, indent=2, ensure_ascii=False) + "\n")
