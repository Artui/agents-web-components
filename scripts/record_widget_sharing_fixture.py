#!/usr/bin/env python
"""Record django-ag-ui's widget list and scope moves into ``tests/fixtures/widget_sharing.json``.

Every body is written by the released ``WidgetsView``, mounted by ``AGUIServer`` over a real
widget model, whose policy shows a shared widget to everyone and a personal one to its saver.
The widget a vendor sent is read over a policy that defines ``managed``. The refused save is of a surface its own chat drew, whose title no recipe could read again.
Run it from the repository root::

    uv run --no-project --with 'django-ag-ui[a2ui,harness]==0.151.0' --with 'django-spec-agents==0.82.0' \
        python scripts/record_widget_sharing_fixture.py
"""

from __future__ import annotations

import json
import tempfile
from collections.abc import Iterable
from datetime import UTC, datetime, timedelta
from importlib.metadata import version
from pathlib import Path
from typing import Any, Literal

import django
from django.conf import settings

DB = str(Path(tempfile.mkdtemp()) / "record.sqlite3")
settings.configure(
    INSTALLED_APPS=[
        "django.contrib.auth",
        "django.contrib.contenttypes",
        "django_spec_agents.contrib.store",
    ],
    DATABASES={"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": DB}},
    SECRET_KEY="record",
    USE_TZ=True,
)
django.setup()

from asgiref.sync import async_to_sync  # noqa: E402
from django.contrib.auth.models import User  # noqa: E402
from django.core.management import call_command  # noqa: E402
from django.db import connection, models  # noqa: E402
from django.test import AsyncRequestFactory, RequestFactory  # noqa: E402
from django_spec_agents.contrib.store.default_step_store import DefaultStepStore  # noqa: E402
from django_spec_agents.registry.decorator import tool  # noqa: E402
from django_spec_agents.registry.tool_registry import ToolRegistry  # noqa: E402
from django_spec_agents.types.managed import Managed  # noqa: E402
from django_spec_agents.types.managed_link import ManagedLink  # noqa: E402
from django_spec_agents.widgets.abstract_widget import AbstractWidget  # noqa: E402
from django_spec_agents.widgets.abstract_widget_pin import AbstractWidgetPin  # noqa: E402
from django_spec_agents.widgets.types.widget_policy import WidgetPolicy  # noqa: E402
from pydantic_ai.messages import (  # noqa: E402
    ModelMessage,
    ModelResponse,
    ToolCallPart,
    ToolReturnPart,
)
from pydantic_ai.models.function import AgentInfo, DeltaToolCall, FunctionModel  # noqa: E402
from pydantic_ai.toolsets import FunctionToolset  # noqa: E402

from django_ag_ui import AGUIServer  # noqa: E402
from django_ag_ui.config.build_ag_ui_config import build_ag_ui_config  # noqa: E402
from django_ag_ui.constants import A2UI_SCHEMA_CONTEXT_DESCRIPTION  # noqa: E402
from django_ag_ui.widgets.types.widget_mount import WidgetMount  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "tests" / "fixtures" / "widget_sharing.json"
BASIC = (ROOT / "a2ui" / "v1" / "catalog.json").read_text()
CATALOG = "https://example.test/catalogs/invoices/v1"
TOOLSET = "<agent>"
NOON = datetime(2026, 12, 14, 12, tzinfo=UTC)


class Widget(AbstractWidget):
    class Meta:
        app_label = "auth"

    @classmethod
    def widget_policy(cls) -> Policy:
        return Policy()


class Pin(AbstractWidgetPin):
    widget = models.ForeignKey(Widget, on_delete=models.CASCADE)

    class Meta(AbstractWidgetPin.Meta):
        app_label = "auth"


class Policy(WidgetPolicy[Widget]):
    def visible(self, request: Any) -> Iterable[Widget]:
        return Widget.objects.filter(models.Q(scope="shared") | models.Q(saved_by=request.user))

    def can_write(self, request: Any, widget: Widget) -> bool:
        return "locked" not in widget.title

    def new_widget(self, request: Any) -> Widget:
        return Widget()

    def allows_shared_snapshot(self, request: Any, widget: Widget) -> bool:
        return True

    def keeps_viewer(self, request: Any, widget: Widget) -> bool:
        return widget.saved_by_id is not None

    def managed(self, request: Any, widget: Widget) -> Managed | None:
        if "sent" not in widget.title:
            return None
        return Managed(
            by="Northwind",
            reason="Customer Success keeps it up to date.",
            link=ManagedLink(url="https://help.example/templates", label="About templates"),
            custom={"templateId": "renewals-2"},
        )


