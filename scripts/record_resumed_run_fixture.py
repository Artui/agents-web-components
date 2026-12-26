#!/usr/bin/env python
"""Record a run that writes, waits for an approval and goes on, into ``tests/fixtures/resumed_run.json``.

Every body is what a real ``AGUIServer`` mount with a run store answers; the script only
chooses the ids, the prompts, the tools and when the model speaks. Run it with the
released server::

    uv run -q --no-project --python 3.12 --with 'django-ag-ui[harness]==0.130.0' python scripts/record_resumed_run_fixture.py

Ids the server mints and timestamps are replaced by stable placeholders. From 0.131.0 a replay's
event ids are one higher, which ``ag_ui_chat_detached_missed_calls.test.ts`` counts.
"""

from __future__ import annotations

import asyncio
import json
import re
import sys
import tempfile
from importlib.metadata import version
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import django
from django.conf import settings

DB = Path(tempfile.mkdtemp()) / "resumed.sqlite3"
settings.configure(
    SECRET_KEY="record",
    DEBUG=False,
    ALLOWED_HOSTS=["*"],
    USE_TZ=True,
    INSTALLED_APPS=[
        "django.contrib.contenttypes",
        "django.contrib.auth",
        "django_spec_agents.contrib.store",
    ],
    DATABASES={"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": str(DB)}},
    MIDDLEWARE=[],
    DEFAULT_AUTO_FIELD="django.db.models.AutoField",
)
django.setup()

from django.core.management import call_command  # noqa: E402
from django.test import AsyncRequestFactory  # noqa: E402
from django_spec_agents.contrib.store.default_conversation_store import (  # noqa: E402
    DefaultConversationStore,
)
from django_spec_agents.contrib.store.default_run_store import DefaultRunStore  # noqa: E402
from django_spec_agents.contrib.store.default_step_store import DefaultStepStore  # noqa: E402
from django_spec_agents.persistence.types.thread_run_status import (  # noqa: E402
    ThreadRunStatus,
)
from django_spec_agents.policy.guard.types.tool_guard_config import (  # noqa: E402
    ToolGuardConfig,
)
from pydantic_ai.models.function import AgentInfo, DeltaToolCall, FunctionModel  # noqa: E402

from django_ag_ui import ToolRegistry, tool  # noqa: E402
from django_ag_ui.agent.agui_server import AGUIServer  # noqa: E402
from django_ag_ui.config.build_ag_ui_config import build_ag_ui_config  # noqa: E402

OUT = Path(__file__).resolve().parent.parent / "tests" / "fixtures" / "resumed_run.json"
SSE = {"Accept": "text/event-stream"}
USER = SimpleNamespace(is_authenticated=True, pk=1, username="owner")
THREAD = "t4"


class _Factory(AsyncRequestFactory):
    """Every request carries the logged-in owner the stores scope threads to."""

    def request(self, **request: Any) -> Any:
        built = super().request(**request)
        built.user = USER
        return built


class _Gate:
    """One tool call a step, by which have answered since the prompt; the last answer waits."""

    def __init__(self) -> None:
        self.release = asyncio.Event()

    def model(self) -> FunctionModel:
        async def stream_fn(messages: list, info: AgentInfo) -> Any:
            parts = [p for m in messages for p in getattr(m, "parts", [])]
            asked = max(i for i, p in enumerate(parts) if p.part_kind == "user-prompt")
            done = [p.tool_name for p in parts[asked:] if p.part_kind == "tool-return"]
            steps = (
                [("look_up", "call-0", '{"invoice": "invoice-7"}')]
                if "look" in parts[asked].content
                else [
                    ("add_note", "call-1", '{"text": "Deleting invoice-7"}'),
                    ("delete_invoice", "call-2", '{"target": "invoice-7"}'),
                    ("send_receipt", "call-3", '{"target": "invoice-7"}'),
                ]
            )
            if len(done) < len(steps):
                name, call_id, args = steps[len(done)]
                yield {0: DeltaToolCall(name=name, json_args=args, tool_call_id=call_id)}
                return
            if len(steps) == 1:
                yield "It is unpaid."
                return
            yield "Deleted,"
            await self.release.wait()
            yield " and the receipt is sent."

        return FunctionModel(stream_function=stream_fn)


def _server(gate: _Gate, *, receipt_waits: bool = False) -> AGUIServer:
    registry = ToolRegistry()

    @tool(registry)
    def look_up(invoice: str) -> str:
        """Look an invoice up."""
        return f"{invoice} is unpaid"

    @tool(registry)
    def add_note(text: str) -> str:
        """Write a note on the ledger."""
        return "noted"

    @tool(registry, destructive=True)
    def delete_invoice(target: str) -> str:
        """Delete an invoice."""
        return f"deleted {target}"

    @tool(registry, destructive=receipt_waits)
    def send_receipt(target: str) -> str:
        """Send the receipt of a deletion."""
        return f"sent for {target}"

    return AGUIServer(
        registry,
        model=gate.model(),
        csrf_exempt=True,
        conversation_store=DefaultConversationStore(),
        run_store=DefaultRunStore(),
        step_store=DefaultStepStore,
        config=build_ag_ui_config(
            heartbeat_seconds=0,
            run_timeout_seconds=300,
            tool_guard=ToolGuardConfig(enabled=True),
        ),
    )


def _route(server: AGUIServer, name: str) -> Any:
    patterns, _, _ = server.urls
    return next(p for p in patterns if p.name == name).callback


