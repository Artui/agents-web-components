#!/usr/bin/env python
"""Record what django-ag-ui sends a client that rejoins a run into ``tests/fixtures/rejoin.json``.

Each entry holds what the client streamed before it left and the replay it is sent, read from
``?after=0`` as ``DetachedHttpAgent`` reads it. The model thinks and pushes a chart, since a
client holds both in messages a server need not list. Run it with the released server::

    uv run -q --no-project --python 3.12 --with 'django-ag-ui[harness]==0.130.0' python scripts/record_rejoin_fixture.py

From 0.131.0 a replay's event ids are one higher, which the missed-calls tests count, and its
snapshot drops the activities it does not list. A test in ``agui_client_rejoin.test.ts`` answers
an ordinary run with a replay, which no server does, so it then loses its chart.
"""

from __future__ import annotations

import asyncio
import json
import sys
from datetime import timedelta
from importlib.metadata import version
from typing import Any

from record_detached_fixture import (
    SSE,
    _body,
    _chunks_until,
    _drain,
    _events,
    _Factory,
    _normalise,
    _settled,
    _start,
    _user,
    OUT as DETACHED,
)

from django.core.management import call_command
from django_spec_agents.contrib.store.default_conversation_store import DefaultConversationStore
from django_spec_agents.contrib.store.default_run_store import DefaultRunStore
from django_spec_agents.persistence.types.run_outcome import RunOutcome
from django_spec_agents.registry.tool_registry import ToolRegistry
from django_spec_agents.registry.types.tool_spec import ToolSpec
from pydantic_ai import ToolReturn
from pydantic_ai.models.function import AgentInfo, DeltaThinkingPart, DeltaToolCall, FunctionModel

from django_ag_ui.agent.agui_server import AGUIServer
from django_ag_ui.agent.chart_activity import chart_activity
from django_ag_ui.agent.types.chart_series import ChartSeries
from django_ag_ui.agent.types.chart_spec import ChartSpec
from django_ag_ui.config.build_ag_ui_config import build_ag_ui_config

OUT = DETACHED.with_name("rejoin.json")


def draw_sales() -> ToolReturn:
    """Draw the sales chart."""
    spec = ChartSpec(labels=("Q1", "Q2"), series=(ChartSeries("Sales", (3, 5)),), title="Sales")
    return ToolReturn("drawn", metadata=[chart_activity(spec, chart_id="chart-sales")])


class _Model:
    """Thinks, draws a chart if ``draws``, answers, and waits mid-answer until released."""

    def __init__(self, *, draws: bool = False, fails: bool = False, open_: bool = False) -> None:
        self.release = asyncio.Event()
        self.draws, self.fails = draws, fails
        if open_:
            self.release.set()

    def server(self) -> AGUIServer:
        tools = ToolRegistry()
        tools.register(ToolSpec(name="draw_sales", fn=draw_sales, description="Draw sales."))
        return AGUIServer(
            tools,
            model=FunctionModel(stream_function=self.stream),
            csrf_exempt=True,
            conversation_store=DefaultConversationStore(),
            run_store=DefaultRunStore(),
            config=build_ag_ui_config(heartbeat_seconds=0, run_timeout_seconds=300),
        )

    async def stream(self, messages: list[Any], info: AgentInfo) -> Any:
        drawn = messages[-1].parts[-1].part_kind == "tool-return"
        yield {0: DeltaThinkingPart(content="Now the words." if drawn else "Let me think.")}
        if self.draws and not drawn:
            yield {1: DeltaToolCall(name="draw_sales", json_args="{}", tool_call_id="call-draw")}
            return
        yield "partial answer"
        await self.release.wait()
        if self.fails:
            raise RuntimeError("the model stopped")
        yield " and the rest"


async def _turn(thread: str, run: str, text: str, **model: bool) -> str:
    """A run streamed to its end, posted as a client holding the stored thread posts it."""
    body = _body(thread, run, [*await _stored(thread), _user(run, text)])
    server = _Model(open_=True, **model).server()
    streamed = await _drain((await _start(server, body)).streaming_content)
    await _settled(thread)
    return streamed


async def _stored(thread: str) -> list[dict[str, Any]]:
    kept = await DefaultConversationStore().load(thread, request=_Factory().get("/"))
    return [] if kept is None else kept.messages


async def _rejoined(
    thread: str, *, second: bool = True, here: bool = True, **model: bool
) -> dict[str, Any]:
    """The last run of ``thread``, left mid-answer and joined, in its process or in another."""
    drew = await _turn(thread, f"{thread}-1", "Draw it", draws=True) if second else None
    left = _Model(**model)
    server, run = left.server(), f"{thread}-2"
    posted = _body(thread, run, [*await _stored(thread), _user(run, "Tell me the rest")])
    stream = (await _start(server, posted)).streaming_content
    live = await _chunks_until(stream, "partial answer")
    await stream.aclose()
    reader = server if here else _Model().server()
    replay = (await _events(reader, thread, "?after=0", **SSE)).streaming_content
    opened = await _chunks_until(replay, "MESSAGES_SNAPSHOT")
    left.release.set()
    tail = await _drain(replay)
    await _settled(thread)
    ended = await _drain((await _events(reader, thread, "?after=0", **SSE)).streaming_content)
    return {
        **({} if drew is None else {"drew": drew}),
        "live": live,
        "replay": opened + tail,
        "ended": ended,
        "stored": await _stored(thread),
    }


async def _logless() -> dict[str, Any]:
    """A run that was claimed and stopped before it logged anything, and a thread with none."""
    server = _Model().server()
    runs, request = DefaultRunStore(), _Factory().get("/")
    await runs.claim("t-logless", "t-logless-r", request=request, lease=timedelta(seconds=0))
    await runs.finish("t-logless", "t-logless-r", RunOutcome.ERROR, request=request)
    replay = await _events(server, "t-logless", "?after=0", **SSE)
    never = await _events(server, "t-never", "?after=0", **SSE)
    return {
        "logless": await _drain(replay.streaming_content),
        "neverRan": {"status": never.status_code, "body": json.loads(never.content)},
    }


async def record() -> dict[str, Any]:
    return {
        "generator": "scripts/record_rejoin_fixture.py",
        "djangoAgUi": version("django-ag-ui"),
        "canonicalized": ["uuid ids", "timestamps"],
        "firstTurn": await _rejoined("t-first", second=False, draws=True),
        "secondTurn": await _rejoined("t-second"),
        "elsewhere": await _rejoined("t-else", here=False),
        "failed": await _rejoined("t-failed", fails=True),
        **(await _logless()),
    }


if __name__ == "__main__":
    call_command("migrate", verbosity=0)
    recorded = asyncio.run(record())
    OUT.write_text(_normalise(json.dumps(recorded, indent=2)) + "\n")
    sys.stdout.write(f"wrote {OUT.name}\n")
