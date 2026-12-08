"""Record django-ag-ui's connector MCP Apps answers into ``tests/fixtures/connector_views.json``.

The stamped activities are encoded by the released ``stamp_connector_calls`` and
``EventEncoder``, and every route answer is written by the released ``ConnectorEditorView``
and ``MCPAppsView`` over a real model and a real django-spec-mcp server reached in process.
The models and people come from django-ag-ui's own test apps, so it runs against a checkout
of django-ag-ui at the recorded tag, named as the one argument. From the repository root::

    git -C ../django-ag-ui worktree add --detach /path/to/dagui v0.98.0
    uv run --no-project --with 'django-ag-ui[connectors,mcp]==0.98.0' \\
        python scripts/record_connector_views.py /path/to/dagui
"""

from __future__ import annotations

import asyncio
import importlib
import json
import sys
from pathlib import Path
from typing import Any

import django
from django.conf import settings

HERE = Path(__file__).resolve().parent
sys.path.append(str(Path(sys.argv[1]).resolve()))

settings.configure(
    SECRET_KEY="test",
    DEBUG=False,
    ALLOWED_HOSTS=["*"],
    USE_TZ=True,
    INSTALLED_APPS=[
        "django.contrib.contenttypes",
        "django.contrib.auth",
        "tests.skillapp",
        "tests.connectorapp",
    ],
    DATABASES={"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": ":memory:"}},
    MIDDLEWARE=[],
    CACHES={"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}},
    DEFAULT_AUTO_FIELD="django.db.models.AutoField",
    ROOT_URLCONF="__main__",
)
django.setup()

import django_ag_ui
import django_spec_agents.connectors as connectors_module
import httpx2
from ag_ui.core import ActivitySnapshotEvent
from ag_ui.encoder import EventEncoder
from asgiref.sync import async_to_sync
from django.core.handlers.asgi import ASGIHandler
from django.core.management import call_command
from django.urls import path
from django_ag_ui.agent.mcp_apps_view import MCPAppsView
from django_ag_ui.agent.stamp_connector_calls import stamp_connector_calls
from django_ag_ui.connectors import ConnectorEditorView, ConnectorMount
from django_ag_ui.connectors.utils import available_entry, list_server_tools
from django_service_specs import Parameter, Parameters, ServiceSpec, Unrestricted
from django_spec_agents.connectors import ApprovedTool, snapshot_tool
from django_spec_mcp import MCPServer
from django_spec_mcp.auth.backends.allow_any_backend import AllowAnyBackend
from django_spec_mcp.registry.types.ui_tool_meta import UIToolMeta
from django_spec_mcp.types.ui_visibility import UIVisibility
from tests.connectorapp.models import TenantConnectorPolicy
from tests.connectorapp.people import BrokenStore, FakeFlow, MemoryStore, connector
from tests.skillapp.models import Tenant
from tests.skillapp.people import member, request_as

OUT = HERE.parent / "tests" / "fixtures" / "connector_views.json"
URL = "https://mcp.linear.app/mcp/"
VIEW = "ui://linear/issues.html"
HTML = "<!doctype html><title>issues</title>"


def _issues(*, query: str) -> dict[str, Any]:
    return {"issues": [query]}


def _create_issue(*, title: str) -> dict[str, Any]:
    return {"title": title}


def _close_issue(*, id: str) -> dict[str, Any]:
    return {"closed": id}


server = MCPServer(name="linear", auth_backend=AllowAnyBackend())
server.register_ui_resource(name="issues", uri=VIEW, html=HTML)
server.register_tool(
    ServiceSpec(
        service=_issues,
        reads=Parameters.of(Parameter("query", "string", required=True)),
        permissions=[Unrestricted()],
        atomic=False,
    ),
    name="search_issues",
    description="Search issues.",
    ui=UIToolMeta(resource_uri=VIEW),
)
server.register_tool(
    ServiceSpec(
        service=_create_issue,
        reads=Parameters.of(Parameter("title", "string", required=True)),
        permissions=[Unrestricted()],
        atomic=False,
    ),
    name="create_issue",
    description="Create an issue.",
)
server.register_tool(
    ServiceSpec(
        service=_close_issue,
        reads=Parameters.of(Parameter("id", "string", required=True)),
        permissions=[Unrestricted()],
        atomic=False,
    ),
    name="close_issue",
    description="Close an issue.",
    ui=UIToolMeta(resource_uri=VIEW, visibility=[UIVisibility.APP]),
)
urlpatterns = [path("mcp/", server.async_urls)]

