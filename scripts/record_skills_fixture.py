#!/usr/bin/env python
"""Record django-ag-ui's skills catalog answers into ``tests/fixtures/skills.json``.

Every body is written by the released ``SkillsView`` over a ``SkillRegistry`` and, for
``withStored``, a skill policy over a real model. Run it from the repository root::

    uv run --no-project --with 'django-ag-ui==0.102.0' python scripts/record_skills_fixture.py
"""

from __future__ import annotations

import json
from importlib.metadata import version
from pathlib import Path

import django
from django.conf import settings

settings.configure(
    INSTALLED_APPS=["django.contrib.auth", "django.contrib.contenttypes"],
    DATABASES={"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": ":memory:"}},
    SECRET_KEY="record",
    USE_TZ=True,
)
django.setup()

from django.contrib.auth.models import AnonymousUser, User  # noqa: E402
from django.core.management import call_command  # noqa: E402
from django.db import connection  # noqa: E402
from django.test import RequestFactory  # noqa: E402
from django_spec_agents.skills import AbstractSkill  # noqa: E402

from django_ag_ui import SkillRegistry  # noqa: E402
from django_ag_ui.skills.skills_view import SkillsView  # noqa: E402

OUT = Path(__file__).resolve().parent.parent / "tests" / "fixtures" / "skills.json"


class Skill(AbstractSkill):
    class Meta:
        app_label = "auth"


class Policy:
    def visible(self, request):
        return Skill.objects.order_by("pk")


def registry() -> SkillRegistry:
    skills = SkillRegistry()
    skills.add("triage", "Triage the inbox", description="Sort new tickets by urgency.")
    skills.add(
        "summarise",
        "Summarise this page",
        "Summarise {page_title} in three bullet points.",
        send_immediately=True,
        chip=True,
    )
    skills.add("draft-reply", "Draft a reply", "Draft a reply to {customer}.")
    return skills


def main() -> None:
    call_command("migrate", verbosity=0)
    with connection.schema_editor() as editor:
        editor.create_model(Skill)
    user = User.objects.create(username="recorder")
    Skill.objects.create(name="weekly-report", description="Summarise the week.", body="b")
    Skill.objects.create(name="triage", description="Shadowed by the registry.", body="b")
    Skill.objects.create(
        name="model-only", description="Not offered to the user.", body="b", user_invocable=False
    )

    def answer(view, *, anonymous=False):
        request = RequestFactory().get("/agent/skills/")
        request.user = AnonymousUser() if anonymous else user
        response = view(request)
        return {"status": response.status_code, "body": json.loads(response.content)}

    answers = {
        "catalog": answer(SkillsView(registry())),
        "withStored": answer(SkillsView(registry(), policy=Policy())),
        "unauthenticated": answer(SkillsView(registry()), anonymous=True),
        "forbidden": answer(SkillsView(registry(), authorize=lambda r: False)),
    }
    record = {
        "recordedBy": "record_skills_fixture.py",
        "djangoAgUi": version("django-ag-ui"),
        "answers": answers,
    }
    OUT.write_text(json.dumps(record, indent=2) + "\n")


if __name__ == "__main__":
    main()
