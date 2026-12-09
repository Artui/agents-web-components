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

import django
from django.conf import settings

RUN = "PYDANTIC_AI_NO_BANNER=1 uv run -q --no-project --python 3.12 --with 'django-ag-ui[harness]==0.101.0' python scripts/record_task_routes_fixture.py"  # noqa: E501

DB = Path(tempfile.mkdtemp()) / "tasks.sqlite3"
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

OUT = Path(__file__).resolve().parent.parent / "tests" / "fixtures" / "task_routes.json"
Step = Callable[[list[ModelMessage]], Awaitable[Any]]


class _Factory(AsyncRequestFactory):
    """Every request carries the logged-in owner the run store scopes threads to."""

    def request(self, **request: Any) -> Any:
        built = super().request(**request)
        built.user = SimpleNamespace(is_authenticated=True, pk=1, username="owner")
        return built


def _call(name: str, args: dict[str, Any], tool_call_id: str) -> dict[int, DeltaToolCall]:
    return {0: DeltaToolCall(name=name, json_args=json.dumps(args), tool_call_id=tool_call_id)}


def _model(*steps: Step) -> FunctionModel:
    remaining = list(steps)

    async def stream(messages: list[ModelMessage], info: AgentInfo) -> AsyncIterator[Any]:
        step = remaining.pop(0) if len(remaining) > 1 else remaining[0]
        yield await step(messages)

    return FunctionModel(stream_function=stream)


def _said(value: Any) -> Step:
    async def step(messages: list[ModelMessage]) -> Any:
        return value

    return step


def _server(parent: FunctionModel, sub_agents: SubAgents | None) -> AGUIServer:
    return AGUIServer(
        ToolRegistry(),
        model=parent,
        csrf_exempt=True,
        conversation_store=DefaultConversationStore(),
        run_store=DefaultRunStore(),
        capabilities=[] if sub_agents is None else [SubAgentObserver(sub_agents)],
        config=build_ag_ui_config(heartbeat_seconds=0, run_timeout_seconds=300),
    )


def _route(server: AGUIServer, name: str) -> Any:
    patterns, _, _ = server.urls
    return next(p for p in patterns if p.name == name).callback


def _body(thread_id: str, run_id: str, prompt: str) -> bytes:
    return json.dumps(
        {
            "threadId": thread_id,
            "runId": run_id,
            "state": {},
            "messages": [{"id": f"u-{run_id}", "role": "user", "content": prompt}],
            "tools": [],
            "context": [],
            "forwardedProps": {"detach": True},
        }
    ).encode()


def _answer(response: Any) -> dict[str, Any]:
    return {"status": response.status_code, "body": json.loads(response.content)}


async def _drain(response: Any) -> str:
    stream = response.streaming_content
    return "".join([c if isinstance(c, str) else c.decode() async for c in stream])


class _Run:
    """One detached run whose model delegates one task to ``child``, driven through the routes."""

    def __init__(self, thread_id: str, child: Agent[Any, Any], *parent: Step) -> None:
        delegate = _call("delegate_task", {"agent_name": "researcher", "task": "Go."}, "call-1")
        sub_agents = SubAgents(
            agents=[SubAgent(child)], agent_folders=None, task_control=TaskControl()
        )
        self.thread_id = thread_id
        self.server = _server(_model(_said(delegate), *parent), sub_agents)
        self.body: asyncio.Future[str] | None = None

    async def start(self, run_id: str) -> None:
        request = _Factory().post(
            "/agent/", data=_body(self.thread_id, run_id, "Research it"), content_type="application/json"
        )
        response = await _route(self.server, "endpoint")(request)
        self.body = asyncio.ensure_future(_drain(response))

    async def list(self, server: AGUIServer | None = None, thread_id: str | None = None) -> Any:
        thread = thread_id or self.thread_id
        request = _Factory().get(f"/agent/threads/{thread}/tasks/")
        view = _route(server or self.server, "thread_tasks")
        return await view(request, thread_id=thread, action="list")

    async def post(self, task_id: str, action: str, body: Any) -> Any:
        data = body if isinstance(body, bytes) else json.dumps(body)
        request = _Factory().post(
            f"/agent/threads/{self.thread_id}/tasks/{task_id}/{action}/",
            data=data,
            content_type="application/json",
        )
        view = _route(self.server, f"thread_task_{action}")
        return await view(request, thread_id=self.thread_id, task_id=task_id, action=action)

    async def task(self, *, asking: bool = False) -> tuple[Any, dict[str, Any]]:
        for _ in range(500):
            response = await self.list()
            body = json.loads(response.content)
            tasks = body.get("tasks", []) if response.status_code == 200 else []
            if tasks and (not asking or tasks[0]["question"] is not None):
                return response, tasks[0]
            await asyncio.sleep(0.01)
        raise AssertionError("no task came up")

    async def finished(self) -> None:
        assert self.body is not None
        await asyncio.wait_for(self.body, 20)
        request = _Factory().get("/")
        for _ in range(500):
            state = await DefaultRunStore().get(self.thread_id, request=request)
            if state is not None and state.status is not ThreadRunStatus.RUNNING:
                return
            await asyncio.sleep(0.01)
        raise AssertionError("the run never settled")