_real_client = connectors_module.connector_http_client


def _wired_client(url_policy: Any) -> httpx2.AsyncClient:
    inner = httpx2.ASGITransport(app=ASGIHandler())
    return _real_client(url_policy, lambda: inner)


for _name in (
    "django_spec_agents.connectors",
    "django_spec_agents.connectors.connector_server_toolset",
    "django_spec_agents.connectors.utils",
    "django_ag_ui.connectors.utils",
):
    importlib.import_module(_name).connector_http_client = _wired_client


async def _stream(*events: Any) -> Any:
    for event in events:
        yield event


def _activity() -> ActivitySnapshotEvent:
    content = {
        "resourceUri": VIEW,
        "toolInput": {"query": "open bugs"},
        "result": {"content": [{"type": "text", "text": "2 open bugs"}]},
        "serverId": "connector-7",
        "serverHash": "connector-7",
    }
    return ActivitySnapshotEvent(message_id="view-1", activity_type="mcp-apps", content=content)


def _wire(calls: dict[str, Any], views: Any) -> dict[str, Any]:
    async def run() -> list[Any]:
        return [e async for e in stamp_connector_calls(_stream(_activity()), calls, views)]

    (event,) = asyncio.run(run())
    frame = EventEncoder().encode(event)
    assert frame.startswith("data: ") and frame.endswith("\n\n")
    return json.loads(frame[len("data: ") :])


def _linear(*, editable: bool, shared: bool) -> dict[str, Any]:
    return {
        "linear_search": {
            "id": "7",
            "name": "Linear",
            "host": "mcp.linear.app",
            "editable": editable,
            "sharedCredential": shared,
        }
    }


def _answer(response: Any) -> dict[str, Any]:
    return {"status": response.status_code, "body": json.loads(response.content)}


def _editor(user: Any, method: str, body: Any, cid: str, action: Any, store: Any) -> Any:
    mount = ConnectorMount(TenantConnectorPolicy(), store, FakeFlow())
    view = ConnectorEditorView(mount, csrf_exempt=True)
    return _answer(async_to_sync(view)(request_as(user, method, body), cid, action))


def _editor_keys() -> dict[str, Any]:
    acme = Tenant.objects.create(name="acme")
    ann = member("ann", acme)
    row = connector(acme, "Linear", ann, url=URL, allowed_tools=["search_issues", "create_issue"])
    listed = {t.name: t for t in async_to_sync(list_server_tools)(row, "token")}
    viewed = snapshot_tool(listed["search_issues"])
    assert viewed.view_uri == VIEW, viewed
    row.set_approved_tools(
        [
            ApprovedTool("search_issues", viewed.schema_hash, None),
            snapshot_tool(listed["create_issue"]),
        ]
    )
    row.save()
    store = MemoryStore()
    store.held[(row.pk, ann.pk)] = "token"
    cid = str(row.pk)
    out: dict[str, Any] = {}
    out["viewTest"] = _editor(ann, "post", {}, cid, "test", store)
    echoed = [
        {
            "name": t["name"],
            "schemaHash": t["schemaHash"],
            "allowed": t["allowed"],
            "alwaysAllowed": t["alwaysAllowed"],
            "viewUri": t["viewUri"],
        }
        for t in out["viewTest"]["body"]["tools"]
    ]
    out["viewSavedRequest"] = {"name": "Linear", "tools": echoed}
    out["viewSaved"] = _editor(ann, "put", out["viewSavedRequest"], cid, None, store)
    out["viewApproved"] = _editor(ann, "post", {}, cid, "test", store)
    out["needsSignInTest"] = _editor(ann, "post", {}, cid, "test", BrokenStore(row))
    stale = [{**echoed[0], "viewUri": "ui://linear/other.html"}, *echoed[1:]]
    out["staleReview"] = _editor(ann, "put", {"name": "Linear", "tools": stale}, cid, None, store)
    out.update(_app_keys(ann, cid, store, echoed))
    return out


