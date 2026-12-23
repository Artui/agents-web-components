#!/usr/bin/env python
"""Record django-ag-ui's mentions answers into ``tests/fixtures/mentions.json``.

Every body is written by the released ``mentions/`` view of an ``AGUIServer`` mount with two
sources, and the directory entry and capabilities by the same mount. Run it from the
repository root::

    uv run --no-project --with 'django-ag-ui==0.116.0' python scripts/record_mentions_fixture.py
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
    ALLOWED_HOSTS=["*"],
    ROOT_URLCONF=__name__,
)
django.setup()

from asgiref.sync import async_to_sync  # noqa: E402
from django.contrib.auth.models import AnonymousUser, User  # noqa: E402
from django.test import RequestFactory  # noqa: E402
from django.urls import path  # noqa: E402
from django_spec_agents.registry.tool_registry import ToolRegistry  # noqa: E402
from pydantic_ai.models.test import TestModel  # noqa: E402

from django_ag_ui import AgentsDirectory, MentionMatch, MentionSource  # noqa: E402
from django_ag_ui.agent.agui_server import AGUIServer  # noqa: E402
from django_ag_ui.mentions.mentions_view import MentionsView  # noqa: E402

OUT = Path(__file__).resolve().parent.parent / "tests" / "fixtures" / "mentions.json"

PEOPLE = [
    MentionMatch("42", "person", "Ana Silva", "Sales"),
    MentionMatch("43", "person", "Anders Berg"),
    MentionMatch("7", "team", "Analytics", "Six people"),
]
THREADS = [MentionMatch("t-9", "thread", "Quarterly plan")]


def source(name: str, trigger: str, label: str, offered: list[MentionMatch]) -> MentionSource:
    return MentionSource(
        name=name,
        trigger=trigger,
        label=label,
        kinds={match.kind for match in offered},
        search=lambda request, query: [
            match for match in offered if query.lower() in match.label.lower()
        ],
        resolve=lambda request, refs: {},
    )


SOURCES = [
    source("people", "@", "People", PEOPLE),
    source("threads", "#", "Conversations", THREADS),
]


class Throttle:
    def consume(self, request: Any) -> int:
        return 7


SERVER = AGUIServer(
    ToolRegistry(),
    model=TestModel(),
    id="helper",
    namespace="helper",
    name="Helper",
    csrf_exempt=True,
    require_authenticated=False,
    mentions=SOURCES,
)
DIRECTORY = AgentsDirectory([SERVER], namespace="home")
urlpatterns = [path("agent/", SERVER.urls), path("home/", DIRECTORY.urls)]


def mounted(patterns: Any, name: str) -> Any:
    return next(pattern for pattern in patterns[0] if pattern.name == name).callback


def answer(view: Any, query: dict[str, str] | None = None, *, user: Any = None) -> dict[str, Any]:
    request = RequestFactory().get("/", query or {})
    request.user = user or AnonymousUser()
    response = async_to_sync(view)(request)
    return {"status": response.status_code, "body": json.loads(response.content)}


def record() -> dict[str, Any]:
    """The route's answers, then what else of the mount names it."""
    view = mounted(SERVER.urls, "mentions")
    user = User(username="recorder")
    return {
        "recordedBy": "record_mentions_fixture.py",
        "djangoAgUi": version("django-ag-ui"),
        "answers": {
            "triggers": answer(view),
            "suggestions": answer(view, {"trigger": "people", "q": ""}),
            "matches": answer(view, {"trigger": "people", "q": "ana"}),
            "threads": answer(view, {"trigger": "threads", "q": "plan"}),
            "noMatches": answer(view, {"trigger": "people", "q": "zzz"}),
            "tooLong": answer(view, {"trigger": "people", "q": "a" * 201}),
            "unknownTrigger": answer(view, {"trigger": "@", "q": ""}),
            "unauthenticated": answer(MentionsView(SOURCES)),
            "forbidden": answer(MentionsView(SOURCES, authorize=lambda r: False), user=user),
            "throttled": answer(
                MentionsView(SOURCES, require_authenticated=False, throttle=Throttle()),
                {"trigger": "people", "q": "ana"},
            ),
        },
        "capabilities": answer(mounted(SERVER.urls, "capabilities"))["body"],
        "directory": answer(mounted(DIRECTORY.urls, "agents"))["body"],
    }


if __name__ == "__main__":
    OUT.write_text(json.dumps(record(), indent=2) + "\n")
    print(f"wrote {OUT.name}")