def _gated_child(gate: asyncio.Event) -> Agent[Any, Any]:
    async def read_handbook(phrase: str) -> str:
        """Look a phrase up in the handbook."""
        await gate.wait()
        return "Three passages."

    return Agent(
        _model(_said(_call("read_handbook", {"phrase": "settlement"}, "sub-1")), _said("Found.")),
        name="researcher",
        description="Looks phrases up.",
        toolsets=[FunctionToolset([read_handbook])],
    )


async def _running_task() -> dict[str, Any]:
    """A live task listed, steered, refused, then force-cancelled; asked again once the run ended."""
    gate = asyncio.Event()
    run = _Run("t1", _gated_child(gate), _said("Stopped."))
    await run.start("r1")
    listed, task = await run.task()
    task_id = task["task_id"]
    elsewhere = await run.list(_server(_model(_said("unused")), None))
    steered = await run.post(task_id, "steer", {"message": "Only 2024."})
    not_waiting = await run.post(task_id, "answer", {"question_id": "q-none", "answer": "2024"})
    blank = await run.post(task_id, "steer", {"message": "  "})
    not_bool = await run.post(task_id, "cancel", {"force": "yes"})
    unknown = await run.post("0" * 32, "steer", {"message": "Hello?"})
    cancelled = await run.post(task_id, "cancel", {"force": True})
    gate.set()
    await run.finished()
    ended = await run.post(task_id, "steer", {"message": "Too late."})
    never = await run.list(thread_id="t-never")
    return {
        "listed": _answer(listed),
        "notLiveHere": _answer(elsewhere),
        "steered": _answer(steered),
        "answerNotWaiting": _answer(not_waiting),
        "steerBlank": _answer(blank),
        "cancelNotBoolean": _answer(not_bool),
        "steerUnknownTask": _answer(unknown),
        "cancelForced": _answer(cancelled),
        "steerAfterRun": _answer(ended),
        "listNeverRan": _answer(never),
    }


async def _asking_task() -> dict[str, Any]:
    """A live task waiting on its question: listed with it, then answered by its id."""
    answered = asyncio.Event()

    async def ask(messages: list[ModelMessage]) -> Any:
        return _call("ask_parent", {"question": "Which year?"}, "sub-q")

    async def wait_for_user(messages: list[ModelMessage]) -> Any:
        await answered.wait()
        return "Noted."

    child = Agent(_model(ask, _said("2024 it is.")), name="researcher", description="Asks.")
    run = _Run("t2", child, wait_for_user, _said("Done."))
    await run.start("r2")
    listed, task = await run.task(asking=True)
    question_id = task["question"]["question_id"]
    reply = await run.post(task["task_id"], "answer", {"question_id": question_id, "answer": "2024"})
    answered.set()
    await run.finished()
    return {"listedAsking": _answer(listed), "answered": _answer(reply)}


def _normalise(text: str) -> str:
    """Stable placeholders for the ids and times the server mints, in order of appearance."""
    seen: dict[str, str] = {}

    def stable(match: re.Match[str]) -> str:
        return seen.setdefault(match.group(0), f"id-{len(seen) + 1}")

    text = re.sub(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", stable, text)
    text = re.sub(r"(?<![0-9a-f])(?!0{32})[0-9a-f]{32}(?![0-9a-f])", stable, text)
    text = re.sub(r'(?<="question_id": ")[0-9a-f]{12}(?=")', stable, text)
    text = re.sub(r'(\\?"timestamp\\?": ?)\d+', r"\g<1>0", text)
    return re.sub(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(\+00:00|Z)", "2026-01-01T00:00:00Z", text)


async def record() -> dict[str, Any]:
    return {
        "generator": "scripts/record_task_routes_fixture.py",
        "djangoAgUi": version("django-ag-ui"),
        "pydanticAiHarness": version("pydantic-ai-harness"),
        "canonicalized": ["uuid ids", "task ids", "question ids", "timestamps"],
        **(await _running_task()),
        **(await _asking_task()),
    }


if __name__ == "__main__":
    call_command("migrate", verbosity=0)
    recorded = asyncio.run(record())
    OUT.write_text(_normalise(json.dumps(recorded, indent=2)) + "\n")
    sys.stdout.write(f"wrote {OUT.name}\n")
