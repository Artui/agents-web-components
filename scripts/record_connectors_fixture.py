"""Record django-ag-ui's connectors answers into ``tests/fixtures/connectors.json``.

Every body is written by the released ``ConnectorEditorView`` and
``ConnectorAuthorizationView`` over a real model, and the stamped run by the released
``RunConnectors`` recording over the real ``ConnectorToolset``; only the remote server's tool
listing is stood in for. Run it from the repository root::

    uv run --no-project --with 'django-ag-ui[connectors]==0.95.0' \\
        python scripts/record_connectors_fixture.py
"""

from __future__ import annotations

import json
import re
from importlib.metadata import version
from pathlib import Path
from types import SimpleNamespace

import django
from django.conf import settings

settings.configure(
    INSTALLED_APPS=["django.contrib.auth", "django.contrib.contenttypes"],
    DATABASES={"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": ":memory:"}},
    SECRET_KEY="record",
    USE_TZ=True,
    ALLOWED_HOSTS=["testserver"],
)
django.setup()

from ag_ui.core import (
    Interrupt,
    RunFinishedEvent,
    RunFinishedInterruptOutcome,
    ToolCallStartEvent,
)
from asgiref.sync import async_to_sync
from django.contrib.auth.models import AnonymousUser, User
from django.core.management import call_command
from django.db import connection
from django.test import RequestFactory
from django_ag_ui.agent.stamp_connector_calls import stamp_connector_calls
from django_ag_ui.connectors import connector_editor_view
from django_ag_ui.connectors.connector_authorization_view import (
    ConnectorAuthorizationView,
)
from django_ag_ui.connectors.connector_list_view import ConnectorListView
from django_ag_ui.connectors.connectors_changed import connectors_changed
from django_ag_ui.connectors.run_connectors import RunConnectors
from django_ag_ui.connectors.types.connector_mount import ConnectorMount
from django_spec_agents.connectors import (
    AbstractConnector,
    ConnectorUrlRefusedError,
    UrlPolicy,
)
from pydantic_ai import RunContext
from pydantic_ai import mcp as pydantic_mcp
from pydantic_ai.models.test import TestModel
from pydantic_ai.tools import Tool, ToolDefinition
from pydantic_ai.toolsets import FunctionToolset
from pydantic_ai.usage import RunUsage

real_toolset = pydantic_mcp.MCPToolset
OUT = Path(__file__).resolve().parent.parent / "tests" / "fixtures" / "connectors.json"


class OpenPolicy(UrlPolicy):
    def check_url(self, url):
        if "10.0.0.1" in url:
            raise ConnectorUrlRefusedError(
                "A private address: only https to a public host."
            )


class Connector(AbstractConnector):
    class Meta:
        app_label = "auth"

    @classmethod
    def url_policy(cls):
        return OpenPolicy()


class Policy:
    forbid = frozenset({"delete_issue"})
    only = None
    read_only = frozenset()
    forbid_shared = False

    def visible(self, request):
        rows = Connector.objects.order_by("pk")
        return rows if self.only is None else rows.filter(pk__in=self.only)

    def can_write(self, request, connector):
        if self.forbid_shared and connector.shared_credential:
            return False
        return connector.pk not in self.read_only

    def new_connector(self, request):
        return Connector()

    def can_always_allow(self, request, connector, tool_name):
        return tool_name not in self.forbid


class Store:
    def __init__(self):
        self.held = {}

    async def get(self, connector, user):
        return self.held.get((connector.pk, None if user is None else user.pk))

    async def save(self, connector, user, credential):
        self.held[(connector.pk, None if user is None else user.pk)] = credential

    async def revoke(self, connector, user):
        self.held.pop((connector.pk, None if user is None else user.pk), None)

    async def revoke_all(self, connector):
        for key in [key for key in self.held if key[0] == connector.pk]:
            del self.held[key]


class Flow:
    async def begin(self, request, connector):
        return f"https://auth.example/authorize?state={connector.pk}"

    async def complete(self, request, connector):
        if request.GET.get("error"):
            raise RuntimeError("denied")
        return "token"


def tool(name, description, schema):
    return ToolDefinition(
        name=name, description=description, parameters_json_schema=schema
    )


SEARCH = {"type": "object", "properties": {"query": {"type": "string"}}}
LISTED = [
    tool("search", "Search issues.", SEARCH),
    tool("delete_issue", "Delete an issue for good.", {"type": "object"}),
]


def dumped(event):
    wire = event.model_dump(mode="json", by_alias=True)
    wire = {key: value for key, value in wire.items() if value is not None}
    wire.pop("timestamp", None)
    return wire


