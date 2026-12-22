#!/usr/bin/env python
"""Record django-spec-agents' argument displays into ``tests/fixtures/tool_arguments.json``.

Three producers, as each one nests differently: a default ``@tool`` (flat), one whose schema
pydantic writes (``$defs`` and ``$ref``), and a service spec (inline, with choice labels). Run it
from the repository root::

    uv run --no-project --with 'django-spec-agents[specs]==0.57.0' \
        --with 'django-service-specs==0.50.0' python scripts/record_tool_arguments_fixture.py
"""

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
from django_service_specs import (  # noqa: E402
    Parameter,
    Parameters,
    ServiceSpec,
    Unrestricted,
    spec_caller_input_schema,
)
from pydantic import BaseModel, Field  # noqa: E402

from django_spec_agents import (  # noqa: E402
    SchemaStrategy,
    ToolRegistry,
    build_tool_catalog,
    tool,
)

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


class Address(BaseModel):
    city: Annotated[str, Field(title="Town")]
    valid_from: datetime.date | None = None
    geo_hash: Annotated[str, Field(json_schema_extra={"x-hidden": True})] = ""


class Line(BaseModel):
    sku: Annotated[str, Field(title="Product code")]
    ship_on: datetime.date
    ship_to: Address | None = None


class Category(BaseModel):
    name: Annotated[str, Field(title="Category name")]
    parent: Category | None = None


@tool(registry, summary="Place an order", schema_strategy=SchemaStrategy.PYDANTIC)
def place_order(
    billing: Address,
    lines: list[Line],
    shipping: Annotated[Address | None, Field(title="Deliver to")] = None,
    category: Category | None = None,
    reminders: list[datetime.date] | None = None,
    slots: list[list[datetime.datetime]] | None = None,
    note: str = "",
) -> str:
    """Place an order."""
    return "placed"


def book_visit(**kwargs: object) -> None:
    """Book a visit."""


SPECS = {
    "book_visit": ServiceSpec(
        service=book_visit,
        permissions=[Unrestricted()],
        reads=Parameters(
            (
                Parameter(
                    "visit",
                    "object",
                    required=True,
                    fields=Parameters(
                        (
                            Parameter("day", "string", required=True, format="date"),
                            Parameter(
                                "priority",
                                "string",
                                choices=("p1", "p2"),
                                choice_labels=(("p1", "Same day"), ("p2", "This week")),
                            ),
                            Parameter("trace", "string", json_schema_extra={"x-hidden": True}),
                        )
                    ),
                ),
                Parameter(
                    "guests",
                    "array",
                    nullable=True,
                    items=Parameters(
                        (
                            Parameter(
                                "role",
                                "string",
                                choices=("adult", "child"),
                                choice_labels=(("adult", "Adult"), ("child", "Under 16")),
                            ),
                        )
                    ),
                ),
            )
        ),
    ),
}


def record() -> dict[str, object]:
    """The catalog and the client-tool schemas, both as django-spec-agents builds them."""
    return {
        "generator": "scripts/record_tool_arguments_fixture.py",
        "djangoSpecAgents": version("django-spec-agents"),
        "catalog": build_tool_catalog(registry, service_specs=SPECS),
        "schemas": {
            **{binding.spec.name: binding.input_schema for binding in registry},
            **{name: spec_caller_input_schema(spec) for name, spec in SPECS.items()},
        },
    }


if __name__ == "__main__":
    OUT.write_text(json.dumps(record(), indent=2) + "\n")
    sys.stdout.write(f"wrote {OUT.name}\n")
