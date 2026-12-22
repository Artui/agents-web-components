#!/usr/bin/env python
"""Record django-ag-ui's widget list and scope moves into ``tests/fixtures/widget_sharing.json``.

Every body is written by the released ``WidgetsView``, mounted by ``AGUIServer`` over a real
widget model, whose policy shows a shared widget to everyone and a personal one to its saver.
Run it from the repository root::

    uv run --no-project --with 'django-ag-ui==0.114.0' --with 'django-spec-agents==0.57.0' \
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
from django_spec_agents.registry.decorator import tool  # noqa: E402
from django_spec_agents.registry.tool_registry import ToolRegistry  # noqa: E402
from django_spec_agents.widgets.abstract_widget import AbstractWidget  # noqa: E402
from django_spec_agents.widgets.abstract_widget_pin import AbstractWidgetPin  # noqa: E402
from django_spec_agents.widgets.types.widget_policy import WidgetPolicy  # noqa: E402
from pydantic_ai.models.function import FunctionModel  # noqa: E402

from django_ag_ui import AGUIServer  # noqa: E402
from django_ag_ui.widgets.types.widget_mount import WidgetMount  # noqa: E402

OUT = Path(__file__).resolve().parent.parent / "tests" / "fixtures" / "widget_sharing.json"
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
    record = {
        "recordedBy": "record_widget_sharing_fixture.py",
        "djangoAgUi": version("django-ag-ui"),
        "djangoSpecAgents": version("django-spec-agents"),
        "answers": answers,
    }
    OUT.write_text(json.dumps(record, indent=2) + "\n")


if __name__ == "__main__":
    main()