def stamped_run(policy, mount, user, listed, only, call, read_only=()):
    """One run's events, stamped from what ``RunConnectors`` recorded for the offered names."""
    policy.only, policy.read_only = frozenset(only), frozenset(read_only)

    class Served(FunctionToolset):
        def __init__(self, url, *, id, auth, http_client, include_instructions):
            super().__init__(id=id)
            for one in listed:
                self.add_tool(
                    Tool.from_schema(
                        lambda **_: None,
                        one.name,
                        one.description,
                        one.parameters_json_schema,
                    )
                )

    request = RequestFactory().get("/agent/")
    request.user = user
    connectors = RunConnectors(mount, request, claimed=frozenset())
    ctx = RunContext(
        deps=SimpleNamespace(user=user), model=TestModel(), usage=RunUsage()
    )
    asked = Interrupt(
        id="ask-1",
        reason="tool_approval",
        tool_call_id="call-1",
        metadata={"kind": "approval"},
    )

    async def stream():
        yield ToolCallStartEvent(
            tool_call_id="call-1", tool_call_name=call, parent_message_id="m-1"
        )
        yield RunFinishedEvent(
            thread_id="t-1",
            run_id="r-1",
            outcome=RunFinishedInterruptOutcome(interrupts=[asked]),
        )

    async def collect():
        run = await connectors.toolset().for_run(ctx)
        await run.get_tools(ctx)
        return [
            dumped(event)
            async for event in stamp_connector_calls(stream(), connectors.calls)
        ]

    pydantic_mcp.MCPToolset = Served
    try:
        return async_to_sync(collect)()
    finally:
        pydantic_mcp.MCPToolset = real_toolset
        policy.only, policy.read_only = None, frozenset()


