#!/usr/bin/env python
from __future__ import annotations

import asyncio
import json
import re
import sys
import tempfile
from collections.abc import AsyncIterator, Awaitable, Callable
from importlib.metadata import version
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import anyio
import django
from django.conf import settings

RUN = "PYDANTIC_AI_NO_BANNER=1 uv run -q --no-project --python 3.12 --with 'django-ag-ui[harness]==0.114.0' --with 'django-spec-agents==0.57.0' --with 'pydantic-ai-harness==0.81.0' --with 'pydantic-ai-slim==2.81.0' python scripts/record_subagent_stop_fixture.py"  # noqa: E501

DB = Path(tempfile.mkdtemp()) / "stop.sqlite3"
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
from django_spec_agents.persistence.types.thread_run_status import (  # noqa: E402
    ThreadRunStatus,
)
from django_spec_agents.registry.tool_registry import ToolRegistry  # noqa: E402
from pydantic_ai import Agent  # noqa: E402
from pydantic_ai.messages import ModelMessage  # noqa: E402
from pydantic_ai.models.function import AgentInfo, DeltaToolCall, FunctionModel  # noqa: E402
from pydantic_ai.toolsets import FunctionToolset  # noqa: E402
from pydantic_ai_harness.sub_agents import SubAgent, SubAgents, TaskControl  # noqa: E402

from django_ag_ui import SubAgentObserver  # noqa: E402
from django_ag_ui.agent.agui_server import AGUIServer  # noqa: E402
from django_ag_ui.config.build_ag_ui_config import build_ag_ui_config  # noqa: E402

OUT = Path(__file__).resolve().parent.parent / "tests" / "fixtures" / "subagent_stop.json"
Calls = dict[int, DeltaToolCall]


class _Factory(AsyncRequestFactory):
    """Every request carries the logged-in owner the run store scopes threads to."""

    def request(self, **request: Any) -> Any:
        built = super().request(**request)
        built.user = SimpleNamespace(is_authenticated=True, pk=1, username="owner")
        return built


def _call(name: str, args: dict[str, Any], tool_call_id: str) -> DeltaToolCall:
    return DeltaToolCall(name=name, json_args=json.dumps(args), tool_call_id=tool_call_id)


def _model(*says: Any) -> FunctionModel:
    remaining = list(says)

    async def stream(messages: list[ModelMessage], info: AgentInfo) -> AsyncIterator[Any]:
        yield remaining.pop(0) if len(remaining) > 1 else remaining[0]

    return FunctionModel(stream_function=stream)


class _Child:
    """A sub-agent whose one tool blocks until opened, and unwinds a stop only once released."""

    def __init__(self, name: str, tool_call_id: str) -> None:
        self.opened, self.released = asyncio.Event(), asyncio.Event()

        async def read_handbook(phrase: str) -> str:
            """Look a phrase up in the handbook."""
            try:
                await self.opened.wait()
            except asyncio.CancelledError:
                with anyio.CancelScope(shield=True):
                    await self.released.wait()
                raise
            return "Three passages."

        call = _call("read_handbook", {"phrase": "settlement"}, tool_call_id)
        self.agent: Agent[Any, Any] = Agent(
            _model({0: call}, "Found."),
            name=name,
            description="Looks phrases up.",
            toolsets=[FunctionToolset([read_handbook])],
        )


class _Run:
    """One run whose model delegates to every child at once, driven through the mounted routes."""

    def __init__(self, thread_id: str, *children: _Child, control: bool = False) -> None:
        delegations: Calls = {
            index: _call(
                "delegate_task", {"agent_name": child.agent.name, "task": "Go."}, f"call-{index + 1}"
            )
            for index, child in enumerate(children)
        }
        sub_agents = SubAgents(
            agents=[SubAgent(child.agent) for child in children],
            agent_folders=None,
            task_control=TaskControl() if control else None,
        )
        self.thread_id = thread_id
        self.events: list[dict[str, Any]] = []
        self.body: asyncio.Future[None] | None = None
        self.server = _server(_model(delegations, "Done."), SubAgentObserver(sub_agents))

    async def start(self) -> None:
        body = {
            "threadId": self.thread_id,
            "runId": f"run-{self.thread_id}",
            "state": {},
            "messages": [{"id": "user-1", "role": "user", "content": "Research it."}],
            "tools": [],
            "context": [],
            "forwardedProps": {},
        }
        request = _Factory().post("/agent/", data=json.dumps(body), content_type="application/json")
        response = await _route(self.server, "endpoint")(request)
        self.body = asyncio.ensure_future(self._read(response))

    async def _read(self, response: Any) -> None:
        async for chunk in response.streaming_content:
            text = chunk if isinstance(chunk, str) else chunk.decode()
            for line in text.splitlines():
                if line.startswith("data: "):
                    self.events.append(json.loads(line[6:]))

    async def step(self, phase: str, delegation_id: str = "call-1") -> dict[str, Any]:
        """Wait for the delegation's step in ``phase`` to reach the stream."""
        for _ in range(1000):
            for event in self.events:
                value = event.get("value") if event.get("name") == "ag_ui.subagent" else None
                if value and (value["delegationId"], value["phase"]) == (delegation_id, phase):
                    return value
            await asyncio.sleep(0.01)
        raise AssertionError(f"{delegation_id} never reported {phase}")

    async def result(self, tool_call_id: str) -> None:
        """Wait for the parent's own result for the call to reach the stream."""
        await _until(
            lambda: any(
                (event["type"], event.get("toolCallId")) == ("TOOL_CALL_RESULT", tool_call_id)
                for event in self.events
            )
        )

    async def stop(self, delegation_id: str, server: AGUIServer | None = None) -> dict[str, Any]:
        path = f"/agent/threads/{self.thread_id}/delegations/{delegation_id}/stop/"
        view = _route(server or self.server, "thread_delegation_stop")
        response = await view(
            _Factory().post(path),
            thread_id=self.thread_id,
            delegation_id=delegation_id,
            action="stop",
        )
        return _answer(response)

    async def cancel(self, task_id: str) -> dict[str, Any]:
        path = f"/agent/threads/{self.thread_id}/tasks/{task_id}/cancel/"
        request = _Factory().post(path, data='{"force": true}', content_type="application/json")
        view = _route(self.server, "thread_task_cancel")
        return _answer(
            await view(request, thread_id=self.thread_id, task_id=task_id, action="cancel")
        )

    async def task_id(self) -> str:
        view = _route(self.server, "thread_tasks")
        request = _Factory().get(f"/agent/threads/{self.thread_id}/tasks/")
        listed = _answer(await view(request, thread_id=self.thread_id, action="list"))
        return listed["body"]["tasks"][0]["task_id"]

    async def finished(self) -> list[dict[str, Any]]:
        assert self.body is not None
        await asyncio.wait_for(self.body, 20)
        for _ in range(1000):
            state = await DefaultRunStore().get(self.thread_id, request=_Factory().get("/"))
            if state is not None and state.status is not ThreadRunStatus.RUNNING:
                return self.events
            await asyncio.sleep(0.01)
        raise AssertionError("the run never settled")


