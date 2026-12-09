#!/usr/bin/env python
"""Record django-ag-ui's mcp-apps route successes and refusals into ``tests/fixtures/mcp_apps_route.json``.

The answers are the released ``MCPAppsView``'s over a stub toolset that returns MCP-shaped
results, so the envelope is the producer's and the result bodies are the stub's. Run it from the
repository root::

    uv run --no-project --with 'django-ag-ui==0.101.0' python scripts/record_mcp_apps_route_fixture.py
"""

from __future__ import annotations

import asyncio
import json
import sys
from importlib.metadata import version
from pathlib import Path
from typing import Any

import django
from django.conf import settings

settings.configure(DEBUG=True, SECRET_KEY="x", ALLOWED_HOSTS=["*"], ROOT_URLCONF=__name__)
django.setup()

from django.test import RequestFactory  # noqa: E402
from django_ag_ui.agent.mcp_apps_view import MCPAppsView  # noqa: E402

OUT = Path(__file__).resolve().parent.parent / "tests" / "fixtures" / "mcp_apps_route.json"


class _User:
    is_authenticated = True


class _Toolset:
    id = "charts"

    def apply(self, visitor: Any) -> None:
        visitor(self)

    async def call_tool_for_app(self, name: str, arguments: Any) -> dict[str, Any]:
        return {
            "content": [{"type": "text", "text": f"{name} ran"}],
            "structuredContent": {"arguments": arguments},
            "isError": False,
        }

    async def read_resource_for_app(self, uri: str) -> dict[str, Any]:
        text = "<html><body>chart</body></html>"
        return {"contents": [{"uri": uri, "mimeType": "text/html;profile=mcp-app", "text": text}]}


def _post(view: MCPAppsView, body: object) -> dict[str, object]:
    request = RequestFactory().post(
        "/mcp-apps/", data=json.dumps(body), content_type="application/json"
    )
    response = asyncio.run(view(request))
    return {"body": json.loads(response.content), "status": response.status_code}


def record() -> dict[str, object]:
    view = MCPAppsView(lambda: [_Toolset()], get_user=lambda request: _User())
    sent = {
        "toolsCall": {
            "serverId": "charts",
            "method": "tools/call",
            "params": {"name": "render", "arguments": {"kind": "bar"}},
        },
        "resourcesRead": {
            "serverId": "charts",
            "method": "resources/read",
            "params": {"uri": "ui://charts/bar.html"},
        },
    }
    refused = {
        "unknownServer": {"serverId": "nope", "method": "tools/call", "params": {"name": "x"}},
        "unknownMethod": {"serverId": "charts", "method": "prompts/get", "params": {}},
        "badParams": {"serverId": "charts", "method": "tools/call", "params": {}},
    }
    return {
        "recordedBy": "record_mcp_apps_route_fixture.py",
        "djangoAgUi": version("django-ag-ui"),
        "requests": sent,
        "answers": {
            "toolsCall": _post(view, sent["toolsCall"]),
            "resourcesRead": _post(view, sent["resourcesRead"]),
            **{key: _post(view, body) for key, body in refused.items()},
        },
    }


if __name__ == "__main__":
    OUT.write_text(json.dumps(record(), indent=2, sort_keys=True) + "\n")
    sys.stdout.write(f"wrote {OUT.name}\n")