def registry() -> ToolRegistry:
    tools = ToolRegistry()

    @tool(tools)
    def list_invoices() -> list[int]:
        return [7]

    @tool(tools, destructive=True)
    def set_invoice_status(status: Literal["paid", "open"]) -> str:
        return status

    @tool(tools, destructive=True)
    def write_to_customer(message: str) -> str:
        return message

    return tools


def surface(action: str) -> list[dict[str, Any]]:
    event = {"event": {"name": action, "context": {}}}
    return [
        {
            "version": "1.0",
            "createSurface": {
                "surfaceId": "invoices",
                "catalogId": CATALOG,
                "components": [
                    {"id": "root", "component": "Button", "child": "label", "action": event},
                    {"id": "label", "component": "Text", "text": {"path": "/invoices"}},
                ],
                "dataModel": {"invoices": [7]},
            },
        }
    ]


def live(*, frozen: bool = False, **fixed: str) -> dict[str, Any]:
    [(tool_name, argument, value)] = [
        ("set_invoice_status" if name == "status" else "write_to_customer", name, value)
        for name, value in fixed.items()
    ]
    call = {"id": "invoices", "tool": "list_invoices", "toolset": TOOLSET, "side": "server"}
    bound = {"/invoices": {"calls": ["invoices"], "expr": "calls.invoices"}}
    return {
        "mode": "live",
        "operations": surface("press"),
        "recipe": {
            "format": "widget-recipe",
            "version": 1,
            "language": "jsonata-2",
            "timezone": "Europe/Lisbon",
            "calls": [] if frozen else [call],
            "paths": {} if frozen else bound,
            "frozen": ["/invoices"] if frozen else [],
        },
        "actions": {"press": {"tool": tool_name, "toolset": TOOLSET, "fixed": {argument: value}}},
    }


async def refused_save(user: User) -> dict[str, Any]:
    """A shared live save of a drawn surface with one path bound and its title frozen."""
    drawn = {
        "surfaceId": "invoices",
        "components": [{"id": "root", "component": "Text", "text": {"@path": "/invoices/0"}}],
        "data": {"title": "This month", "invoices": [7]},
    }
    calls = [("list_invoices", {}, "call-1"), ("render_a2ui", drawn, "draw-1")]

    async def chat(messages: list[ModelMessage], info: AgentInfo) -> Any:
        made = sum(isinstance(part, ToolReturnPart) for each in messages for part in each.parts)
        if made == len(calls):
            yield "Here it is."
            return
        name, arguments, call_id = calls[made]
        yield {0: DeltaToolCall(name, json.dumps(arguments), tool_call_id=call_id)}

    async def compiler(messages: list[ModelMessage], info: AgentInfo) -> ModelResponse:
        path = {"pointer": "/invoices", "calls": ["c1"], "expr": "calls.c1"}
        draft = {"paths": [path], "parameters": [], "arguments": []}
        return ModelResponse([ToolCallPart("try_recipe", draft)])

    toolset = FunctionToolset(id="invoices")
    toolset.add_function(
        lambda: [7], name="list_invoices", metadata={"annotations": {"readOnlyHint": True}}
    )
    server = AGUIServer(
        ToolRegistry(),
        model=FunctionModel(stream_function=chat),
        toolsets=[toolset],
        config=build_ag_ui_config(
            a2ui_enabled=True, widget_compiler_model=FunctionModel(compiler)
        ),
        step_store=DefaultStepStore,
        widgets=WidgetMount(model=Widget, pins=Pin),
        id="helper",
        csrf_exempt=True,
    )
    routes = {pattern.name: (pattern.callback, pattern.default_args) for pattern in server.urls[0]}

    async def post(route: str, body: dict[str, Any]) -> Any:
        view, defaults = routes[route]
        sent = {"data": json.dumps(body), "content_type": "application/json"}
        request = AsyncRequestFactory().post("/", **sent)
        request.user = user
        return await view(request, **defaults)

    ran = await post(
        "endpoint",
        {
            "threadId": "t1",
            "runId": "r1",
            "state": {},
            "messages": [{"id": "u1", "role": "user", "content": "How is this month?"}],
            "tools": [],
            "context": [{"description": A2UI_SCHEMA_CONTEXT_DESCRIPTION, "value": BASIC}],
            "forwardedProps": {},
        },
    )
    frames = "".join([chunk.decode() async for chunk in ran.streaming_content])
    assert "RUN_FINISHED" in frames, frames
    asked = {
        "threadId": "t1",
        "messageId": "a2ui-surface-draw-1",
        "title": "This month",
        "scope": "shared",
        "mode": "live",
        "timezone": "Europe/Lisbon",
    }
    response = await post("widgets", asked)
    return {"status": response.status_code, "body": json.loads(response.content)}


