#!/usr/bin/env python
from __future__ import annotations

import asyncio
import json
import re
import sys
import tempfile
from importlib.metadata import version
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import django
from django.conf import settings
from pydantic_ai import Agent, RunContext
from pydantic_ai.messages import (
    BinaryContent,
    BinaryImage,
    FilePart,
    ModelResponse,
    TextPart,
    ToolReturnPart,
)
from pydantic_ai.models.function import DeltaToolCall, FunctionModel
from pydantic_ai.toolsets import FunctionToolset

# Run from the repository root:
#   uv run --no-project --with 'django-ag-ui==0.124.0' \
#       python scripts/record_enqueued_files_fixture.py
# enqueued_files_split.json is this script's output under 0.118.0, which stored a delivery whose model
# also said something as separate messages. Threads saved then stay so: keep that file as it is.
FIXTURES = Path(__file__).resolve().parent.parent / "tests" / "fixtures"
OUT = FIXTURES / "enqueued_files.json"
UUID = r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"

settings.configure(
    SECRET_KEY="record",
    ALLOWED_HOSTS=["*"],
    USE_TZ=True,
    INSTALLED_APPS=[
        "django.contrib.contenttypes",
        "django.contrib.auth",
        "django_spec_agents.contrib.store",
    ],
    DATABASES={
        "default": {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": str(Path(tempfile.mkdtemp()) / "record.sqlite3"),
        }
    },
    DEFAULT_AUTO_FIELD="django.db.models.AutoField",
)
django.setup()

from django.core.management import call_command  # noqa: E402
from django.test import AsyncRequestFactory  # noqa: E402
from django_ag_ui.agent.agui_server import AGUIServer  # noqa: E402
from django_ag_ui.config.build_ag_ui_config import build_ag_ui_config  # noqa: E402
from django_spec_agents.child_sessions.report_frame import report_frame  # noqa: E402
from django_spec_agents.contrib.store.default_conversation_store import (  # noqa: E402
    DefaultConversationStore,
)
from django_spec_agents.contrib.store.strip_inline_binary_parts import (  # noqa: E402
    strip_inline_binary_parts,
)
from django_spec_agents.persistence.types.thread_ref import ThreadRef  # noqa: E402
from django_spec_agents.registry.tool_registry import ToolRegistry  # noqa: E402


def _files() -> dict[str, BinaryContent]:
    """The picture, page and drawing the top-level recording holds, so both show the same ones."""
    held = json.loads((FIXTURES / "model_files.json").read_text())
    urls = [
        message["content"]["url"]
        for run in ("image", "files")
        for message in held[run]["stored"]
        if message.get("activityType") == "pydantic_ai_file"
    ]
    files = [BinaryContent.from_data_uri(url) for url in urls]
    return {file.media_type: file for file in files}


FILES = _files()


def _painter(*said: str) -> Agent[None, Any]:
    """The agent the tool asks: its model answers with a picture, as an image model does."""

    def answer(messages: list, info: Any) -> ModelResponse:
        return ModelResponse(parts=[*map(TextPart, said), FilePart(content=FILES["image/png"])])

    model = FunctionModel(answer, profile={"supports_image_output": True})
    return Agent(model, output_type=BinaryImage)


async def _drive(messages: list, info: Any) -> Any:
    """The outer model: calls the tool once, then answers."""
    if any(isinstance(p, ToolReturnPart) for m in messages for p in m.parts):
        yield "Done."
        return
    yield {0: DeltaToolCall(name="paint", json_args="{}", tool_call_id="c1")}


def _server(tool: Any) -> AGUIServer:
    toolset: FunctionToolset[Any] = FunctionToolset()
    toolset.add_function(tool, name="paint")
    return AGUIServer(
        ToolRegistry(),
        model=FunctionModel(stream_function=_drive),
        toolsets=[toolset],
        config=build_ag_ui_config(preserve_file_data=True),
        csrf_exempt=True,
        conversation_store=DefaultConversationStore(),
    )


def _route(server: AGUIServer, name: str) -> Any:
    return next(p for p in server.urls[0] if p.name == name).callback


def _request(method: str, path: str, **kwargs: Any) -> Any:
    request = getattr(AsyncRequestFactory(), method)(path, **kwargs)
    request.user = SimpleNamespace(is_authenticated=True, pk=1, username="owner")
    return request


async def _run(thread_id: str, tool: Any) -> dict[str, Any]:
    """What the endpoint streams for a run calling ``tool``, and what the thread route gives back."""
    server = _server(tool)
    body = {"threadId": thread_id, "runId": f"r-{thread_id}", "tools": [], "context": []}
    body |= {"state": {}, "forwardedProps": {}}
    body |= {"messages": [{"id": "u1", "role": "user", "content": "hi"}]}
    response = await _route(server, "endpoint")(
        _request("post", "/agent/", data=json.dumps(body), content_type="application/json")
    )
    sse = "".join([c if isinstance(c, str) else c.decode() async for c in response])
    thread = await _route(server, "thread")(
        _request("get", f"/agent/threads/{thread_id}/"), thread_id=thread_id
    )
    stored = json.dumps(json.loads(thread.content)["messages"])
    for n, old in enumerate(dict.fromkeys(re.findall(UUID, sse + stored))):
        sse, stored = sse.replace(old, f"m{n}"), stored.replace(old, f"m{n}")
    return {"sse": re.sub(r'"timestamp":\d+,', "", sse), "stored": json.loads(stored)}


async def _image(ctx: RunContext[Any]) -> str:
    """Hands on a child's report, the answer an image model gave, and a line of the user's."""
    answer = (await _painter().run("A sunset over water")).response
    report = report_frame(ThreadRef("child-1", "helper"), agent_id="helper", output="all done")
    ctx.enqueue(report, answer, "Use that picture in the summary")
    return "ok"


async def _worded(ctx: RunContext[Any]) -> str:
    """Hands on a picture whose model also said something, which the thread keeps unfolded."""
    ctx.enqueue(
        (await _painter("Here you are.").run("A sunset")).response,
        "Use that picture in the summary",
    )
    return "ok"


async def _documents(ctx: RunContext[Any]) -> str:
    """Hands on, as the model's, a page and a drawing that each have a script in them."""
    parts = [FilePart(content=FILES[kind]) for kind in ("text/html", "image/svg+xml")]
    ctx.enqueue(ModelResponse(parts=parts), "Check those")
    return "ok"


async def _prompt(ctx: RunContext[Any]) -> str:
    """Hands on a picture as part of a user turn, which is not a model's file."""
    ctx.enqueue("Look at this", FILES["image/png"])
    return "ok"


def record() -> dict[str, Any]:
    """Deliveries holding a model's files, one holding a user turn's, and a cleaned one."""
    call_command("migrate", verbosity=0)
    image = asyncio.run(_run("image", _image))
    cleaned, _ = strip_inline_binary_parts(image["stored"], include_preserved=True)
    return {
        "generator": "scripts/record_enqueued_files_fixture.py",
        "djangoAgUi": version("django-ag-ui"),
        "djangoSpecAgents": version("django-spec-agents"),
        "pydanticAi": version("pydantic-ai-slim"),
        "canonicalized": ["messageId", "id", "timestamp"],
        "image": image,
        "worded": asyncio.run(_run("worded", _worded)),
        "documents": asyncio.run(_run("documents", _documents)),
        "prompt": asyncio.run(_run("prompt", _prompt)),
        "cleaned": cleaned,
    }


if __name__ == "__main__":
    OUT.write_text(json.dumps(record(), indent=2, ensure_ascii=False) + "\n")
    sys.stdout.write(f"wrote {OUT.name}\n")
