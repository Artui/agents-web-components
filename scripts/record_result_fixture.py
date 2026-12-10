#!/usr/bin/env python
"""Record list results from django-spec-agents' ``SpecToolset`` into
``tests/fixtures/tool_results.json``.

Each string is what pydantic-ai puts on the wire for the tool's return: the producer's page
envelope, with a ``timestamp()`` field already formatted. The specs match the ones
``record_tools_fixture.py`` marks, so the catalog's ``result`` roles describe these rows. Run it
from the repository root::

    uv run --no-project --with 'django-spec-agents[specs]==0.42.0' \
        --with 'django-service-specs==0.43.0' \
        python scripts/record_result_fixture.py
"""

from __future__ import annotations

import datetime
import json
from importlib.metadata import version
from pathlib import Path
from types import SimpleNamespace

import django
from django.conf import settings

settings.configure(
    INSTALLED_APPS=["django.contrib.auth", "django.contrib.contenttypes"],
    DATABASES={"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": ":memory:"}},
    SECRET_KEY="record",
    USE_I18N=False,
    USE_TZ=True,
    TIME_ZONE="America/Chicago",
)
django.setup()

from django.contrib.auth.models import User  # noqa: E402
from django.core.management import call_command  # noqa: E402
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
from django_spec_agents.spec_tools import SpecToolset  # noqa: E402
from pydantic_ai import Agent  # noqa: E402
from pydantic_ai.messages import ToolReturnPart  # noqa: E402
from pydantic_ai.models.test import TestModel  # noqa: E402

OUT = Path(__file__).resolve().parent.parent / "tests" / "fixtures" / "tool_results.json"


def at(month: int) -> datetime.datetime:
    return datetime.datetime(2026, month, 1, 9, 30, tzinfo=datetime.UTC)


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


def row(pk: int, number: int, month: int, note: str) -> dict:
    return {"id": pk, "number": f"INV-{number}", "due_at": at(month), "secret": "s", "note": note}


def pay_invoice(pk: int) -> None: ...


def listing(rows: list[dict], **extra) -> SelectorSpec:
    return SelectorSpec(
        kind=SelectorKind.LIST,
        selector=lambda user: rows,
        presenter=InvoiceRow(),
        permissions=[Unrestricted()],
        **extra,
    )


TWO = [row(41, 1, 3, "first"), row(42, 2, 4, "second")]
SPECS = {
    "list_invoices": listing(TWO),
    "list_later_invoices": listing([row(43, 3, 5, "third")]),
    "list_payable_invoices": listing(
        TWO, affordances={"pay": ServiceSpec(service=pay_invoice, permissions=[Unrestricted()])}
    ),
}


def wire(name: str, user: User) -> str:
    agent = Agent(TestModel(call_tools=[name]), toolsets=[SpecToolset(SPECS)])
    run = agent.run_sync("go", deps=SimpleNamespace(user=user))
    [part] = [
        part
        for message in run.all_messages()
        for part in message.parts
        if isinstance(part, ToolReturnPart)
    ]
    return part.model_response_str()


def main() -> None:
    call_command("migrate", verbosity=0)
    user = User.objects.create(username="recorder")
    record = {
        "recordedBy": "record_result_fixture.py",
        "djangoSpecAgents": version("django-spec-agents"),
        "djangoServiceSpecs": version("django-service-specs"),
        "results": {name: wire(name, user) for name in SPECS},
    }
    OUT.write_text(json.dumps(record, indent=2) + "\n")


if __name__ == "__main__":
    main()
