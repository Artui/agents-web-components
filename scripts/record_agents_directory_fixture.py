#!/usr/bin/env python
"""Record django-ag-ui's agents directory and inbox into ``tests/fixtures/agents_directory.json``.

Every body is what the released ``AgentsDirectory`` answers over three ``AGUIServer`` mounts:
``helper`` (run, step and conversation stores, so a waiting row names its run, and saved
widgets, so its entry carries ``widgets_url``), ``plain`` (a run store without a step store)
and ``bare`` (no store). Runs are started through each mount's
own endpoint. The mounts share django's default conversation table, which lists
every thread under each mount, so ``_MountStore`` narrows each listing to
its own threads. Run it from the repository root::

    uv run --no-project --with 'django-ag-ui[harness]==0.113.0' \\
        python scripts/record_agents_directory_fixture.py

Ids, timestamps and ETags change on each run and are replaced by stable stand-ins, so
regenerate and diff rather than patch by hand.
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

DB = Path(tempfile.mkdtemp()) / "directory.sqlite3"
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
    ROOT_URLCONF=__name__,
)
django.setup()

from django.core.management import call_command  # noqa: E402
from django.db import models  # noqa: E402
from django.test import AsyncRequestFactory  # noqa: E402
from django.urls import path  # noqa: E402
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
from django_spec_agents.widgets.abstract_widget import AbstractWidget  # noqa: E402
from django_spec_agents.widgets.abstract_widget_pin import AbstractWidgetPin  # noqa: E402
from pydantic_ai.models.function import AgentInfo, DeltaToolCall, FunctionModel  # noqa: E402

from django_ag_ui import AgentsDirectory, ToolRegistry, tool  # noqa: E402
from django_ag_ui.agent.agui_server import AGUIServer  # noqa: E402
from django_ag_ui.config.build_ag_ui_config import build_ag_ui_config  # noqa: E402
from django_ag_ui.persistence import fresh_list_response as fresh_list_module  # noqa: E402
from django_ag_ui.widgets.types.widget_mount import WidgetMount  # noqa: E402

OUT = (
    Path(__file__).resolve().parent.parent
    / "tests"
    / "fixtures"
    / "agents_directory.json"
)
SSE = {"Accept": "text/event-stream"}
OWNER = SimpleNamespace(is_authenticated=True, pk=1, username="owner")
ANONYMOUS = SimpleNamespace(is_authenticated=False, pk=None)


def _factory(user: Any) -> AsyncRequestFactory:
    class _Factory(AsyncRequestFactory):
        def request(self, **request: Any) -> Any:
            built = super().request(**request)
            built.user = user
            return built

    return _Factory()


class _Policy:
    """Enough for a mount to accept ``widgets=``: no widget is read or written here."""

    def visible(self, request: Any) -> list[Any]:
        return []

    def can_write(self, request: Any, widget: Any) -> bool:
        return False

    def new_widget(self, request: Any) -> Any:
        return Widget()


class Widget(AbstractWidget):
    class Meta:
        app_label = "recorder"

    @classmethod
    def widget_policy(cls) -> _Policy:
        return _Policy()


class WidgetPin(AbstractWidgetPin):
    widget = models.ForeignKey(Widget, on_delete=models.CASCADE, related_name="+")

    class Meta(AbstractWidgetPin.Meta):
        app_label = "recorder"


class _MountStore(DefaultConversationStore):
    """The shared table, listing only this mount's threads, as two separate stores would."""

    def __init__(self, prefix: str) -> None:
        super().__init__()
        self.prefix = prefix

    async def list(self, *, request: Any, limit: int | None = None) -> Any:
        listed = await super().list(request=request, limit=None)
        own = [meta for meta in listed if meta.thread_id.startswith(self.prefix)]
        return own if limit is None else own[:limit]


def _model() -> FunctionModel:
    async def stream_fn(messages: list, info: AgentInfo) -> Any:
        parts = [p for m in messages for p in getattr(m, "parts", [])]
        prompt = next(
            (
                p.content
                for p in reversed(parts)
                if getattr(p, "part_kind", "") == "user-prompt"
            ),
            "",
        )
        if "delete" in prompt:
            args = '{"target": "invoice-7"}'
            yield {
                0: DeltaToolCall(
                    name="delete_invoice", json_args=args, tool_call_id="call-1"
                )
            }
            return
        if "fail" in prompt:
            raise RuntimeError("the model broke")
        yield "Hello there."

    return FunctionModel(stream_function=stream_fn)


def _server(mount: str, *, stores: bool, steps: bool, **kwargs: Any) -> AGUIServer:
    registry = ToolRegistry()

    @tool(registry, destructive=True)
    def delete_invoice(target: str) -> str:
        """Delete an invoice."""
        return f"deleted {target}"

    if stores:
        kwargs |= {
            "conversation_store": _MountStore(f"{mount}-"),
            "run_store": DefaultRunStore(),
        }
    if steps:
        kwargs["step_store"] = DefaultStepStore
    return AGUIServer(
        registry,
        model=_model(),
        id=mount,
        namespace=mount,
        name=mount.capitalize(),
        description=f"The {mount} mount.",
        csrf_exempt=True,
        config=build_ag_ui_config(
            heartbeat_seconds=0,
            run_timeout_seconds=300,
            tool_guard=ToolGuardConfig(enabled=True),
        ),
        **kwargs,
    )


