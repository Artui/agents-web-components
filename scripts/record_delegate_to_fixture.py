#!/usr/bin/env python
from __future__ import annotations

import asyncio
import json
import re
import sys
import tempfile
from importlib.metadata import version
from pathlib import Path
from typing import Any

import django
from django.conf import settings
from django.db import connection, models
from pydantic_ai import RunContext
from pydantic_ai.messages import ToolReturnPart
from pydantic_ai.models.function import DeltaToolCall, FunctionModel

# Run from the repository root:
#   uv run --no-project --with 'django-ag-ui==0.125.0' --with 'django-spec-agents[specs]==0.67.0' \
#       python scripts/record_delegate_to_fixture.py
OUT = Path(__file__).resolve().parent.parent / "tests" / "fixtures" / "delegate_to.json"
UUID = r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"

settings.configure(
    SECRET_KEY="record",
    ALLOWED_HOSTS=["*"],
    USE_TZ=True,
    INSTALLED_APPS=[
        "django.contrib.contenttypes",
        "django.contrib.auth",
        "django_spec_agents.contrib.store",
    ],
    DATABASES={
        "default": {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": str(Path(tempfile.mkdtemp()) / "record.sqlite3"),
        }
    },
    DEFAULT_AUTO_FIELD="django.db.models.AutoField",
)
django.setup()

from django.contrib.auth import get_user_model  # noqa: E402
from django.core.management import call_command  # noqa: E402
from django.test import AsyncRequestFactory  # noqa: E402
from django_ag_ui.agent.agui_server import AGUIServer  # noqa: E402
from django_ag_ui.config.build_ag_ui_config import build_ag_ui_config  # noqa: E402
from django_spec_agents import AgentDeps  # noqa: E402
from django_spec_agents.child_sessions.report_frame import report_frame  # noqa: E402
from django_spec_agents.contrib.store.default_conversation_store import (  # noqa: E402
    DefaultConversationStore,
)
from django_spec_agents.named_agents import AbstractNamedAgent  # noqa: E402
from django_spec_agents.persistence.types.thread_ref import ThreadRef  # noqa: E402
from django_spec_agents.registry.tool_registry import ToolRegistry  # noqa: E402
from django_spec_agents.work_items import AbstractWorkItem, WorkQueue  # noqa: E402
from django_spec_agents.work_items.delegation_toolset import DelegationToolset  # noqa: E402


class _Anyone:
    def can_delegate(self, chain: Any, agent: Any) -> bool:
        return True

    def sponsor_valid(self, agent: Any) -> bool:
        return True


class _Sponsor:
    def principal_for(self, agent: Any) -> Any:
        return agent.sponsor


class _Queue:
    """Takes the work and never runs it: the receipt is written before a worker starts."""

    def enqueue(self, spec_name: str, params: Any, *, actor: Any) -> str:
        return "1"


class RecordedAgent(AbstractNamedAgent):
    sponsor = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL)

    class Meta:
        app_label = "auth"

    @classmethod
    def agent_policy(cls) -> Any:
        return _Anyone()

    @classmethod
    def identity_resolver(cls) -> Any:
        return _Sponsor()


class RecordedWork(AbstractWorkItem):
    class Meta:
        app_label = "auth"

    @classmethod
    def named_agent_model(cls) -> Any:
        return RecordedAgent

    @classmethod
    def work_queue(cls) -> Any:
        return WorkQueue(_Queue(), "work")


async def _drive(messages: list, info: Any) -> Any:
    """The parent's model: hands the task on, its arguments in pieces, then reads the report."""
    done = sum(isinstance(p, ToolReturnPart) for m in messages for p in m.parts)
    if done == 0:
        yield {0: DeltaToolCall(name="delegate_to", json_args='{"handle":"resea', tool_call_id="c1")}
        yield {0: DeltaToolCall(json_args='rcher","task":"Check the ')}
        yield {0: DeltaToolCall(json_args='March invoices"}')}
    elif done == 1:
        yield {0: DeltaToolCall(name="collect", json_args="{}", tool_call_id="c2")}
    else:
        yield "The researcher is done."


async def _collect(ctx: RunContext[Any]) -> str:
    """Hands on the report of the work, as a worker does once the agent is done."""
    item = await RecordedWork.objects.aget()
    child = ThreadRef(item.thread_id, item.agent_id)
    ctx.enqueue(report_frame(child, agent_id=item.agent_id, output="All four are paid."))
    return "ok"


