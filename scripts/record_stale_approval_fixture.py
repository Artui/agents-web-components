#!/usr/bin/env python
"""Record an answer to an approval the thread no longer waits on, into ``tests/fixtures/stale_approval.json``.

The run of ``record_resumed_run_fixture.py``, whose receipt needs an approval too: the first one is
answered, the thread waits again, and the first answer is sent once more. A second thread of the
same kind is then sent a decline of its first approval, as late: django-ag-ui 0.126.0 takes it,
where a later release may refuse it. Run it with the released server::

    uv run -q --no-project --python 3.12 --with 'django-ag-ui[harness]==0.126.0' python scripts/record_stale_approval_fixture.py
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
    _answer,
    _body,
    _drain,
    _Gate,
    _normalise,
    _server,
    _settled,
    _stands,
    _start,
    _stored,
    _user,
)

OUT = RESUMED.with_name("stale_approval.json")


async def _twice_waiting() -> tuple[Any, ...]:
    """A thread whose first approval was answered and which waits on a second one."""
    server = _server(_Gate(), receipt_waits=True)
    await _drain(await _start(server, _body("r7", [_user("r7", "Please delete invoice 7")])))
    await _settled()
    first = await _stands(server)
    history = await _stored()
    [interrupt] = first["row"]["interrupts"]
    resume = [
        {"interruptId": interrupt["id"], "status": "resolved", "payload": {"approved": True}}
    ]
    await _drain(await _start(server, _body("r8", history, resume=resume)))
    await _settled()
    return server, first, history, resume, await _stands(server)


async def record() -> dict[str, Any]:
    server, first, history, resume, second = await _twice_waiting()
    refused = _answer(await _start(server, _body("r9", history, resume=resume)))
    return {
        "generator": "scripts/record_stale_approval_fixture.py",
        "djangoAgUi": version("django-ag-ui"),
        "djangoSpecAgents": version("django-spec-agents"),
        "agUiProtocol": version("ag-ui-protocol"),
        "canonicalized": ["uuid ids", "timestamps, order kept"],
        "first": first,
        "second": second,
        "resumeSent": resume,
        "refused": refused,
        "afterRefusal": await _stands(server),
    }


async def record_late_decline() -> dict[str, Any]:
    server, _, history, resume, _ = await _twice_waiting()
    # What the chat's Decline sends.
    declined = [{"interruptId": resume[0]["interruptId"], "status": "cancelled"}]
    response = await _start(server, _body("r9", history, resume=declined))
    answer = {"status": response.status_code, "stream": await _drain(response)}
    await _settled()
    return {"resumeSent": declined, "answer": answer, "after": await _stands(server)}


if __name__ == "__main__":
    call_command("migrate", verbosity=0)
    recorded = asyncio.run(record())
    # A thread of its own, so that the keys above come out as they did without it.
    call_command("flush", verbosity=0, interactive=False)
    recorded["lateDecline"] = asyncio.run(record_late_decline())
    OUT.write_text(_normalise(json.dumps(recorded, indent=2)) + "\n")
    sys.stdout.write(f"wrote {OUT.name}\n")