def main() -> None:
    call_command("migrate", verbosity=0)
    with connection.schema_editor() as editor:
        editor.create_model(Widget)
        editor.create_model(Pin)
    ana = User.objects.create(username="ana", first_name="Ana", last_name="Sousa")
    rui = User.objects.create(username="rui")
    server = AGUIServer(
        registry(),
        model=FunctionModel(lambda messages, info: None),
        step_store=lambda request: None,
        widgets=WidgetMount(model=Widget, pins=Pin),
        id="helper",
        csrf_exempt=True,
    )
    patterns, _, _ = server.urls
    routes = {pattern.name: (pattern.callback, pattern.default_args) for pattern in patterns}
    factory = RequestFactory()

    def answer(method: str = "get", body: Any = None, **kwargs: Any) -> Any:
        view, defaults = routes["widget" if kwargs else "widgets"]
        sent = {"data": json.dumps(body), "content_type": "application/json"} if body else {}
        request = getattr(factory, method)("/widgets/", **sent)
        request.user = ana

        async def settled() -> Any:
            return await view(request, **defaults, **kwargs)

        response = async_to_sync(settled)()
        return {"status": response.status_code, "body": json.loads(response.content)}

    snapshot = {"mode": "snapshot", "operations": surface("press")}
    saved = [
        ("Open invoices", "personal", ana, live(status="paid")),
        ("Invoices to chase", "personal", ana, live(message="Your invoice is due.")),
        ("Invoices at the end of March", "personal", ana, snapshot),
        ("Invoices as I saw them", "personal", ana, live(frozen=True, status="paid")),
        ("Team pipeline", "shared", rui, live(status="open")),
        ("Budget, locked", "shared", rui, snapshot),
        ("Left by someone", "shared", None, snapshot),
    ]
    ids = {}
    for number, (title, scope, saver, content) in enumerate(saved):
        widget = Widget.objects.create(
            title=title, scope=scope, saved_by=saver, saved_at=NOON, catalog_id=CATALOG, **content
        )
        at = NOON - timedelta(hours=number)
        Widget.objects.filter(pk=widget.pk).update(created_at=at, saved_at=at)
        ids[title] = str(widget.pk)

    def move(title: str, scope: str) -> Any:
        return answer("patch", {"scope": scope}, widget_id=ids[title])

    answers: dict[str, Any] = {"list": answer()}
    answers["shared"] = move("Open invoices", "shared")
    answers["listShared"] = answer()
    answers["takenBack"] = move("Open invoices", "personal")
    answers["snapshotShared"] = move("Invoices at the end of March", "shared")
    answers["buttonRefused"] = move("Invoices to chase", "shared")
    answers["frozenRefused"] = move("Invoices as I saw them", "shared")
    answers["hostRefused"] = move("Left by someone", "personal")
    answers["forbidden"] = move("Budget, locked", "personal")
    answers["takenBackUnseen"] = move("Team pipeline", "personal")
    answers["listUnseen"] = answer()
    answers["notFound"] = move("Team pipeline", "shared")
    answers["saveFrozenRefused"] = async_to_sync(refused_save)(ana)
    sent = Widget.objects.create(
        title="Renewals, sent and locked", scope="shared", catalog_id=CATALOG, **live(status="paid")
    )
    Widget.objects.filter(pk=sent.pk).update(created_at=NOON, saved_at=NOON)
    answers["listManaged"] = answer()
    answers["fetchManaged"] = answer(widget_id=str(sent.pk))
    record = {
        "recordedBy": "record_widget_sharing_fixture.py",
        "djangoAgUi": version("django-ag-ui"),
        "djangoSpecAgents": version("django-spec-agents"),
        "answers": answers,
    }
    OUT.write_text(json.dumps(record, indent=2) + "\n")


if __name__ == "__main__":
    main()
