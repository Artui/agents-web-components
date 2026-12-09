#!/usr/bin/env python
"""Record django-ag-ui's transcription answers into ``tests/fixtures/transcribe.json``.

Every body is written by the released ``TranscribeView``; the backend is a stand-in, since
the text is the provider's and the shape around it is the view's. Run it from the
repository root::

    uv run --no-project --with 'django-ag-ui==0.102.0' python scripts/record_transcribe_fixture.py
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
    CACHES={"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}},
    SECRET_KEY="record",
    USE_TZ=True,
)
django.setup()

from asgiref.sync import async_to_sync  # noqa: E402
from django.contrib.auth.models import AnonymousUser, User  # noqa: E402
from django.core.files.uploadedfile import SimpleUploadedFile  # noqa: E402
from django.core.management import call_command  # noqa: E402
from django.test import RequestFactory  # noqa: E402

from django_ag_ui import FixedWindowThrottle, NullTranscriptionBackend  # noqa: E402
from django_ag_ui.agent import fixed_window_throttle  # noqa: E402
from django_ag_ui.config.build_ag_ui_config import build_ag_ui_config  # noqa: E402
from django_ag_ui.persistence.transcribe_view import TranscribeView  # noqa: E402

OUT = Path(__file__).resolve().parent.parent / "tests" / "fixtures" / "transcribe.json"


class Backend:
    async def transcribe(self, audio, *, request):
        return "Summarise the open tickets."


def main() -> None:
    call_command("migrate", verbosity=0)
    fixed_window_throttle.time.time = lambda: 1_800_000_000.0
    user = User.objects.create(username="recorder")
    factory = RequestFactory()
    config = build_ag_ui_config(
        transcription_max_bytes=64, transcription_allowed_types=["audio/webm"]
    )

    def answer(backend, *, audio=None, anonymous=False, throttle=None, deny=False):
        request = factory.post("/agent/transcribe/", data=audio or {})
        request.user = AnonymousUser() if anonymous else user
        refuse = (lambda r: False) if deny else None
        view = TranscribeView(
            backend, csrf_exempt=True, config=config, throttle=throttle, authorize=refuse
        )
        response = async_to_sync(view)(request)
        return {"status": response.status_code, "body": json.loads(response.content)}

    def clip(body=b"webm", mime="audio/webm"):
        return {"audio": SimpleUploadedFile("recording.webm", body, content_type=mime)}

    backend = Backend()
    once = FixedWindowThrottle(max_runs=1, per_seconds=60, namespace="record-transcribe")
    answer(backend, audio=clip(), throttle=once)
    answers = {
        "transcribed": answer(backend, audio=clip()),
        "missingAudio": answer(backend),
        "tooLarge": answer(backend, audio=clip(b"x" * 65)),
        "typeRefused": answer(backend, audio=clip(mime="video/mp4")),
        "throttled": answer(backend, audio=clip(), throttle=once),
        "unauthenticated": answer(backend, audio=clip(), anonymous=True),
        "forbidden": answer(backend, audio=clip(), deny=True),
        "disabled": answer(NullTranscriptionBackend(), audio=clip()),
    }
    record = {
        "recordedBy": "record_transcribe_fixture.py",
        "djangoAgUi": version("django-ag-ui"),
        "answers": answers,
    }
    OUT.write_text(json.dumps(record, indent=2) + "\n")


if __name__ == "__main__":
    main()