HELPER = _server(
    "helper", stores=True, steps=True, widgets=WidgetMount(model=Widget, pins=WidgetPin)
)
PLAIN = _server("plain", stores=True, steps=False)
BARE = _server("bare", stores=False, steps=False)
DENIER = _server("denier", stores=False, steps=False, authorize=lambda request: False)
DIRECTORY = AgentsDirectory([HELPER, PLAIN, BARE], namespace="home")
DENIED = AgentsDirectory([DENIER], namespace="home_denied")
urlpatterns = [
    path("helper/", HELPER.urls),
    path("plain/", PLAIN.urls),
    path("bare/", BARE.urls),
    path("denier/", DENIER.urls),
    path("home/", DIRECTORY.urls),
    path("home-denied/", DENIED.urls),
]


def _route(patterns: Any, name: str) -> Any:
    return next(p for p in patterns[0] if p.name == name).callback


def _body(thread_id: str, run_id: str, content: str) -> bytes:
    message = {"id": f"u-{run_id}", "role": "user", "content": content}
    payload = {
        "threadId": thread_id,
        "runId": run_id,
        "state": {},
        "messages": [message],
        "tools": [],
        "context": [],
        "forwardedProps": {},
    }
    return json.dumps(payload).encode()


async def _run(server: AGUIServer, thread_id: str, run_id: str, content: str) -> None:
    request = _factory(OWNER).post(
        "/", data=_body(thread_id, run_id, content), content_type="application/json"
    )
    response = await _route(server.urls, "endpoint")(request)
    async for _ in response.streaming_content:
        pass
    for _ in range(500):
        state = await DefaultRunStore().get(thread_id, request=_factory(OWNER).get("/"))
        if state is not None and state.status is not ThreadRunStatus.RUNNING:
            return
        await asyncio.sleep(0.01)
    raise AssertionError(f"the run on {thread_id} never settled")


async def _get(
    directory: AgentsDirectory, name: str, user: Any = OWNER, **headers: str
) -> Any:
    request = _factory(user).get("/", headers=headers)
    return await _route(directory.urls, name)(request)


def _answer(response: Any) -> dict[str, Any]:
    body = json.loads(response.content) if response.content else None
    return {"status": response.status_code, "etag": response.get("ETag"), "body": body}


async def _first_frame(response: Any) -> str:
    seen = ""
    async for chunk in response.streaming_content:
        seen += chunk if isinstance(chunk, str) else chunk.decode()
        if "\n\n" in seen:
            await response.streaming_content.aclose()
            return seen
    raise AssertionError("the stream sent no frame")


async def record() -> dict[str, Any]:
    await _run(HELPER, "helper-hello", "r1", "Hello")
    await _run(HELPER, "helper-approve", "r2", "Please delete invoice 7")
    await _run(PLAIN, "plain-approve", "r3", "Please delete invoice 7")
    await _run(PLAIN, "plain-failed", "r4", "Please fail")
    agents = await _get(DIRECTORY, "agents")
    agents_unchanged = await _get(
        DIRECTORY, "agents", **{"If-None-Match": agents["ETag"]}
    )
    inbox = await _get(DIRECTORY, "inbox")
    inbox_unchanged = await _get(DIRECTORY, "inbox", **{"If-None-Match": inbox["ETag"]})
    fresh_list_module._STREAM_POLL_SECONDS = 0.05
    stream = await _get(DIRECTORY, "inbox", **SSE)
    frame = await _first_frame(stream)
    return {
        "generator": "scripts/record_agents_directory_fixture.py",
        "djangoAgUi": version("django-ag-ui"),
        "canonicalized": ["uuid ids", "timestamps, order kept", "etags"],
        "agents": _answer(agents),
        "agentsNotModified": _answer(agents_unchanged),
        "agentsAnonymous": _answer(await _get(DIRECTORY, "agents", user=ANONYMOUS)),
        "agentsDenied": _answer(await _get(DENIED, "agents")),
        "inbox": _answer(inbox),
        "inboxNotModified": _answer(inbox_unchanged),
        "inboxLimited": _answer(await _get_limited()),
        "inboxAnonymous": _answer(await _get(DIRECTORY, "inbox", user=ANONYMOUS)),
        "inboxStreamContentType": stream["Content-Type"],
        "inboxStreamFrame": frame,
    }


async def _get_limited() -> Any:
    request = _factory(OWNER).get("/?limit=1")
    return await _route(DIRECTORY.urls, "inbox")(request)


def _normalise(text: str) -> str:
    """Stable ids in order of appearance; timestamps stable and in their own order."""
    seen: dict[str, str] = {}

    def stable(match: re.Match[str]) -> str:
        return seen.setdefault(match.group(0), f"id-{len(seen) + 1}")

    text = re.sub(
        r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", stable, text
    )
    stamp = r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:\+00:00|Z)"
    ordered = sorted(set(re.findall(stamp, text)))
    times = {
        t: f"2026-01-01T00:{i // 60:02d}:{i % 60:02d}.000000+00:00"
        for i, t in enumerate(ordered)
    }
    text = re.sub(stamp, lambda m: times[m.group(0)], text)
    etags: dict[str, str] = {}
    return re.sub(
        r'W?/?\\?"[0-9a-f]{32,64}\\?"',
        lambda m: etags.setdefault(m.group(0), f'\\"etag-{len(etags) + 1}\\"'),
        text,
    )


if __name__ == "__main__":
    call_command("migrate", verbosity=0)
    recorded = asyncio.run(record())
    OUT.write_text(_normalise(json.dumps(recorded, indent=2)) + "\n")
    sys.stdout.write(f"wrote {OUT.name}\n")
