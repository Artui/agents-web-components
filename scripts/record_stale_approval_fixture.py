#!/usr/bin/env python
"""Record an answer to an approval the thread no longer waits on, into ``tests/fixtures/stale_approval.json``.

The run of ``record_resumed_run_fixture.py``, whose receipt needs an approval too: the first one is
answered, the thread waits again, and the first answer is sent once more. Run it with the
released server::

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


async def record() -> dict[str, Any]:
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
    second = await _stands(server)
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


if __name__ == "__main__":
    call_command("migrate", verbosity=0)
    recorded = asyncio.run(record())
    OUT.write_text(_normalise(json.dumps(recorded, indent=2)) + "\n")
    sys.stdout.write(f"wrote {OUT.name}\n")
