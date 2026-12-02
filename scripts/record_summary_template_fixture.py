#!/usr/bin/env python
from __future__ import annotations

import json
import sys
from importlib.metadata import version
from pathlib import Path

import django
from django.conf import settings

settings.configure(INSTALLED_APPS=[], USE_I18N=False)
django.setup()

from django_spec_agents import ToolRegistry, build_tool_catalog, tool  # noqa: E402

OUT = Path(__file__).resolve().parent.parent / "tests" / "fixtures" / "summary_template.json"

registry = ToolRegistry()


@tool(registry, summary="Search orders", summary_template="Search orders for {query} in {status}")
def search_orders(query: str, status: str = "open", limit: int = 10) -> list[str]:
    """Find orders matching a query."""
    return []


@tool(registry, summary="Tag a record", summary_template="Tag {record} with {tags}")
def tag_record(record: str, tags: list[str]) -> str:
    """Tag a record."""
    return record


@tool(registry, summary="Ping")
def ping() -> str:
    """Check the server is up."""
    return "pong"


def record() -> dict[str, object]:
    """The catalog and the client-tool schemas, both as django-spec-agents builds them."""
    return {
        "generator": "scripts/record_summary_template_fixture.py",
        "djangoSpecAgents": version("django-spec-agents"),
        "catalog": build_tool_catalog(registry),
        "schemas": {binding.spec.name: binding.input_schema for binding in registry},
    }


if __name__ == "__main__":
    OUT.write_text(json.dumps(record(), indent=2) + "\n")
    sys.stdout.write(f"wrote {OUT.name}\n")
