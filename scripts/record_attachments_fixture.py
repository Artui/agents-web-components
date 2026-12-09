#!/usr/bin/env python
"""Record django-ag-ui's attachments answers into ``tests/fixtures/attachments.json``.

Every body is written by the released ``AttachmentsView`` over django-spec-agents'
``DefaultAttachmentStore``. Run it from the repository root::

    uv run --no-project --with 'django-ag-ui==0.102.0' python scripts/record_attachments_fixture.py
"""

from __future__ import annotations

import json
import tempfile
from importlib.metadata import version
from itertools import count
from pathlib import Path

import django
from django.conf import settings

SCRATCH = tempfile.mkdtemp()
settings.configure(
    INSTALLED_APPS=[
        "django.contrib.auth",
        "django.contrib.contenttypes",
        "django_spec_agents.contrib.store",
    ],
    DATABASES={"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": ":memory:"}},
    MEDIA_ROOT=SCRATCH,
    SECRET_KEY="record",
    USE_TZ=True,
)
django.setup()

from asgiref.sync import async_to_sync  # noqa: E402
from django.contrib.auth.models import AnonymousUser, User  # noqa: E402
from django.core.files.uploadedfile import SimpleUploadedFile  # noqa: E402
from django.core.management import call_command  # noqa: E402
from django.test import RequestFactory  # noqa: E402
from django_spec_agents.contrib.store import default_attachment_store  # noqa: E402
from django_spec_agents.contrib.store.default_attachment_store import (  # noqa: E402
    DefaultAttachmentStore,
)
from django_spec_agents.persistence.null_attachment_store import NullAttachmentStore  # noqa: E402
from django_spec_agents.persistence.types.attachment_ref import AttachmentRef  # noqa: E402

from django_ag_ui.config.build_ag_ui_config import build_ag_ui_config  # noqa: E402
from django_ag_ui.persistence.attachments_view import AttachmentsView  # noqa: E402

OUT = Path(__file__).resolve().parent.parent / "tests" / "fixtures" / "attachments.json"


class LinkedStore(DefaultAttachmentStore):
    def _save(self, upload, owner_id):
        ref = super()._save(upload, owner_id)
        url = f"/agent/attachments/{ref.id}/"
        return AttachmentRef(id=ref.id, name=ref.name, mime=ref.mime, size=ref.size, url=url)


class Ids:
    def __init__(self) -> None:
        self._next = count(1)

    @property
    def hex(self) -> str:
        return f"{next(self._next):032x}"


def main() -> None:
    call_command("migrate", verbosity=0)
    ids = Ids()
    default_attachment_store.uuid4 = lambda: ids
    user = User.objects.create(username="recorder")
    factory = RequestFactory()
    config = build_ag_ui_config(
        attachment_max_bytes=64, attachment_allowed_types=["text/plain", "image/png"]
    )

    def answer(store, *, files=None, item=None, method="post", anonymous=False, deny=False):
        path = "/agent/attachments/" if item is None else f"/agent/attachments/{item}/"
        if method == "post":
            request = factory.post(path, data=files or {})
        else:
            request = getattr(factory, method)(path)
        request.user = AnonymousUser() if anonymous else user
        view = AttachmentsView(
            store, csrf_exempt=True, config=config, authorize=(lambda r: False) if deny else None
        )
        response = async_to_sync(view)(request, item)
        return {"status": response.status_code, "body": json.loads(response.content)}

    def upload(name, body, mime):
        return {"file": SimpleUploadedFile(name, body, content_type=mime)}

    store = DefaultAttachmentStore()
    answers = {
        "uploaded": answer(store, files=upload("notes.txt", b"Q3 numbers", "text/plain")),
        "uploadedWithUrl": answer(
            LinkedStore(), files=upload("chart.png", b"\x89PNG\r\n\x1a\n", "image/png")
        ),
        "missingFile": answer(store),
        "tooLarge": answer(store, files=upload("big.txt", b"x" * 65, "text/plain")),
        "typeRefused": answer(store, files=upload("page.html", b"<p>", "text/html")),
        "notFound": answer(store, item="0" * 32, method="get"),
        "unauthenticated": answer(store, files=upload("n.txt", b"n", "text/plain"), anonymous=True),
        "forbidden": answer(store, files=upload("n.txt", b"n", "text/plain"), deny=True),
        "disabled": answer(NullAttachmentStore(), files=upload("n.txt", b"n", "text/plain")),
    }
    record = {
        "recordedBy": "record_attachments_fixture.py",
        "djangoAgUi": version("django-ag-ui"),
        "answers": answers,
    }
    OUT.write_text(json.dumps(record, indent=2) + "\n")


if __name__ == "__main__":
    main()
