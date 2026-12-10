#!/usr/bin/env python
"""Record django-ag-ui's tool catalog answers into ``tests/fixtures/tools.json``.

Every body is written by the released ``ToolsView`` over a ``@tool`` registry and two marked
LIST specs (each entry carries the catalog's ``result`` roles); the second links each row to a
service, so its rows carry ``affordances``, which the kernel's roles mark a handle. Run it from
the repository root::

    uv run --no-project --with 'django-ag-ui==0.103.1' \
        --with 'django-spec-agents[specs]==0.42.0' --with 'django-service-specs==0.43.0' \
        python scripts/record_tools_fixture.py
"""

from __future__ import annotations

import datetime
import json
from importlib.metadata import version
from pathlib import Path
from typing import Annotated, Literal

import django
from django.conf import settings

settings.configure(
    INSTALLED_APPS=["django.contrib.auth", "django.contrib.contenttypes"],
    DATABASES={"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": ":memory:"}},
    SECRET_KEY="record",
    USE_I18N=False,
    USE_TZ=True,
)
django.setup()

from django.contrib.auth.models import AnonymousUser, User  # noqa: E402
from django.core.management import call_command  # noqa: E402
from django.db import models  # noqa: E402
from django.test import RequestFactory  # noqa: E402
from django_service_specs import (  # noqa: E402
    FieldMarking,
    Output,
    OutputField,
    Presenter,
    SelectorKind,
    SelectorSpec,
    ServiceSpec,
    Unrestricted,
)
from django_spec_agents import ToolRegistry, tool  # noqa: E402
from pydantic import Field  # noqa: E402

from django_ag_ui.agent.tools_view import ToolsView  # noqa: E402

OUT = Path(__file__).resolve().parent.parent / "tests" / "fixtures" / "tools.json"

registry = ToolRegistry()


class Status(models.TextChoices):
    OPEN = "open", "Awaiting reply"
    DONE = "done", "Closed"


@tool(registry, summary="File a ticket", summary_template="File a ticket for {customer_ref}")
def file_ticket(
    due_date: datetime.date,
    status: Status,
    customer_ref: Annotated[str, Field(title="Customer")],
    mode: Literal["fast", "slow"] = "fast",
    trace_id: Annotated[str, Field(json_schema_extra={"x-hidden": True})] = "",
) -> str:
    """File a support ticket."""
    return "filed"


@tool(registry)
def list_open_orders(limit: int = 10) -> str:
    return "[]"


class InvoiceRow(Presenter):
    def output(self) -> Output:
        return Output(
            (
                OutputField("id", "integer", marking=FieldMarking.handle()),
                OutputField("number", "string", marking=FieldMarking.label()),
                OutputField(
                    "due_at", "string", format="date-time", marking=FieldMarking.timestamp()
                ),
                OutputField("secret", "string", marking=FieldMarking.hidden()),
                OutputField("note", "string"),
            )
        )

    def present(self, value: dict) -> dict:
        return {field.name: value[field.name] for field in self.output()}


list_invoices = SelectorSpec(
    kind=SelectorKind.LIST,
    selector=lambda user: [],
    presenter=InvoiceRow(),
    permissions=[Unrestricted()],
)


def pay_invoice(pk: int) -> None: ...


list_payable_invoices = SelectorSpec(
    kind=SelectorKind.LIST,
    selector=lambda user: [],
    presenter=InvoiceRow(),
    permissions=[Unrestricted()],
    affordances={"pay": ServiceSpec(service=pay_invoice, permissions=[Unrestricted()])},
)


def main() -> None:
    call_command("migrate", verbosity=0)
    user = User.objects.create(username="recorder")

    def answer(*, anonymous=False, deny=False):
        view = ToolsView(
            registry,
            service_specs={
                "list_invoices": list_invoices,
                "list_payable_invoices": list_payable_invoices,
            },
            authorize=(lambda r: False) if deny else None,
        )
        request = RequestFactory().get("/agent/tools/")
        request.user = AnonymousUser() if anonymous else user
        response = view(request)
        return {"status": response.status_code, "body": json.loads(response.content)}

    record = {
        "recordedBy": "record_tools_fixture.py",
        "djangoAgUi": version("django-ag-ui"),
        "djangoSpecAgents": version("django-spec-agents"),
        "djangoServiceSpecs": version("django-service-specs"),
        "answers": {
            "catalog": answer(),
            "unauthenticated": answer(anonymous=True),
            "forbidden": answer(deny=True),
        },
    }
    OUT.write_text(json.dumps(record, indent=2) + "\n")


if __name__ == "__main__":
    main()
