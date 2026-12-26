#!/usr/bin/env python
"""Record a late decline that an older server took, into ``tests/fixtures/late_decline.json``.

The second thread of ``record_stale_approval_fixture.py``, on the last release that did not refuse
the decline of an approval the thread no longer waits on. Run it with that server::

    uv run -q --no-project --python 3.12 --with 'django-ag-ui[harness]==0.127.0' python scripts/record_late_decline_fixture.py
"""

from __future__ import annotations

import asyncio
import json
import sys
from importlib.metadata import version
from typing import Any

from django.core.management import call_command
from record_resumed_run_fixture import _body, _drain, _normalise, _settled, _stands, _start
from record_stale_approval_fixture import OUT as STALE
from record_stale_approval_fixture import _twice_waiting

OUT = STALE.with_name("late_decline.json")


async def record() -> dict[str, Any]:
    server, _, history, resume, _ = await _twice_waiting()
    declined = [{"interruptId": resume[0]["interruptId"], "status": "cancelled"}]
    response = await _start(server, _body("r9", history, resume=declined))
    answer = {"status": response.status_code, "stream": await _drain(response)}
    await _settled()
    return {
        "generator": "scripts/record_late_decline_fixture.py",
        "djangoAgUi": version("django-ag-ui"),
        "djangoSpecAgents": version("django-spec-agents"),
        "agUiProtocol": version("ag-ui-protocol"),
        "canonicalized": ["uuid ids", "timestamps, order kept"],
        "resumeSent": declined,
        "answer": answer,
        "after": await _stands(server),
    }


if __name__ == "__main__":
    call_command("migrate", verbosity=0)
    OUT.write_text(_normalise(json.dumps(asyncio.run(record()), indent=2)) + "\n")
    sys.stdout.write(f"wrote {OUT.name}\n")
