#!/usr/bin/env python
"""Record a run that met the page's round limit, into ``tests/fixtures/round_limit.json``.

A form is filled by page tools, two of them in the last round, and the page tells the server why it
stopped. Every body is what a real ``AGUIServer`` mount answers; the script chooses the ids, the
calls and their results. Run it with the released server, then with the last one that took no stop,
which adds only ``older``::

    uv run -q --no-project --python 3.12 --with 'django-ag-ui[harness]==0.148.0' python scripts/record_round_limit_fixture.py
    uv run -q --no-project --python 3.12 --with 'django-ag-ui[harness]==0.144.0' python scripts/record_round_limit_fixture.py
"""

from __future__ import annotations

import asyncio
import json
import sys
from importlib.metadata import version
from typing import Any

from django.core.management import call_command
from record_resumed_run_fixture import (
    OUT as RESUMED,
)
from record_resumed_run_fixture import (
    THREAD,
    AgentInfo,
    AGUIServer,
    DefaultConversationStore,
    DefaultRunStore,
    DefaultStepStore,
    DeltaToolCall,
    FunctionModel,
    ToolGuardConfig,
    ToolRegistry,
    _answer,
    _body,
    _drain,
    _Factory,
    _normalise,
    _route,
    _settled,
    _stands,
    _start,
    _user,
    build_ag_ui_config,
    tool,
)

OUT = RESUMED.with_name("round_limit.json")
PAGE_TOOL = {
    "name": "fill_field",
    "description": "Fill a field",
    "parameters": {"type": "object", "properties": {"field": {"type": "string"}}},
}
ROUNDS = [["title"], ["slug"], ["status", "featured"]]
LIMIT = len(ROUNDS)


class _Form:
    """Asks for the fields a round at a time, or to purge the drafts once that is asked for."""

    def __init__(self) -> None:
        self.release = asyncio.Event()

    def server(self) -> AGUIServer:
        registry = ToolRegistry()

        @tool(registry, destructive=True)
        def purge_drafts() -> str:
            """Delete every draft."""
            return "purged"

        return AGUIServer(
            registry,
            model=FunctionModel(stream_function=self._stream),
            csrf_exempt=True,
            conversation_store=DefaultConversationStore(),
            run_store=DefaultRunStore(),
            step_store=DefaultStepStore,
            config=build_ag_ui_config(
                heartbeat_seconds=0,
                run_timeout_seconds=300,
                tool_guard=ToolGuardConfig(enabled=True),
            ),
        )

    async def _stream(self, messages: list, info: AgentInfo) -> Any:
        parts = [p for m in messages for p in getattr(m, "parts", [])]
        prompt = [p.content for p in parts if p.part_kind == "user-prompt"][-1]
        if "purge" in prompt:
            yield {0: DeltaToolCall(name="purge_drafts", json_args="{}", tool_call_id="purge")}
            return
        filled = {p.tool_call_id for p in parts if p.part_kind == "tool-return"}
        for fields in ROUNDS:
            if filled.issuperset(fields):
                continue
            for at, field in enumerate(fields):
                args = json.dumps({"field": field})
                yield {at: DeltaToolCall(name="fill_field", json_args=args, tool_call_id=field)}
            return
        yield "All four"
        await self.release.wait()
        yield " fields are filled."


def _result(call: str, **extra: str) -> dict[str, Any]:
    """The page tool's answer, which the chat sends as JSON."""
    answer = {"id": f"page-{call}", "role": "tool", "toolCallId": call, "content": '"filled"'}
    return {**answer, **extra}


async def _run(server: AGUIServer, run_id: str, messages: list[dict[str, Any]]) -> str:
    stream = await _drain(await _start(server, _body(run_id, messages, tools=[PAGE_TOOL])))
    await _settled()
    return stream


async def _messages(server: AGUIServer) -> list[dict[str, Any]]:
    return (await _stands(server))["detail"]["body"]["messages"]


async def _tell(server: AGUIServer, body: dict[str, Any], thread: str = THREAD) -> dict[str, Any]:
    request = _Factory().patch(
        f"/agent/threads/{thread}/", data=json.dumps(body), content_type="application/json"
    )
    return _answer(await _route(server, "thread")(request, thread_id=thread))


async def _to_the_limit(server: AGUIServer) -> list[str]:
    rounds = [await _run(server, "r1", [_user("r1", "Fill the form.")])]
    for at, fields in enumerate(ROUNDS[:-1], 2):
        posted = [*(await _messages(server)), *map(_result, fields)]
        rounds.append(await _run(server, f"r{at}", posted))
    return rounds


async def record() -> dict[str, Any]:
    form = _Form()
    server = form.server()
    rounds = await _to_the_limit(server)
    before = await _stands(server)
    stopped = {"run_id": f"r{LIMIT}", "reason": "round-limit", "limit": LIMIT}
    declined = _result("featured", content="User declined the action.", error="denied")
    told = {"stopped": stopped, "results": [_result("status"), declined]}
    if version("django-ag-ui") < "0.145":
        return {"djangoAgUi": version("django-ag-ui"), "answer": await _tell(server, told)}
    refused = {
        "an earlier run": await _tell(server, {**told, "stopped": {**stopped, "run_id": "r1"}}),
        "a call left open by none": await _tell(server, {**told, "results": [_result("title")]}),
        "a thread it lacks": await _tell(server, told, "elsewhere"),
    }
    answer = await _tell(server, told)
    after = await _stands(server)
    again = await _tell(server, told)
    going_on = await _start(
        server, _body("r4", after["detail"]["body"]["messages"], tools=[PAGE_TOOL])
    )
    opened = await _drain(going_on, "All four")
    going = await _stands(server)
    form.release.set()
    continued = opened + await _drain(going_on)
    await _settled()
    done = await _stands(server)
    asked = [*done["detail"]["body"]["messages"], _user("r5", "Now purge the drafts.")]
    parked_run = await _run(server, "r5", asked)
    parked = await _stands(server)
    refused["a run that waits on a person"] = await _tell(
        server, {"stopped": {**stopped, "run_id": "r5"}, "results": []}
    )
    return {
        "generator": "scripts/record_round_limit_fixture.py",
        "djangoAgUi": version("django-ag-ui"),
        "djangoSpecAgents": version("django-spec-agents"),
        "agUiProtocol": version("ag-ui-protocol"),
        "canonicalized": ["uuid ids", "timestamps, order kept"],
        "threadId": THREAD,
        "rounds": rounds,
        "before": before,
        "told": told,
        "answer": answer,
        "again": again,
        "refused": refused,
        "after": after,
        "continued": continued,
        "going": going,
        "done": done,
        "parkedRun": parked_run,
        "parked": parked,
    }


if __name__ == "__main__":
    call_command("migrate", verbosity=0)
    recorded = json.loads(_normalise(json.dumps(asyncio.run(record()))))
    held = json.loads(OUT.read_text()) if OUT.exists() else {}
    whole = (
        {**recorded, "older": held.get("older")}
        if "rounds" in recorded
        else {**held, "older": recorded}
    )
    OUT.write_text(json.dumps(whole, indent=2) + "\n")
    sys.stdout.write(f"wrote {OUT.name}\n")
