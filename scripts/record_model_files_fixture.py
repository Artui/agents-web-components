#!/usr/bin/env python
from __future__ import annotations

import asyncio
import json
import re
import struct
import sys
import zlib
from collections.abc import Iterator
from importlib.metadata import version
from pathlib import Path
from typing import Any

import django
from django.conf import settings
from pydantic_ai import Agent
from pydantic_ai.messages import (
    BinaryContent,
    FilePart,
    ModelRequest,
    ModelResponse,
    TextPart,
    UploadedFile,
    UserPromptPart,
)
from pydantic_ai.models.function import FunctionModel, FunctionStreamedResponse

# Run from the repository root:
#   uv run --no-project --with 'django-ag-ui==0.114.0' \
#       python scripts/record_model_files_fixture.py
OUT = Path(__file__).resolve().parent.parent / "tests" / "fixtures" / "model_files.json"
UUID = r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"
WIDTH, HEIGHT = 96, 64

HTML = b"<!doctype html><script>parent.postMessage('ran', '*')</script><h1>Report</h1>"
SVG = (
    b'<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40">'
    b"<script>parent.postMessage('ran', '*')</script><rect width='40' height='40'/></svg>"
)


def _png() -> bytes:
    """A real picture, a sunset over water, small enough to read in a diff."""

    def chunk(kind: bytes, data: bytes) -> bytes:
        crc = struct.pack(">I", zlib.crc32(kind + data))
        return struct.pack(">I", len(data)) + kind + data + crc

    rows = bytearray()
    for y in range(HEIGHT):
        rows.append(0)
        for x in range(WIDTH):
            sun = (x - 48) ** 2 + (y - 30) ** 2 < 144
            sky, sea = (90 + y * 4, 70 + y, 140 - y), (24, 60 + y // 2, 110)
            rows += bytes((255, 214, 120) if sun and y < 40 else sky if y < 40 else sea)
    head = struct.pack(">IIBBBBB", WIDTH, HEIGHT, 8, 2, 0, 0, 0)
    data = zlib.compress(bytes(rows), 9)
    body = chunk(b"IHDR", head) + chunk(b"IDAT", data) + chunk(b"IEND", b"")
    return b"\x89PNG\r\n\x1a\n" + body


IMAGE = FilePart(
    content=BinaryContent(_png(), media_type="image/png", vendor_metadata={"quality": "low"}),
    id="ig_1",
    provider_name="openai",
    provider_details={"size": "96x64"},
)
FILES = [
    FilePart(content=BinaryContent(HTML, media_type="text/html")),
    FilePart(content=BinaryContent(SVG, media_type="image/svg+xml")),
    FilePart(content=BinaryContent(b"week,orders\n50,12\n", media_type="text/csv")),
]


MAP_ITEM = FunctionStreamedResponse._map_item


def _map_item(self: FunctionStreamedResponse, item: Any) -> Iterator[Any]:
    """Lets the function model yield a file, which its stream has no way of its own to do."""
    if isinstance(item, FilePart):
        yield self._parts_manager.handle_part(vendor_part_id=None, part=item)
        return
    yield from MAP_ITEM(self, item)


class _Store:
    def __init__(self) -> None:
        self.saved: list[Any] = []

    async def save(self, conversation: Any, *, request: Any) -> None:
        self.saved.append(conversation)

    async def load(self, thread_id: str, *, request: Any) -> Any:
        return None


def _canonical(sse: str, stored: str) -> tuple[str, str]:
    for n, old in enumerate(dict.fromkeys(re.findall(UUID, sse + stored))):
        sse, stored = sse.replace(old, f"m{n}"), stored.replace(old, f"m{n}")
    return re.sub(r'"timestamp":\d+,', "", sse), stored


async def _run(items: list[Any]) -> dict[str, Any]:
    """What a run whose model yields ``items`` streams, and what the thread then holds."""
    from django.test import RequestFactory
    from django_ag_ui.agent.agent_session import AgentSession
    from django_ag_ui.config.build_ag_ui_config import build_ag_ui_config
    from django_spec_agents.agent.types.agent_deps import AgentDeps
    from django_spec_agents.policy.audit.null_audit_logger import NullAuditLogger
    from pydantic_ai.ui.ag_ui import AGUIAdapter

    async def stream_fn(messages: list, info: Any) -> Any:
        for item in items:
            yield item

    body = {"threadId": "t1", "runId": "r1", "tools": [], "context": [], "state": None}
    body |= {
        "messages": [{"id": "u1", "role": "user", "content": "hi"}],
        "forwardedProps": None,
    }
    store = _Store()
    session = AgentSession(
        Agent(FunctionModel(stream_function=stream_fn)),
        AGUIAdapter.build_run_input(json.dumps(body).encode()),
        RequestFactory().post("/agent/"),
        deps=AgentDeps(user=None),
        audit_logger=NullAuditLogger(),
        config=build_ag_ui_config(preserve_file_data=True),
        conversation_store=store,
    )
    sse = "".join([chunk async for chunk in session.stream()])
    sse, stored = _canonical(sse, json.dumps(store.saved[-1].messages))
    return {"sse": sse, "stored": json.loads(stored)}


def _uploaded() -> list[Any]:
    """A stored thread whose user turn names a file the provider holds."""
    from django_ag_ui.agent.outcome_agui_adapter import OutcomeAGUIAdapter

    file = UploadedFile(file_id="file-abc123", provider_name="openai", media_type="application/pdf")
    history = [
        ModelRequest(parts=[UserPromptPart(content=["Sum this up", file])]),
        ModelResponse(parts=[TextPart(content="It is a price list.")], model_name="m"),
    ]
    dumped = [
        m.model_dump(mode="json", by_alias=True, exclude_none=True)
        for m in OutcomeAGUIAdapter.dump_messages(history, preserve_file_data=True)
    ]
    _, stored = _canonical("", json.dumps(dumped))
    return json.loads(stored)


def record() -> dict[str, Any]:
    """An image and other files a model made, an uploaded file, and a cleaned thread."""
    settings.configure(
        SECRET_KEY="record",
        INSTALLED_APPS=["django.contrib.contenttypes", "django.contrib.auth"],
        DATABASES={"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": ":memory:"}},
    )
    django.setup()
    from django_spec_agents.contrib.store.strip_inline_binary_parts import (
        strip_inline_binary_parts,
    )

    FunctionStreamedResponse._map_item = _map_item
    image = asyncio.run(_run(["Here it is.", IMAGE]))
    cleaned, _ = strip_inline_binary_parts(image["stored"], include_preserved=True)
    return {
        "generator": "scripts/record_model_files_fixture.py",
        "djangoAgUi": version("django-ag-ui"),
        "djangoSpecAgents": version("django-spec-agents"),
        "pydanticAi": version("pydantic-ai-slim"),
        "canonicalized": ["messageId", "id", "timestamp"],
        "image": image,
        "files": asyncio.run(_run(["The files.", *FILES])),
        "uploaded": _uploaded(),
        "cleaned": cleaned,
    }


if __name__ == "__main__":
    OUT.write_text(json.dumps(record(), indent=2, ensure_ascii=False) + "\n")
    sys.stdout.write(f"wrote {OUT.name}\n")
