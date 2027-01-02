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
from asgiref.sync import sync_to_async
from django.conf import settings
from django.db import connection, models
from pydantic_ai import RunContext
from pydantic_ai.messages import ToolReturnPart
from pydantic_ai.models.function import DeltaToolCall, FunctionModel

# Run from the repository root:
#   uv run --no-project --with 'django-ag-ui==0.152.0' --with 'django-spec-agents[specs]==0.83.0' \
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
from django_spec_agents.child_sessions.stored_shown_agent import stored_shown_agent  # noqa: E402
from django_spec_agents.child_sessions.utils import shown_keys  # noqa: E402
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

    def steward_valid(self, agent: Any) -> bool:
        return True


class _Steward:
    def principal_for(self, agent: Any) -> Any:
        return agent.steward


class _Queue:
    """Takes the work and never runs it: the receipt is written before a worker starts."""

    def enqueue(self, spec_name: str, params: Any, *, actor: Any) -> str:
        return "1"


class RecordedAgent(AbstractNamedAgent):
    steward = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL)

    class Meta:
        app_label = "auth"

    @classmethod
    def agent_policy(cls) -> Any:
        return _Anyone()

    @classmethod
    def identity_resolver(cls) -> Any:
        return _Steward()


class RecordedWork(AbstractWorkItem):
    class Meta:
        app_label = "auth"

    @classmethod
    def named_agent_model(cls) -> Any:
        return RecordedAgent

    @classmethod
    def work_queue(cls) -> Any:
        return WorkQueue(_Queue(), "work")


def _driver(handles: tuple[str, ...]) -> Any:
    """The parent's model: hands a task to each handle, its arguments in pieces, then reads."""

    async def _drive(messages: list, info: Any) -> Any:
        done = sum(isinstance(p, ToolReturnPart) for m in messages for p in m.parts)
        call = f"c{done + 1}"
        if done < len(handles):
            head, tail = handles[done][:5], handles[done][5:]
            opening = f'{{"handle":"{head}'
            yield {0: DeltaToolCall(name="delegate_to", json_args=opening, tool_call_id=call)}
            yield {0: DeltaToolCall(json_args=f'{tail}","task":"Check the ')}
            yield {0: DeltaToolCall(json_args='March invoices"}')}
        elif done == len(handles):
            yield {0: DeltaToolCall(name="collect", json_args="{}", tool_call_id=call)}
        else:
            yield "The researcher is done."

    return _drive


async def _collect(ctx: RunContext[Any]) -> str:
    """Hands on the reports of the work, as a worker does once an agent is done."""
    async for item in RecordedWork.objects.order_by("pk"):
        child = ThreadRef(item.thread_id, item.agent_id)
        # The names `send_report` puts on the frame, read as the delegation read them.
        shown = await sync_to_async(stored_shown_agent)(RecordedAgent, item.agent)
        ctx.enqueue(
            report_frame(
                child, agent_id=item.agent_id, output="All four are paid.", **shown_keys(shown)
            )
        )
    return "ok"


def _request(user: Any, method: str, path: str, **kwargs: Any) -> Any:
    request = getattr(AsyncRequestFactory(), method)(path, **kwargs)
    request.user = user
    return request


def _server(handles: tuple[str, ...], *, gated: bool) -> AGUIServer:
    delegation = DelegationToolset("main", work_items=RecordedWork)
    delegation.add_function(_collect, name="collect")
    asks = delegation.approval_required(lambda ctx, tool, args: tool.name == "delegate_to")
    return AGUIServer(
        ToolRegistry(),
        model=FunctionModel(stream_function=_driver(handles)),
        toolsets=[asks if gated else delegation],
        deps_factory=lambda request: AgentDeps(
            user=request.user, mentioned_agents=("researcher", "writer", *handles)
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


async def _record(
    user: Any,
    thread_id: str,
    approved: dict[str, Any] | None,
    handles: tuple[str, ...] = ("researcher",),
) -> dict[str, Any]:
    """What the endpoint streams, and what the thread route gives back once the work is reported.

    With `approved`, the call waits for a person, who approves it with those arguments instead.
    A task is handed to each of `handles`, and their child threads are `child-1`, `child-2`.
    """
    views = {p.name: p.callback for p in _server(handles, gated=approved is not None).urls[0]}
    asked = {"id": "u1", "role": "user", "content": f"@{handles[0]} check the March invoices"}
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
    children = [item.thread_id async for item in RecordedWork.objects.order_by("pk")]
    for n, child in enumerate(children, start=1):
        sse, stored = (text.replace(child, f"child-{n}") for text in (sse, stored))
    for n, old in enumerate(dict.fromkeys(re.findall(UUID, sse + stored))):
        sse, stored = sse.replace(old, f"m{n}"), stored.replace(old, f"m{n}")
    await RecordedWork.objects.all().adelete()
    return {"sse": re.sub(r'"timestamp":\d+,', "", sse), "stored": json.loads(stored)}


async def _runs(user: Any) -> dict[str, Any]:
    changed = {"handle": "writer", "task": "Check the March invoices"}
    unnamed = {
        **await _record(user, "t1", None),
        "approvedForAnother": (await _record(user, "t2", changed))["stored"],
    }
    twins = ("weekly-report-7f3a", "weekly-report-b21c")
    for handle in twins:
        await RecordedAgent.objects.acreate(
            handle=handle,
            name="Weekly report",
            agent_id="assistant",
            identity_key=handle,
            steward=user,
        )
    return {
        **unnamed,
        "named": await _record(user, "t3", None, twins[:1]),
        "sameName": (await _record(user, "t4", None, twins))["stored"],
    }


def record() -> dict[str, Any]:
    """Tasks handed to agents that all run on `assistant`, named and not.

    `researcher`, and one a person gave to `writer`, have no name beyond their handle. The two
    `weekly-report-` agents are both named "Weekly report".
    """
    call_command("migrate", verbosity=0)
    with connection.schema_editor() as editor:
        editor.create_model(RecordedAgent)
        editor.create_model(RecordedWork)
    user = get_user_model().objects.create_user(username="owner")
    for handle in ("researcher", "writer"):
        RecordedAgent.objects.create(
            handle=handle, agent_id="assistant", identity_key=handle, steward=user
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
