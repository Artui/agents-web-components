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

RUN = "uv run --no-project --with 'django-ag-ui[harness]==0.100.0' python scripts/record_guides_offered_fixture.py"

DB = Path(tempfile.mkdtemp()) / "guides.sqlite3"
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

from django.core.management import call_command
from django.test import AsyncRequestFactory
from django_ag_ui import ToolRegistry
from django_ag_ui.agent.agui_server import AGUIServer
from django_ag_ui.config.build_ag_ui_config import build_ag_ui_config
from django_spec_agents.contrib.store.default_conversation_store import (
    DefaultConversationStore,
)
from django_spec_agents.contrib.store.default_run_store import DefaultRunStore
from django_spec_agents.guides import Guide
from pydantic_ai.capabilities import AbstractCapability
from pydantic_ai.models.function import AgentInfo, DeltaToolCall, FunctionModel

OUT = (
    Path(__file__).resolve().parent.parent
    / "tests"
    / "fixtures"
    / "guides_offered.json"
)
SSE = {"Accept": "text/event-stream"}
USER = SimpleNamespace(is_authenticated=True, pk=1, username="owner")
HIDDEN: set[str] = set()
ANSWERS = {"refund": "Refunds take five days.", "ship": "Orders ship in two days."}
LOADS = {"refund": ["refund-policy", "summarise"], "ship": ["shipping"]}


class _Factory(AsyncRequestFactory):
    """Every request carries the logged-in owner the stores scope threads to."""

    def request(self, **request: Any) -> Any:
        built = super().request(**request)
        built.user = USER
        return built


class _Summarise(AbstractCapability[Any]):
    """A deferred capability that is no guide: what a skill load looks like on the wire."""

    id = "summarise"
    description = "Summarise a thread."
    defer_loading = True

    def get_instructions(self) -> str:
        return "Summarise in one paragraph."


def _model() -> FunctionModel:
    async def stream_fn(messages: list, info: AgentInfo) -> Any:
        parts = [p for m in messages for p in m.parts]
        asked = [
            p.content
            for p in parts
            if p.part_kind == "user-prompt" and not p.content.startswith("<system>")
        ]
        topic = next((key for key in LOADS if key in asked[-1].lower()), "")
        if topic and not any(p.part_kind == "tool-return" for p in messages[-1].parts):
            calls = enumerate(LOADS[topic])
            yield {
                index: DeltaToolCall(
                    name="load_capability",
                    json_args=json.dumps({"id": name}),
                    tool_call_id=f"load-{name}",
                )
                for index, name in calls
            }
        else:
            yield ANSWERS.get(topic, "Hello.")

    return FunctionModel(stream_function=stream_fn)


def _server() -> AGUIServer:
    guides = [
        Guide(
            name="refund-policy",
            description="How refunds are decided.",
            body="Refund within five days.",
        ),
        Guide(
            name="shipping",
            description="How orders ship.",
            body="Ship within two days.",
        ),
    ]
    return AGUIServer(
        ToolRegistry(),
        model=_model(),
        csrf_exempt=True,
        conversation_store=DefaultConversationStore(),
        run_store=DefaultRunStore(),
        capabilities=[_Summarise()],
        guides=guides,
        guide_visible=lambda request, guide: guide.name not in HIDDEN,
        config=build_ag_ui_config(heartbeat_seconds=0, run_timeout_seconds=300),
        id="helper",
        name="Helper",
        description="Answers questions.",
    )


def _route(server: AGUIServer, name: str) -> Any:
    patterns, _, _ = server.urls
    return next(p for p in patterns if p.name == name).callback


async def _run(
    server: AGUIServer, thread_id: str, run_id: str, text: str
) -> list[dict[str, Any]]:
    stored = await DefaultConversationStore().load(
        thread_id, request=_Factory().get("/")
    )
    prior = [] if stored is None else stored.messages
    body = {
        "threadId": thread_id,
        "runId": run_id,
        "state": {},
        "messages": [*prior, {"id": f"u-{run_id}", "role": "user", "content": text}],
        "tools": [],
        "context": [],
        "forwardedProps": {},
    }
    request = _Factory().post(
        "/agent/", data=json.dumps(body), content_type="application/json", headers=SSE
    )
    response = await _route(server, "endpoint")(request)

    async def read() -> str:
        return "".join(
            [
                c if isinstance(c, str) else c.decode()
                async for c in response.streaming_content
            ]
        )

    raw = await asyncio.wait_for(read(), 20)
    return [
        json.loads(f.removeprefix("data: "))
        for f in raw.split("\n\n")
        if f.startswith("data: ")
    ]


async def _thread(server: AGUIServer, thread_id: str) -> dict[str, Any]:
    response = await _route(server, "thread")(
        _Factory().get(f"/agent/threads/{thread_id}/"), thread_id=thread_id
    )
    return {"status": response.status_code, "body": json.loads(response.content)}


def _offered(events: list[dict[str, Any]]) -> dict[str, Any]:
    [event] = [e for e in events if e.get("name") == "ag_ui.guides_offered"]
    return event


def _normalise(text: str) -> str:
    """Stable ids in order of appearance; timestamps zeroed."""
    seen: dict[str, str] = {}

    def stable(match: re.Match[str]) -> str:
        return seen.setdefault(match.group(0), f"id-{len(seen) + 1}")

    text = re.sub(
        r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", stable, text
    )
    return re.sub(r'("timestamp": )\d+', r"\g<1>0", text)


async def record() -> dict[str, Any]:
    server = _server()
    HIDDEN.add("shipping")
    first = await _run(server, "t1", "r1", "How long do refunds take?")
    after_first = await _thread(server, "t1")
    HIDDEN.clear()
    HIDDEN.add("refund-policy")
    second = await _run(server, "t1", "r2", "And how long to ship?")
    after_second = await _thread(server, "t1")
    HIDDEN.update({"refund-policy", "shipping"})
    none = await _run(server, "t2", "r3", "Hello there")
    return {
        "recordedBy": "AGUIServer(guides=, guide_visible=) over the default stores: POST the run, GET the thread",
        "recorder": "scripts/record_guides_offered_fixture.py",
        "djangoAgUi": version("django-ag-ui"),
        "djangoSpecAgents": version("django-spec-agents"),
        "firstRunEventTypes": [e["type"] for e in first],
        "firstRunOffered": _offered(first),
        "secondRunOffered": _offered(second),
        "noGuideRunOffered": [
            e for e in none if e.get("name") == "ag_ui.guides_offered"
        ],
        "threadAfterFirstRun": after_first,
        "threadAfterSecondRun": after_second,
        "threadOfferingNoGuide": await _thread(server, "t2"),
        "threadNeverRun": await _thread(server, "t-never"),
    }


if __name__ == "__main__":
    call_command("migrate", verbosity=0)
    recorded = asyncio.run(record())
    OUT.write_text(_normalise(json.dumps(recorded, indent=2)) + "\n")
    sys.stdout.write(f"wrote {OUT.name}\n")