def main() -> None:
    call_command("migrate", verbosity=0)
    with connection.schema_editor() as editor:
        editor.create_model(Connector)
    user = User.objects.create(username="recorder")
    policy = Policy()
    mount = ConnectorMount(policy=policy, store=Store(), flow=Flow())
    editor_view = connector_editor_view.ConnectorEditorView(mount, csrf_exempt=True)
    authorize = ConnectorAuthorizationView(mount, callback=False, csrf_exempt=True)
    callback = ConnectorAuthorizationView(mount, callback=True, csrf_exempt=True)
    factory = RequestFactory()
    listed = list(LISTED)

    async def tools(connector, credential):
        if connector.url.startswith("https://down."):
            raise OSError("no answer")
        if "refused" in connector.url:
            raise ConnectorUrlRefusedError("Resolves to a private address.")
        return listed

    connector_editor_view.list_server_tools = tools

    def answer(method, body=None, *, cid=None, action=None, anonymous=False):
        path = "/connectors/" if cid is None else f"/connectors/{cid}/"
        if method == "get":
            request = factory.get(path)
        else:
            request = getattr(factory, method)(
                path, data=json.dumps(body), content_type="application/json"
            )
        request.user = AnonymousUser() if anonymous else user
        response = async_to_sync(editor_view)(request, cid, action)
        content = json.loads(response.content) if response.content else None
        return {"status": response.status_code, "body": content}

    answers = {"listEmpty": answer("get")}
    answers["created"] = answer(
        "post", {"name": "Linear", "url": "https://mcp.linear.app/mcp"}
    )
    cid = answers["created"]["body"]["id"]
    answers["refusedUrl"] = answer(
        "post", {"name": "Wiki", "url": "http://10.0.0.1/mcp"}
    )
    answers["missingName"] = answer(
        "post", {"name": "", "url": "https://mcp.linear.app/mcp"}
    )
    request = factory.get(f"/connectors/{cid}/authorize/")
    request.user = user
    begun = async_to_sync(authorize)(request, cid)
    answers["authorizeRedirect"] = {
        "status": begun.status_code,
        "location": begun["Location"],
    }
    pages = {}
    for key, query in (("callbackOk", ""), ("callbackFailed", "?error=denied")):
        request = factory.get(f"/connectors/{cid}/callback/{query}")
        request.user = user
        page = async_to_sync(callback)(request, cid).content.decode()
        found = re.search(r"postMessage\((.*), (\".*\")\);", page)
        pages[key] = {
            "message": json.loads(found.group(1)),
            "origin": json.loads(found.group(2)),
        }
    request = factory.post(
        f"/connectors/{cid}/authorize/",
        data='{"token": "t"}',
        content_type="application/json",
    )
    request.user = user
    posted = async_to_sync(authorize)(request, cid)
    answers["authorizePosted"] = {
        "status": posted.status_code,
        "body": json.loads(posted.content),
    }
    answers["firstTest"] = answer("post", {}, cid=cid, action="test")
    review = [
        {
            "name": t["name"],
            "schemaHash": t["schemaHash"],
            "allowed": True,
            "alwaysAllowed": False,
        }
        for t in answers["firstTest"]["body"]["tools"]
    ]
    review[0]["alwaysAllowed"] = True
    answers["reviewed"] = answer("put", {"name": "Linear", "tools": review}, cid=cid)
    answers["list"] = answer("get")
    forbidden = [dict(review[0]), {**review[1], "alwaysAllowed": True}]
    answers["alwaysRefused"] = answer(
        "put", {"name": "Linear", "tools": forbidden}, cid=cid
    )
    run = stamped_run(policy, mount, user, LISTED, [cid], "linear__delete_issue")
    listed[0] = tool("search", "Search issues.", {"type": "object"})
    listed[1] = tool("create_issue", "Open an issue.", {"type": "object"})
    answers["changedTest"] = answer("post", {}, cid=cid, action="test")
    answers["off"] = answer("patch", {"enabled": False}, cid=cid)
    answers["badPatch"] = answer("patch", {"enabled": "no"}, cid=cid)
    answers["removed"] = answer("delete", cid=cid)
    answers["notFound"] = answer("delete", cid=cid)
    down = answer("post", {"name": "Down", "url": "https://down.example/mcp"})
    answers["unreachableTest"] = answer(
        "post", {}, cid=down["body"]["id"], action="test"
    )
    refused = answer("post", {"name": "Wiki", "url": "https://refused.example/mcp"})
    answers["refusedTest"] = answer(
        "post", {}, cid=refused["body"]["id"], action="test"
    )
    answers["unauthenticated"] = answer("get", anonymous=True)
    event = dumped(connectors_changed("7", "Linear"))
    shared = answer(
        "post", {"name": "Shared wiki", "url": "https://mcp.wiki.example/mcp"}
    )
    wiki = shared["body"]["id"]
    request = factory.post(
        f"/connectors/{wiki}/authorize/",
        data='{"token": "t"}',
        content_type="application/json",
    )
    request.user = user
    async_to_sync(authorize)(request, wiki)
    wiki_test = answer("post", {}, cid=wiki, action="test")["body"]["tools"]
    answer(
        "put",
        {
            "name": "Shared wiki",
            "tools": [
                {**t, "allowed": True, "alwaysAllowed": False} for t in wiki_test
            ],
        },
        cid=wiki,
    )
    read_only = stamped_run(
        policy,
        mount,
        user,
        listed,
        [wiki],
        "shared_wiki__create_issue",
        read_only=[int(wiki)],
    )
    team = answer(
        "post",
        {
            "name": "Team drive",
            "url": "https://mcp.drive.example/mcp",
            "sharedCredential": True,
        },
    )
    answers["sharedCreated"] = team
    drive = team["body"]["id"]
    request = factory.post(
        f"/connectors/{drive}/authorize/",
        data='{"token": "t"}',
        content_type="application/json",
    )
    request.user = user
    async_to_sync(authorize)(request, drive)
    chat = answer(
        "post",
        {
            "name": "Team chat",
            "url": "https://mcp.chat.example/mcp",
            "sharedCredential": True,
        },
    )["body"]["id"]
    policy.forbid_shared = True
    answers["sharedRefused"] = answer(
        "post",
        {
            "name": "Vault",
            "url": "https://mcp.vault.example/mcp",
            "sharedCredential": True,
        },
    )
    policy.forbid_shared = False
    pending = answer(
        "post", {"name": "Calendar", "url": "https://mcp.calendar.example/mcp"}
    )["body"]["id"]
    policy.read_only = frozenset({int(wiki), int(drive), int(chat), int(pending)})
    available_view = ConnectorListView(mount, csrf_exempt=True)

    def available():
        request = factory.get("/connectors/available/")
        request.user = user
        response = async_to_sync(available_view)(request)
        return {"status": response.status_code, "body": json.loads(response.content)}

    def authorizing(method, cid):
        request = getattr(factory, method)(f"/connectors/{cid}/authorize/")
        request.user = user
        response = async_to_sync(authorize)(request, cid)
        body = json.loads(response.content) if response.content else None
        return {"status": response.status_code, "body": body}

    answers["available"] = available()
    answers["sharedAuthorizeRefused"] = authorizing("get", chat)
    answers["signedOut"] = authorizing("delete", wiki)
    answers["availableSignedOut"] = available()
    policy.read_only = frozenset()
    record = {
        "recordedBy": "record_connectors_fixture.py",
        "djangoAgUi": version("django-ag-ui"),
        "answers": answers,
        "pages": pages,
        "connectorsChanged": event,
        "toolCallStart": run[0],
        "approvalFinished": run[1],
        "readOnly": {"toolCallStart": read_only[0], "approvalFinished": read_only[1]},
    }
    OUT.write_text(json.dumps(record, indent=2) + "\n")


if __name__ == "__main__":
    main()
