#!/usr/bin/env python
"""Record django-ag-ui's capabilities documents into ``tests/fixtures/capabilities.json``.

Every body is written by the released ``capabilities/`` view of an ``AGUIServer`` mount, and
the directory entries by the released ``AgentsDirectory``, over three mounts: one serving
the run and its tools alone, one with connectors and their editor, one with connectors
without the editor. Run it from the repository root::

    uv run --no-project --with 'django-ag-ui[connectors]==0.101.0' \\
        python scripts/record_capabilities_fixture.py
"""

from __future__ import annotations

import json
from importlib.metadata import version
from pathlib import Path
from typing import Any

import django
from django.conf import settings

settings.configure(
    INSTALLED_APPS=["django.contrib.auth", "django.contrib.contenttypes"],
    DATABASES={"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": ":memory:"}},
    SECRET_KEY="record",
    USE_TZ=True,
    ALLOWED_HOSTS=["testserver"],
    ROOT_URLCONF=__name__,
)
django.setup()

from asgiref.sync import async_to_sync  # noqa: E402
from django.test import RequestFactory  # noqa: E402
from django.urls import path  # noqa: E402
from django_spec_agents.connectors import AbstractConnector  # noqa: E402
from django_spec_agents.registry.tool_registry import ToolRegistry  # noqa: E402
from pydantic_ai.models.test import TestModel  # noqa: E402

from django_ag_ui import AgentsDirectory  # noqa: E402
from django_ag_ui.agent.agui_server import AGUIServer  # noqa: E402
from django_ag_ui.connectors import ConnectorMount  # noqa: E402

OUT = Path(__file__).resolve().parent.parent / "tests" / "fixtures" / "capabilities.json"


class Connector(AbstractConnector):
    class Meta:
        app_label = "auth"


class Policy:
    def visible(self, request: Any) -> Any:
        return Connector.objects.none()

    def can_write(self, request: Any, connector: Connector) -> bool:
        return True

    def new_connector(self, request: Any) -> Connector:
        return Connector()

    def can_always_allow(self, request: Any, connector: Connector, tool_name: str) -> bool:
        return True


class Store:
    async def get(self, connector: Connector, user: Any) -> None:
        return None

    async def save(self, connector: Connector, user: Any, credential: Any) -> None: ...

    async def revoke(self, connector: Connector, user: Any) -> None: ...

    async def revoke_all(self, connector: Connector) -> None: ...


class Flow:
    async def begin(self, request: Any, connector: Connector) -> str:
        return "https://auth.example/authorize"

    async def complete(self, request: Any, connector: Connector) -> str:
        return "token"


def server(mount: str, **options: Any) -> AGUIServer:
    return AGUIServer(
        ToolRegistry(),
        model=TestModel(),
        id=mount,
        namespace=mount,
        name=mount.capitalize(),
        description=f"The {mount} mount.",
        csrf_exempt=True,
        require_authenticated=False,
        **options,
    )


def connectors() -> ConnectorMount:
    return ConnectorMount(Policy(), Store(), Flow())


BARE = server("bare")
EDITED = server("edited", connectors=connectors(), connector_editor=True)
MEMBERS = server("members", connectors=connectors())
DIRECTORY = AgentsDirectory([BARE, EDITED, MEMBERS], namespace="home")
urlpatterns = [
    path("bare/", BARE.urls),
    path("edited/", EDITED.urls),
    path("members/", MEMBERS.urls),
    path("home/", DIRECTORY.urls),
]


def answer(patterns: Any, name: str) -> dict[str, Any]:
    view = next(pattern for pattern in patterns[0] if pattern.name == name).callback
    response = async_to_sync(view)(RequestFactory().get("/"))
    return {"status": response.status_code, "body": json.loads(response.content)}


def record() -> dict[str, Any]:
    """Each mount's document and the directory's entries, as django-ag-ui answers them."""
    return {
        "generator": "scripts/record_capabilities_fixture.py",
        "djangoAgUi": version("django-ag-ui"),
        "documents": {
            mount.id: answer(mount.urls, "capabilities") for mount in (BARE, EDITED, MEMBERS)
        },
        "directory": answer(DIRECTORY.urls, "agents"),
    }


if __name__ == "__main__":
    OUT.write_text(json.dumps(record(), indent=2) + "\n")
    print(f"wrote {OUT.name}")
