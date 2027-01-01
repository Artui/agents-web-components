#!/usr/bin/env python
"""Record django-ag-ui's routines editor answers into ``tests/fixtures/routines.json``.

Every body is written by the released ``RoutineEditorView``, mounted by ``AGUIServer`` over
a real routine model. The clock and the thread ids are fixed, so a second run writes the same
file. Run it from the repository root::

    uv run --no-project --with 'django-ag-ui==0.152.0' --with django-service-specs \
        python scripts/record_routines_fixture.py
"""

from __future__ import annotations

import json
import tempfile
import uuid
from collections.abc import Iterable, Mapping
from datetime import UTC, datetime
from importlib.metadata import version
from pathlib import Path
from typing import Any
from unittest.mock import patch

import django
from django.conf import settings

DB = str(Path(tempfile.mkdtemp()) / "record.sqlite3")
settings.configure(
    INSTALLED_APPS=["django.contrib.auth", "django.contrib.contenttypes"],
    DATABASES={"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": DB}},
    SECRET_KEY="record",
    USE_TZ=True,
)
django.setup()

from asgiref.sync import async_to_sync  # noqa: E402
from django.contrib.auth.models import User  # noqa: E402
from django.core.management import call_command  # noqa: E402
from django.db import connection, models  # noqa: E402
from django.test import RequestFactory  # noqa: E402
from django_spec_agents.persistence.types.conversation_meta import (  # noqa: E402
    ConversationMeta,
)
from django_spec_agents.headless.types.firing_state import FiringState  # noqa: E402
from django_spec_agents.named_agents.abstract_named_agent import (  # noqa: E402
    AbstractNamedAgent,
)
from django_spec_agents.persistence.types.run_outcome import RunOutcome  # noqa: E402
from django_spec_agents.registry.decorator import tool  # noqa: E402
from django_spec_agents.registry.tool_registry import ToolRegistry  # noqa: E402
from django_spec_agents.routines import (  # noqa: E402
    AbstractRoutine,
    RoutinePolicy,
    RoutineSweep,
)
from pydantic_ai.models.function import FunctionModel  # noqa: E402

from django_ag_ui import AGUIServer  # noqa: E402

OUT = Path(__file__).resolve().parent.parent / "tests" / "fixtures" / "routines.json"
WEEKDAYS_AT_8 = {"kind": "weekly", "weekdays": [0, 1, 2, 3, 4], "at": "08:00"}
NOW = datetime(2026, 11, 24, 6, 50, 39, 361882, tzinfo=UTC)
# One per run now, the refused one included.
THREADS = [
    uuid.UUID("b410a72b0f63455b988d1b30af25b8e0"),
    uuid.UUID("5d0c7e1a9b3f4c62a8e4f17d2b6a90c3"),
    uuid.UUID("9e2f4a86c1d74b35bf08a6e3d5c1724b"),
]


class Queue:
    def __init__(self) -> None:
        self.states: dict[str, FiringState] = {}
        self.outcomes: dict[str, RunOutcome] = {}

    def enqueue(self, spec_name: str, params: Mapping[str, Any], *, actor: Any) -> str:
        run_id = f"run-{len(self.states) + 1}"
        self.states[run_id] = FiringState.PENDING
        return run_id

    def state(self, run_id: str | None) -> FiringState | None:
        return self.states.get(run_id or "")

    def outcome(self, run_id: str) -> RunOutcome | None:
        return self.outcomes.get(run_id)


QUEUE = Queue()
WAITING_THREADS: set[str | None] = set()


class Routine(AbstractRoutine):
    class Meta:
        app_label = "auth"

    @classmethod
    def routine_policy(cls) -> Policy:
        return Policy()

    @classmethod
    def routine_sweep(cls) -> RoutineSweep | None:
        return RoutineSweep(queue=QUEUE, spec_name="fire")

    @classmethod
    def named_agent_model(cls) -> type[AbstractNamedAgent]:
        return NamedAgent

    @classmethod
    def thread_waits(cls, thread_id: str | None, principal: Any) -> bool:
        return thread_id in WAITING_THREADS


class Policy(RoutinePolicy[Routine]):
    decides_standing_duties = True

    def visible(self, request: Any) -> Iterable[Routine]:
        return Routine.objects.order_by("pk")

    def can_write(self, request: Any, routine: Routine) -> bool:
        return True

    def can_run(self, principal: Any, routine: Routine) -> bool:
        return True

    def new_routine(self, request: Any) -> Routine:
        return Routine()


class NamedAgent(AbstractNamedAgent):
    steward = models.ForeignKey(User, on_delete=models.CASCADE, related_name="+")

    class Meta:
        app_label = "auth"

    @classmethod
    def agent_policy(cls) -> AgentPolicy:
        return AgentPolicy()

    @classmethod
    def identity_resolver(cls) -> Identities:
        return Identities()


class AgentPolicy:
    def steward_valid(self, agent: NamedAgent) -> bool:
        return True


class Identities:
    def principal_for(self, agent: NamedAgent) -> User:
        return User.objects.get(username=agent.identity_key)


class Store:
    def __init__(self) -> None:
        self.metas: list[ConversationMeta] = []

    async def list(self, *, request: Any, limit: int | None = None) -> list[ConversationMeta]:
        return self.metas


STORE = Store()


def registry() -> ToolRegistry:
    tools = ToolRegistry()

    @tool(tools)
    def look(query: str) -> str:
        return query

    @tool(tools, destructive=True)
    def drop_table(name: str) -> str:
        return name

    return tools