def _request(user: Any, method: str, path: str, **kwargs: Any) -> Any:
    request = getattr(AsyncRequestFactory(), method)(path, **kwargs)
    request.user = user
    return request


def _server(*, gated: bool) -> AGUIServer:
    delegation = DelegationToolset("main", work_items=RecordedWork)
    delegation.add_function(_collect, name="collect")
    asks = delegation.approval_required(lambda ctx, tool, args: tool.name == "delegate_to")
    return AGUIServer(
        ToolRegistry(),
        model=FunctionModel(stream_function=_drive),
        toolsets=[asks if gated else delegation],
        deps_factory=lambda request: AgentDeps(
            user=request.user, mentioned_agents=("researcher", "writer")
        ),
        config=build_ag_ui_config(),
        csrf_exempt=True,
        conversation_store=DefaultConversationStore(),
    )


async def _post(views: dict[str, Any], user: Any, body: dict[str, Any]) -> str:
    base = {"tools": [], "context": [], "state": {}, "forwardedProps": {}}
    data = json.dumps(base | body)
    request = _request(user, "post", "/agent/", data=data, content_type="application/json")
    response = await views["endpoint"](request)
    return "".join([c if isinstance(c, str) else c.decode() async for c in response])


async def _stored(views: dict[str, Any], user: Any, thread_id: str) -> list[dict[str, Any]]:
    request = _request(user, "get", f"/agent/threads/{thread_id}/")
    thread = await views["thread"](request, thread_id=thread_id)
    return json.loads(thread.content)["messages"]


async def _record(user: Any, thread_id: str, approved: dict[str, Any] | None) -> dict[str, Any]:
    """What the endpoint streams, and what the thread route gives back once the work is reported.

    With `approved`, the call waits for a person, who approves it with those arguments instead.
    """
    views = {p.name: p.callback for p in _server(gated=approved is not None).urls[0]}
    asked = {"id": "u1", "role": "user", "content": "@researcher check the March invoices"}
    sse = await _post(views, user, {"threadId": thread_id, "runId": "r1", "messages": [asked]})
    if approved is not None:
        events = [json.loads(line[6:]) for line in sse.splitlines() if line.startswith("data: ")]
        (interrupt,) = events[-1]["outcome"]["interrupts"]
        payload = {"approved": True, "editedArgs": approved}
        answer = {"interruptId": interrupt["id"], "status": "resolved", "payload": payload}
        held = await _stored(views, user, thread_id)
        body = {"threadId": thread_id, "runId": "r2", "messages": held, "resume": [answer]}
        sse += await _post(views, user, body)
    stored = json.dumps(await _stored(views, user, thread_id))
    item = await RecordedWork.objects.aget()
    sse, stored = (text.replace(item.thread_id, "child-1") for text in (sse, stored))
    for n, old in enumerate(dict.fromkeys(re.findall(UUID, sse + stored))):
        sse, stored = sse.replace(old, f"m{n}"), stored.replace(old, f"m{n}")
    await item.adelete()
    return {"sse": re.sub(r'"timestamp":\d+,', "", sse), "stored": json.loads(stored)}


async def _runs(user: Any) -> dict[str, Any]:
    changed = {"handle": "writer", "task": "Check the March invoices"}
    return {
        **await _record(user, "t1", None),
        "approvedForAnother": (await _record(user, "t2", changed))["stored"],
    }


def record() -> dict[str, Any]:
    """A task handed to `researcher`, and one a person gave to `writer`: both run on `assistant`."""
    call_command("migrate", verbosity=0)
    with connection.schema_editor() as editor:
        editor.create_model(RecordedAgent)
        editor.create_model(RecordedWork)
    user = get_user_model().objects.create_user(username="owner")
    for handle in ("researcher", "writer"):
        RecordedAgent.objects.create(
            handle=handle, agent_id="assistant", identity_key=handle, sponsor=user
        )
    return {
        "generator": "scripts/record_delegate_to_fixture.py",
        "djangoAgUi": version("django-ag-ui"),
        "djangoSpecAgents": version("django-spec-agents"),
        "pydanticAi": version("pydantic-ai-slim"),
        "canonicalized": ["messageId", "id", "threadId of the child", "timestamp"],
        **asyncio.run(_runs(user)),
    }


if __name__ == "__main__":
    OUT.write_text(json.dumps(record(), indent=2, ensure_ascii=False) + "\n")
    sys.stdout.write(f"wrote {OUT.name}\n")
