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

RUN = "PYDANTIC_AI_NO_BANNER=1 uv run -q --no-project --python 3.12 --with 'django-ag-ui[harness]==0.101.0' python scripts/record_run_index_fixture.py"  # noqa: E501

DB = Path(tempfile.mkdtemp()) / "runs.sqlite3"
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

from asgiref.sync import sync_to_async  # noqa: E402
from django.contrib.auth import get_user_model  # noqa: E402
from django.contrib.auth.models import AnonymousUser  # noqa: E402
from django.core.management import call_command  # noqa: E402
from django.test import AsyncRequestFactory  # noqa: E402
from django_spec_agents.contrib.store.default_conversation_store import (  # noqa: E402
    DefaultConversationStore,
)
from django_spec_agents.contrib.store.default_step_store import DefaultStepStore  # noqa: E402
from django_spec_agents.registry.tool_registry import ToolRegistry  # noqa: E402
from pydantic_ai.messages import ModelMessage  # noqa: E402
from pydantic_ai.models.function import AgentInfo, FunctionModel  # noqa: E402

from django_ag_ui.agent.agui_server import AGUIServer  # noqa: E402

OUT = Path(__file__).resolve().parent.parent / "tests" / "fixtures" / "run_index.json"


def _model() -> FunctionModel:
    async def stream(messages: list[ModelMessage], info: AgentInfo) -> Any:
        if "Fail at once" in str(messages[-1]):
            raise RuntimeError("the model is down")
        yield "Noted."

    return FunctionModel(stream_function=stream)


def _server() -> AGUIServer:
    return AGUIServer(
        ToolRegistry(),
        model=_model(),
        csrf_exempt=True,
        conversation_store=DefaultConversationStore(),
        step_store=DefaultStepStore,
    )


def _route(server: AGUIServer, name: str) -> Any:
    patterns, _, _ = server.urls
    return next(p for p in patterns if p.name == name).callback


def _body(thread_id: str, run_id: str, messages: list[dict[str, Any]]) -> bytes:
    return json.dumps(
        {
            "threadId": thread_id,
            "runId": run_id,
            "state": {},
            "messages": messages,
            "tools": [],
            "context": [],
            "forwardedProps": {},
        }
    ).encode()


def _user(run_id: str, content: str) -> dict[str, Any]:
    return {"id": f"u-{run_id}", "role": "user", "content": content}


async def _post(server: AGUIServer, user: Any, path: str, body: bytes, **kwargs: Any) -> Any:
    request = AsyncRequestFactory().post(path, data=body, content_type="application/json")
    request.user = user
    route = "endpoint" if not kwargs else path.strip("/").split("/")[1]
    return await _route(server, route)(request, **kwargs)


async def _run(response: Any) -> dict[str, Any]:
    if response.status_code != 200 or "text/event-stream" not in response.get("Content-Type", ""):
        return {"status": response.status_code, "body": json.loads(response.content)}
    chunks = [c if isinstance(c, str) else c.decode() async for c in response.streaming_content]
    frames = [line[6:] for line in "".join(chunks).splitlines() if line.startswith("data: ")]
    return {
        "status": response.status_code,
        "contentType": response["Content-Type"],
        "eventTypes": [json.loads(frame)["type"] for frame in frames],
    }


async def _list(server: AGUIServer, user: Any) -> dict[str, Any]:
    request = AsyncRequestFactory().get("/agent/runs/", headers={"Accept": "application/json"})
    request.user = user
    response = await _route(server, "runs")(request)
    return {"status": response.status_code, "body": json.loads(response.content)}


async def record() -> dict[str, Any]:
    """A run, its resume and its fork, the index of all three, and what refusals look like."""
    owner = await sync_to_async(get_user_model().objects.create)(username="owner")
    server = _server()
    first = [_user("r1", "Plan the launch")]
    started = await _run(await _post(server, owner, "/agent/", _body("t1", "r1", first)))
    second = [*first, {"id": "a-r1", "role": "assistant", "content": "Noted."}]
    second.append(_user("r2", "Add a budget"))
    resumed = await _run(
        await _post(server, owner, "/agent/resume/r1/", _body("t1", "r2", second), resume_from="r1")
    )
    branch = [*first, {"id": "a-r1", "role": "assistant", "content": "Noted."}]
    branch.append(_user("r3", "Try a smaller launch"))
    forked = await _run(
        await _post(server, owner, "/agent/fork/r1/", _body("t2", "r3", branch), resume_from="r1")
    )
    missing = await _run(
        await _post(
            server, owner, "/agent/resume/r-missing/", _body("t1", "r4", second), resume_from="r-missing"
        )
    )
    failed = await _run(await _post(server, owner, "/agent/", _body("t3", "r5", [_user("r5", "Fail at once")])))
    return {
        "generator": "scripts/record_run_index_fixture.py",
        "djangoAgUi": version("django-ag-ui"),
        "pydanticAiHarness": version("pydantic-ai-harness"),
        "canonicalized": ["uuid ids", "timestamps"],
        "started": started,
        "resumed": resumed,
        "forked": forked,
        "resumeUnknown": missing,
        "failedAtOnce": failed,
        "listed": await _list(server, owner),
        "listedAnonymous": await _list(server, AnonymousUser()),
    }


def _normalise(text: str) -> str:
    """Stable placeholders for the ids and times the server mints, in order of appearance."""
    seen: dict[str, str] = {}

    def stable(match: re.Match[str]) -> str:
        return seen.setdefault(match.group(0), f"id-{len(seen) + 1}")

    text = re.sub(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", stable, text)
    when = r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(\+00:00|Z)"
    order = sorted(set(m.group(0) for m in re.finditer(when, text)))
    times = {t: f"2026-01-01T00:00:{n:02d}+00:00" for n, t in enumerate(order, 1)}
    return re.sub(when, lambda match: times[match.group(0)], text)


if __name__ == "__main__":
    call_command("migrate", verbosity=0)
    recorded = asyncio.run(record())
    OUT.write_text(_normalise(json.dumps(recorded, indent=2)) + "\n")
    sys.stdout.write(f"wrote {OUT.name}\n")