def main() -> None:
    with patch("django.utils.timezone.now", return_value=NOW):
        with patch("uuid.uuid4", side_effect=THREADS):
            record()


def record() -> None:
    call_command("migrate", verbosity=0)
    with connection.schema_editor() as editor:
        editor.create_model(Routine)
        editor.create_model(NamedAgent)
    user = User.objects.create(username="recorder")
    server = AGUIServer(
        registry(),
        model=FunctionModel(lambda messages, info: None),
        routine_model=Routine,
        conversation_store=STORE,  # ty: ignore[invalid-argument-type]
        id="helper",
        csrf_exempt=True,
    )
    patterns, _, _ = server.urls
    routes = {pattern.name: (pattern.callback, pattern.default_args) for pattern in patterns}
    factory = RequestFactory()

    def answer(name: str, method: str = "get", body: Any = None, **kwargs: Any) -> Any:
        view, defaults = routes[name]
        if method == "get":
            request = factory.get("/r/")
        else:
            request = getattr(factory, method)(
                "/r/", data=json.dumps(body), content_type="application/json"
            )
        request.user = user
        response = view(request, **defaults, **kwargs)
        if hasattr(response, "__await__"):
            pending = response

            async def settled() -> Any:
                return await pending

            response = async_to_sync(settled)()
        return {"status": response.status_code, "body": json.loads(response.content)}

    draft = {
        "name": "standup",
        "prompt": "Run standup.",
        "schedule": WEEKDAYS_AT_8,
        "timezone": "Europe/Paris",
        "preapprovedTools": ["look"],
    }
    answers: dict[str, Any] = {"listEmpty": answer("routines")}
    answers["created"] = answer("routines", "post", draft)
    routine_id = answers["created"]["body"]["id"]
    answers["destructiveUnconfirmed"] = answer(
        "routines", "post", {**draft, "name": "cleanup", "preapprovedTools": ["drop_table"]}
    )
    answers["destructiveConfirmed"] = answer(
        "routines",
        "post",
        {
            **draft,
            "name": "cleanup",
            "schedule": {"kind": "interval", "every_hours": 6},
            "preapprovedTools": ["drop_table"],
            "confirmDestructive": ["drop_table"],
        },
    )
    answers["paused"] = answer("routine", "patch", {"enabled": False}, routine_id=routine_id)
    answers["resumed"] = answer("routine", "patch", {"enabled": True}, routine_id=routine_id)
    answers["runsNever"] = answer("routine_runs", routine_id=routine_id)
    answers["ranNow"] = answer("routine_run", "post", {}, routine_id=routine_id)
    answers["runsPending"] = answer("routine_runs", routine_id=routine_id)
    answers["busy"] = answer("routine_run", "post", {}, routine_id=routine_id)
    QUEUE.states["run-1"] = FiringState.FINISHED
    answers["runsFinished"] = answer("routine_runs", routine_id=routine_id)
    QUEUE.outcomes["run-1"] = RunOutcome.ERROR
    answers["runsFailed"] = answer("routine_runs", routine_id=routine_id)
    # The queue says a firing waits only while its thread still does.
    QUEUE.outcomes["run-1"] = RunOutcome.WAITING
    WAITING_THREADS.add(answers["ranNow"]["body"]["threadId"])
    answers["runsWaiting"] = answer("routine_runs", routine_id=routine_id)
    WAITING_THREADS.clear()
    del QUEUE.outcomes["run-1"]
    answers["list"] = answer("routines")
    answers["badSchedule"] = answer(
        "routines", "post", {**draft, "schedule": {"kind": "weekly", "weekdays": []}}
    )
    answers["nameTooLong"] = answer("routines", "post", {**draft, "name": "standup " * 40})
    answers["toolUnknown"] = answer(
        "routines", "post", {**draft, "preapprovedTools": ["look", "retired", "missing"]}
    )
    STORE.metas = [
        ConversationMeta(thread_id="fired", title="standup", routine_id=routine_id),
        ConversationMeta(thread_id="typed", title="hello"),
    ]
    answers["threads"] = answer("threads")
    # A standing duty of an agent that has another steward: the recorder may write and run it, and
    # its firings' threads are the steward's.
    User.objects.create(username="triage")
    NamedAgent.objects.create(
        handle="triage",
        agent_id="helper",
        identity_key="triage",
        steward=User.objects.create(username="steward"),
        charter_tools=["look"],
    )
    duty = Routine.objects.create(
        name="triage inbox",
        agent_id="helper",
        actor="triage",
        prompt="Triage the inbox.",
        schedule=WEEKDAYS_AT_8,
        timezone="Europe/Paris",
    )
    duty_id = str(duty.pk)
    answer("routine", "patch", {"enabled": True}, routine_id=duty_id)
    answer("routine_run", "post", {}, routine_id=duty_id)
    QUEUE.states[f"run-{len(QUEUE.states)}"] = FiringState.FINISHED
    answers["dutyRuns"] = answer("routine_runs", routine_id=duty_id)
    answers["dutyList"] = answer("routines")
    recording = {
        "recordedBy": "record_routines_fixture.py",
        "djangoAgUi": version("django-ag-ui"),
        "answers": answers,
    }
    OUT.write_text(json.dumps(recording, indent=2) + "\n")


if __name__ == "__main__":
    main()
