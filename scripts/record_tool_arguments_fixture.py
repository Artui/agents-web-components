#!/usr/bin/env python
from __future__ import annotations

import datetime
import json
import sys
from importlib.metadata import version
from pathlib import Path
from typing import Annotated, Literal

import django
from django.conf import settings

settings.configure(INSTALLED_APPS=[], USE_I18N=False)
django.setup()

from django.db import models  # noqa: E402
from pydantic import Field  # noqa: E402

from django_spec_agents import ToolRegistry, build_tool_catalog, tool  # noqa: E402

OUT = Path(__file__).resolve().parent.parent / "tests" / "fixtures" / "tool_arguments.json"

registry = ToolRegistry()


class Status(models.TextChoices):
    OPEN = "open", "Awaiting reply"
    DONE = "done", "Closed"


@tool(registry, summary="File a ticket")
def file_ticket(
    due_date: datetime.date,
    status: Status,
    customer_ref: Annotated[str, Field(title="Customer")],
    mode: Literal["fast", "slow"] = "fast",
    trace_id: Annotated[str, Field(json_schema_extra={"x-hidden": True})] = "",
    reminder_at: datetime.datetime | None = None,
    follow_up: Status | None = None,
    query: str = "",
) -> str:
    """File a support ticket."""
    return "filed"


@tool(registry, summary="Ping")
def ping(note: str = "") -> str:
    """Check the server is up."""
    return "pong"


def record() -> dict[str, object]:
    """The catalog and the client-tool schemas, both as django-spec-agents builds them."""
    return {
        "generator": "scripts/record_tool_arguments_fixture.py",
        "djangoSpecAgents": version("django-spec-agents"),
        "catalog": build_tool_catalog(registry),
        "schemas": {binding.spec.name: binding.input_schema for binding in registry},
    }


if __name__ == "__main__":
    OUT.write_text(json.dumps(record(), indent=2) + "\n")
    sys.stdout.write(f"wrote {OUT.name}\n")