def _body(run_id: str, messages: list[dict[str, Any]], **extra: Any) -> bytes:
    payload = {
        "threadId": THREAD,
        "runId": run_id,
        "state": {},
        "messages": messages,
        "tools": [],
        "context": [],
        "forwardedProps": {"detach": True},
    }
    return json.dumps({**payload, **extra}).encode()


def _user(run_id: str, content: str) -> dict[str, Any]:
    return {"id": f"u-{run_id}", "role": "user", "content": content}


async def _start(server: AGUIServer, body: bytes) -> Any:
    request = _Factory().post("/agent/", data=body, content_type="application/json")
    return await _route(server, "endpoint")(request)


async def _read_until(stream: Any, needle: str | None) -> str:
    seen = ""
    async for chunk in stream:
        seen += chunk if isinstance(chunk, str) else chunk.decode()
        if needle is not None and needle in seen:
            return seen
    if needle is None:
        return seen
    raise AssertionError(f"never saw {needle!r} in {seen}")


async def _drain(response: Any, needle: str | None = None) -> str:
    return await asyncio.wait_for(_read_until(response.streaming_content, needle), 20)


async def _settled() -> None:
    request = _Factory().get("/")
    for _ in range(500):
        state = await DefaultRunStore().get(THREAD, request=request)
        if state is not None and state.status is not ThreadRunStatus.RUNNING:
            return
        await asyncio.sleep(0.01)
    raise AssertionError("the run never settled")


async def _events(server: AGUIServer, query: str, **headers: str) -> Any:
    request = _Factory().get(f"/agent/threads/{THREAD}/events/{query}", headers=headers)
    return await _route(server, "thread_events")(request, thread_id=THREAD)


def _answer(response: Any) -> dict[str, Any]:
    if getattr(response, "streaming", False):
        raise AssertionError("a stream where a JSON answer was expected")
    return {"status": response.status_code, "body": json.loads(response.content)}


async def _stands(server: AGUIServer) -> dict[str, Any]:
    """How the server says the thread stands: its row, its run log's page and its stored detail."""
    listed = await _route(server, "threads")(_Factory().get("/agent/threads/"))
    rows = json.loads(listed.content)["threads"]
    request = _Factory().get(f"/agent/threads/{THREAD}/")
    detail = await _route(server, "thread")(request, thread_id=THREAD)
    return {
        "row": next(row for row in rows if row["thread_id"] == THREAD),
        "page": _answer(await _events(server, "?after=0&limit=1")),
        "detail": _answer(detail),
    }


async def _stored() -> list[dict[str, Any]]:
    stored = await DefaultConversationStore().load(THREAD, request=_Factory().get("/"))
    return stored.messages


async def record() -> dict[str, Any]:
    gate = _Gate()
    server = _server(gate)
    await _drain(await _start(server, _body("r6", [_user("r6", "Please look at invoice 7")])))
    await _settled()
    before = await _stands(server)
    asked = [*(await _stored()), _user("r7", "Please delete invoice 7")]
    parked_run = await _drain(await _start(server, _body("r7", asked)))
    await _settled()
    parked = await _stands(server)
    [interrupt] = parked["row"]["interrupts"]
    resume = [
        {"interruptId": interrupt["id"], "status": "resolved", "payload": {"approved": True}}
    ]
    history = await _stored()
    resumed = await _start(server, _body("r8", history, resume=resume))
    opened = await _drain(resumed, "Deleted,")
    running = await _stands(server)
    replay = await _events(server, "?after=0", **SSE)
    replayed = await _drain(replay, "MESSAGES_SNAPSHOT")
    busy = _answer(await _start(server, _body("r9", history, resume=resume)))
    gate.release.set()
    resumed_run = opened + await _drain(resumed)
    replayed += await _drain(replay)
    await _settled()
    after = await _stands(server)
    again = await _start(server, _body("r10", history, resume=resume))
    second = (
        {"status": again.status_code, "stream": await _drain(again)}
        if getattr(again, "streaming", False)
        else _answer(again)
    )
    return {
        "generator": "scripts/record_resumed_run_fixture.py",
        "djangoAgUi": version("django-ag-ui"),
        "djangoSpecAgents": version("django-spec-agents"),
        "agUiProtocol": version("ag-ui-protocol"),
        "canonicalized": ["uuid ids", "timestamps, order kept"],
        "before": before,
        "parkedRun": parked_run,
        "parked": parked,
        "resumeSent": resume,
        "resumedRun": resumed_run,
        "resumedReplay": replayed,
        "running": running,
        "after": after,
        "answeredWhileRunning": busy,
        "answeredAfter": second,
    }


def _normalise(text: str) -> str:
    seen: dict[str, str] = {}

    def stable(match: re.Match[str]) -> str:
        return seen.setdefault(match.group(0), f"id-{len(seen) + 1}")

    text = re.sub(
        r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", stable, text
    )
    text = re.sub(r'(\\?"timestamp\\?": ?)\d+', r"\g<1>0", text)
    stamp = r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:\+00:00|Z)"
    times = {
        t: f"2026-01-01T00:00:{i:02d}.000000+00:00"
        for i, t in enumerate(sorted(set(re.findall(stamp, text))))
    }
    return re.sub(stamp, lambda m: times[m.group(0)], text)


if __name__ == "__main__":
    call_command("migrate", verbosity=0)
    recorded = asyncio.run(record())
    OUT.write_text(_normalise(json.dumps(recorded, indent=2)) + "\n")
    sys.stdout.write(f"wrote {OUT.name}\n")