def _app_keys(ann: Any, cid: str, store: Any, echoed: list[dict[str, Any]]) -> dict[str, Any]:
    tested = _editor(ann, "post", {}, cid, "test", store)
    app = [
        {
            "name": t["name"],
            "schemaHash": t["schemaHash"],
            "allowed": True,
            "alwaysAllowed": False,
            "appOnly": True,
            "viewUri": t["viewUri"],
        }
        for t in tested["body"]["appTools"]
    ]
    saved = {"name": "Linear", "tools": [*echoed, *app]}
    return {
        "appToolsTest": tested,
        "appToolsSavedRequest": saved,
        "appToolsSaved": _editor(ann, "put", saved, cid, None, store),
        "appToolsApproved": _editor(ann, "post", {}, cid, "test", store),
    }


class _Audit:
    def record(self, event: Any) -> None: ...


def _apps(
    user: Any, row: Any, store: Any, method: str, params: dict[str, Any] | None = None
) -> dict[str, Any]:
    mount = ConnectorMount(TenantConnectorPolicy(), store, FakeFlow(), views=True)
    view = MCPAppsView(list, connectors=mount, audit_logger=_Audit(), csrf_exempt=True)
    if params is None:
        params = {"uri": VIEW} if method == "resources/read" else {"name": "search_issues"}
    body = {"serverId": f"connector-{row.pk}", "method": method, "params": params}
    return _answer(async_to_sync(view)(request_as(user, "post", body)))


def _apps_keys() -> dict[str, Any]:
    acme = Tenant.objects.create(name="globex")
    bob = member("bob", acme)
    row = connector(acme, "Linear", bob, url=URL, allowed_tools=["search_issues"])
    row.set_approved_tools([ApprovedTool("search_issues", "h", view_uri=VIEW)])
    row.save()
    held = MemoryStore()
    held.held[(row.pk, bob.pk)] = "token"
    keys = {
        "viewNotConnected": _apps(bob, row, MemoryStore(), "resources/read"),
        "viewSignInAgain": _apps(bob, row, BrokenStore(row), "resources/read"),
        "viewToolsCallRefused": _apps(bob, row, held, "tools/call"),
    }
    closing = {"name": "close_issue", "arguments": {"id": "ENG-1"}}
    keys["appToolCallRefused"] = _apps(bob, row, held, "tools/call", closing)
    row.allowed_tools = ["search_issues", "close_issue"]
    row.set_approved_tools([ApprovedTool("search_issues", "h", view_uri=VIEW)])
    row.save()
    tested = _editor(bob, "post", {}, str(row.pk), "test", held)
    (app,) = tested["body"]["appTools"]
    row.set_approved_tools(
        [
            ApprovedTool("search_issues", "h", view_uri=VIEW),
            ApprovedTool("close_issue", app["schemaHash"], app["viewUri"], True),
        ]
    )
    row.save()
    keys["appToolCall"] = _apps(bob, row, held, "tools/call", closing)
    keys["availableReadOnly"] = available_entry(row, editable=False, authorized=True)
    return keys


def main() -> None:
    call_command("migrate", run_syncdb=True, verbosity=0)
    fixture: dict[str, Any] = {
        "recordedBy": Path(__file__).name,
        "djangoAgUi": django_ag_ui.__version__,
        "stampedActivity": _wire(
            _linear(editable=True, shared=False), {"7": ["https://api.linear.app"]}
        ),
        "stampedActivityShared": _wire(_linear(editable=False, shared=True), {"7": []}),
        "unstampedActivity": _wire(_linear(editable=True, shared=False), None),
        **_editor_keys(),
        **_apps_keys(),
    }
    assert fixture["djangoAgUi"] == "0.98.0", fixture["djangoAgUi"]
    text = json.dumps(fixture, indent=2) + "\n"
    assert str(Path.home()) not in text and str(HERE.parent) not in text
    OUT.write_text(text)


if __name__ == "__main__":
    main()