async def _until(ready: Callable[[], bool]) -> None:
    for _ in range(1000):
        if ready():
            return
        await asyncio.sleep(0.01)
    raise AssertionError("the stream never got there")


def _server(model: FunctionModel, *capabilities: Any) -> AGUIServer:
    return AGUIServer(
        ToolRegistry(),
        model=model,
        csrf_exempt=True,
        conversation_store=DefaultConversationStore(),
        run_store=DefaultRunStore(),
        capabilities=list(capabilities),
        config=build_ag_ui_config(heartbeat_seconds=0, run_timeout_seconds=300),
    )


def _route(server: AGUIServer, name: str) -> Callable[..., Awaitable[Any]]:
    patterns, _, _ = server.urls
    return next(p for p in patterns if p.name == name).callback


def _answer(response: Any) -> dict[str, Any]:
    return {"status": response.status_code, "body": json.loads(response.content)}


async def _plain() -> dict[str, Any]:
    """A plain delegation stopped from its row, asked twice, by a wrong id, and after the run."""
    child = _Child("researcher", "sub-1")
    run = _Run("thread-plain", child)
    await run.start()
    await run.step("tool_call")
    elsewhere = await run.stop("call-1", _server(_model("unused")))
    unknown = await run.stop("call-none")
    accepted = await run.stop("call-1")
    await run.step("stop_requested")
    again = await run.stop("call-1")
    child.released.set()
    events = await run.finished()
    return {
        "events": events,
        "accepted": accepted,
        "stopping": again,
        "noDelegation": unknown,
        "notLiveHere": elsewhere,
        "noRun": await run.stop("call-1"),
    }


async def _parallel() -> dict[str, Any]:
    """Two delegations at once: the first is stopped, and the second goes on to its result."""
    first, second = _Child("researcher", "sub-1"), _Child("auditor", "sub-2")
    first.released.set()
    run = _Run("thread-parallel", first, second)
    await run.start()
    await run.step("tool_call", "call-1")
    await run.step("tool_call", "call-2")
    accepted = await run.stop("call-1")
    await run.result("call-1")
    second.opened.set()
    return {"events": await run.finished(), "accepted": accepted}


async def _task() -> dict[str, Any]:
    """A task-controlled delegation force-cancelled by its task route."""
    child = _Child("researcher", "sub-1")
    child.released.set()
    run = _Run("thread-task", child, control=True)
    await run.start()
    await run.step("tool_call")
    accepted = await run.cancel(await run.task_id())
    return {"events": await run.finished(), "accepted": accepted}


def _normalise(text: str) -> str:
    """Stable placeholders for the ids and times the server mints, in order of appearance."""
    seen: dict[str, str] = {}

    def stable(match: re.Match[str]) -> str:
        return seen.setdefault(match.group(0), f"id-{len(seen) + 1}")

    text = re.sub(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", stable, text)
    text = re.sub(r"(?<![0-9a-f])[0-9a-f]{32}(?![0-9a-f])", stable, text)
    return re.sub(r'"timestamp": \d+', '"timestamp": 1735689600000', text)


async def record() -> dict[str, Any]:
    return {
        "generator": "scripts/record_subagent_stop_fixture.py",
        "djangoAgUi": version("django-ag-ui"),
        "djangoSpecAgents": version("django-spec-agents"),
        "pydanticAiHarness": version("pydantic-ai-harness"),
        "agUiProtocol": version("ag-ui-protocol"),
        "canonicalized": ["timestamp", "uuid ids", "task ids"],
        "plain": await _plain(),
        "parallel": await _parallel(),
        "task": await _task(),
    }


if __name__ == "__main__":
    call_command("migrate", verbosity=0)
    recorded = asyncio.run(record())
    OUT.write_text(_normalise(json.dumps(recorded, indent=2)) + "\n")
    sys.stdout.write(f"wrote {OUT.name}\n")
