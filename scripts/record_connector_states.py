"""Record django-ag-ui's newer connector answers into ``tests/fixtures/connector_states.json``.

A connector its host says may not be used, one the caller never signed in to, and a tool whose
always-allow ended, each answered by the released views over the model, policy and store of
``record_connectors_fixture.py``. Run it from the repository root::

    uv run --no-project --with 'django-ag-ui[connectors]==0.140.0' \\
        python scripts/record_connector_states.py
"""

from __future__ import annotations

import json
from importlib.metadata import version

from asgiref.sync import async_to_sync
from django.test import RequestFactory

# Importing it configures Django, so the names that need that come from it.
from record_connectors_fixture import (
    LISTED,
    OUT,
    SEARCH,
    Connector,
    ConnectorAuthorizationView,
    ConnectorListView,
    ConnectorMount,
    Flow,
    Policy,
    Store,
    ToolDefinition,
    User,
    call_command,
    connection,
    connector_editor_view,
)

REASON = "The plan of Acme ended on 1 March: <b>renew it</b> to use this connector."


class PlanPolicy(Policy):
    ended = frozenset()

    def unavailable_reason(self, request, connector):
        return REASON if str(connector.pk) in self.ended else None


def search(*, reads_only):
    """The search tool, which its server says only reads, or no longer says so."""
    return ToolDefinition(
        name="search",
        description="Search issues.",
        parameters_json_schema=SEARCH,
        metadata={"annotations": {"readOnlyHint": True}} if reads_only else None,
    )


def main() -> None:
    call_command("migrate", verbosity=0)
    with connection.schema_editor() as editor:
        editor.create_model(Connector)
    user = User.objects.create(username="recorder")
    policy = PlanPolicy()
    mount = ConnectorMount(policy=policy, store=Store(), flow=Flow())
    editor_view = connector_editor_view.ConnectorEditorView(mount, csrf_exempt=True)
    list_view = ConnectorListView(mount, csrf_exempt=True)
    authorize = ConnectorAuthorizationView(mount, callback=False, csrf_exempt=True)
    factory = RequestFactory()
    listed = [search(reads_only=True), LISTED[1]]

    async def tools(connector, credential, *, on_status=None):
        return listed

    connector_editor_view.list_server_tools = tools

    def sent(view, method, body, *path):
        data = {} if body is None else {"data": json.dumps(body)}
        request = getattr(factory, method)(
            "/connectors/", content_type="application/json", **data
        )
        request.user = user
        response = async_to_sync(view)(request, *path)
        content = json.loads(response.content) if response.content else None
        return {"status": response.status_code, "body": content}

    def add(name, host):
        body = {"name": name, "url": f"https://{host}/mcp"}
        return sent(editor_view, "post", body, None, None)["body"]["id"]

    def put(cid, chosen):
        return sent(editor_view, "put", {"name": "Linear", "tools": chosen}, cid, None)

    def test(cid):
        return sent(editor_view, "post", {}, cid, "test")

    linear = add("Linear", "mcp.linear.app")
    answers = {"neverSignedInTest": test(linear)}
    sent(authorize, "post", {"token": "t"}, linear)

    # An always-allow that ends: approved while the server said the tool only reads.
    always = [
        {key: row[key] for key in ("name", "schemaHash")}
        | {"allowed": True, "alwaysAllowed": row["name"] == "search"}
        for row in test(linear)["body"]["tools"]
    ]
    put(linear, always)
    listed[0] = search(reads_only=False)
    answers["endedList"] = sent(list_view, "get", None)
    answers["endedTest"] = test(linear)
    answers["endedSavedUnmarked"] = put(linear, always)
    answers["endedTestStill"] = test(linear)
    marked = [{**always[0], "newAlwaysAllow": True}, always[1]]
    answers["renewed"] = put(linear, marked)
    answers["renewedTest"] = test(linear)
    renewal = {"name": "Linear", "tools": marked}
    answers["renewedWithoutAlways"] = put(
        linear, [{**marked[0], "alwaysAllowed": False}, always[1]]
    )
    answers["renewedNotBoolean"] = put(
        linear, [{**always[0], "newAlwaysAllow": "yes"}, always[1]]
    )
    gone = listed.pop(0)
    answers["renewedNotListed"] = put(linear, marked)
    listed.insert(0, gone)

    # A connector its host says may not be used, one of each kind of row.
    wiki = add("Shared wiki", "mcp.wiki.example")
    policy.read_only = frozenset({int(wiki)})
    policy.ended = frozenset({linear, wiki})
    answers["unavailableEditorList"] = sent(editor_view, "get", None, None, None)
    answers["unavailable"] = sent(list_view, "get", None)
    answers["unavailableTest"] = test(linear)
    answers["unavailableAuthorize"] = sent(authorize, "get", None, linear)
    off = sent(editor_view, "patch", {"enabled": False}, linear, None)
    answers["unavailableTurnedOff"] = off
    on = sent(editor_view, "patch", {"enabled": True}, linear, None)
    answers["unavailableTurnedOn"] = on

    record = {
        "recordedBy": "record_connector_states.py",
        "djangoAgUi": version("django-ag-ui"),
        "reason": REASON,
        "renewal": renewal,
        "answers": answers,
    }
    out = OUT.with_name("connector_states.json")
    out.write_text(json.dumps(record, indent=2) + "\n")


if __name__ == "__main__":
    main()
