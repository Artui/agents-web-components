#!/usr/bin/env python
from __future__ import annotations

import asyncio
import json
import sys
from importlib.metadata import version
from typing import Any

from pydantic_ai import Agent, RunContext
from pydantic_ai.messages import FilePart, ModelResponse, TextPart, ToolCallPart, ToolReturnPart
from pydantic_ai.models.function import FunctionModel

# The sibling recorder holds the server: importing it configures Django and records nothing.
from record_enqueued_files_fixture import (
    FILES,
    FIXTURES,
    ThreadRef,
    _run,
    call_command,
    report_frame,
)

# Run from the repository root:
#   uv run --no-project --with 'django-ag-ui==0.123.0' \
#       python scripts/record_enqueued_text_fixture.py
# enqueued_text_split.json is this script's output under 0.119.0, which stored a delivery as
# separate messages. Threads saved then stay so: keep that file as it is.
OUT = FIXTURES / "enqueued_text.json"

ANSWER = """**Orders are up 4%** on last week. See [the report](https://example.com/orders).

- North: 12
- South: 9

```sql
select region, count(*) from orders group by region
```"""

HOSTILE = """Before <script>window.pwned = "script"</script><b>bold</b> after.

<img src="data:image/png,broken" onerror="window.pwned = 'onerror'" alt="raw">

![drawn](data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7)

<a href="javascript:window.pwned = 'link'">a link</a>
<span class="approval-btn approval-btn--approve" data-status="done">Approve</span>
<iframe src="https://example.com/"></iframe>"""


def _helper(*said: Any) -> Agent[None, str]:
    """The agent the tool asks, whose model answers with ``said``."""
    return Agent(FunctionModel(lambda messages, info: ModelResponse(parts=list(said))))


async def _mixed(ctx: RunContext[Any]) -> str:
    """Hands on a child's report, a helper's answer with a picture, and a line of the user's."""
    helper = _helper(TextPart(ANSWER), FilePart(content=FILES["image/png"]))
    report = report_frame(ThreadRef("child-1", "helper"), agent_id="helper", output="all done")
    answer = (await helper.run("How are orders?")).response
    ctx.enqueue(report, answer, "Use that in the summary")
    return "ok"


async def _hostile(ctx: RunContext[Any]) -> str:
    """Hands on an answer with markup and images in it, and a line of the user's."""
    ctx.enqueue((await _helper(TextPart(HOSTILE)).run("How are orders?")).response, "Check that")
    return "ok"


async def _exchange(ctx: RunContext[Any]) -> str:
    """Hands on all a helper did: its prompt, a tool call beside a text, the result, the answer."""

    def answer(messages: list, info: Any) -> ModelResponse:
        if any(isinstance(part, ToolReturnPart) for m in messages for part in m.parts):
            return ModelResponse(parts=[TextPart("There are 21 orders.")])
        return ModelResponse(parts=[TextPart("Let me count."), ToolCallPart("count", {}, "c2")])

    helper = Agent(FunctionModel(answer))
    helper.tool_plain(lambda: "21 rows", name="count")
    ctx.enqueue(*(await helper.run("Count the orders")).new_messages(), "Use that count")
    return "ok"


def _delivered(name: str, tool: Any) -> dict[str, Any]:
    """The run calling ``tool``, refused when the tool failed and handed nothing on."""
    run = asyncio.run(_run(name, tool))
    if "pydantic_ai_enqueued_messages" not in run["sse"]:
        raise SystemExit(f"{name}: the run delivered nothing")
    return run


def record() -> dict[str, Any]:
    """Deliveries that hold the text a second agent's model wrote."""
    call_command("migrate", verbosity=0)
    return {
        "generator": "scripts/record_enqueued_text_fixture.py",
        "djangoAgUi": version("django-ag-ui"),
        "djangoSpecAgents": version("django-spec-agents"),
        "pydanticAi": version("pydantic-ai-slim"),
        "canonicalized": ["messageId", "id", "timestamp"],
        "mixed": _delivered("mixed", _mixed),
        "hostile": _delivered("hostile", _hostile),
        "exchange": _delivered("exchange", _exchange),
    }


if __name__ == "__main__":
    OUT.write_text(json.dumps(record(), indent=2, ensure_ascii=False) + "\n")
    sys.stdout.write(f"wrote {OUT.name}\n")
