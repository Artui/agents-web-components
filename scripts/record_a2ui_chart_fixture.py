#!/usr/bin/env python
"""Record what django-ag-ui does with the Chart component into ``tests/fixtures/a2ui_chart.json``.

Written by the server package's own code: the surface snapshot its ``render_a2ui`` tool returns
for a chart under a catalog that has the component, and what it tells the agent about a chart
without its rows, and about one under the basic catalog, which has none. The component's schema
is read from ``tests/fixtures/a2ui_chart_catalog.json``; a test compares that file with
``chartComponent()``, and the catalog recorded here with the one ``registerA2ui`` posts.

Run it with the released server, from the repository root::

    uv run --no-project --with 'django-ag-ui[a2ui]==0.113.1' python scripts/record_a2ui_chart_fixture.py
"""

from __future__ import annotations

import asyncio
import json
from pathlib import Path
from types import SimpleNamespace

import django
from django.conf import settings

settings.configure()
django.setup()

from ag_ui.core import Context, RunAgentInput  # noqa: E402

from pydantic_ai import ModelRetry  # noqa: E402

from django_ag_ui.agent.build_a2ui_toolset import build_a2ui_toolset  # noqa: E402
from django_ag_ui.constants import A2UI_SCHEMA_CONTEXT_DESCRIPTION  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
FIXTURES = ROOT / "tests" / "fixtures"
BASIC = json.loads((ROOT / "a2ui" / "v1" / "catalog.json").read_text())
HOST = json.loads((FIXTURES / "a2ui_chart_catalog.json").read_text())
CATALOG = {
    **BASIC,
    "catalogId": HOST["catalogId"],
    "components": {**BASIC["components"], **HOST["components"]},
}

CHART = {
    "id": "chart",
    "component": "Chart",
    "kind": "line",
    "title": "Invoiced per month",
    "rows": {"@path": "/months"},
    "category": "month",
    "series": [{"label": "Total", "field": "total"}, {"label": "Paid", "field": "paid"}],
}
COMPONENTS = [
    {"id": "root", "component": "Column", "children": ["title", "chart"]},
    {"id": "title", "component": "Text", "text": "Invoices"},
    CHART,
]
DATA = {
    "months": [
        {"month": "Jan", "total": 120, "paid": 80},
        {"month": "Feb", "total": 310, "paid": 240},
        {"month": "Mar", "total": 95.5, "paid": 95.5},
    ]
}


async def draw(catalog: dict[str, object], components: list[dict[str, object]]) -> dict[str, object]:
    posted = [Context(description=A2UI_SCHEMA_CONTEXT_DESCRIPTION, value=json.dumps(catalog))]
    toolset = build_a2ui_toolset(
        RunAgentInput(
            thread_id="thread-1",
            run_id="run-1",
            state=None,
            messages=[],
            tools=[],
            context=posted,
            forwarded_props={},
        )
    )
    assert toolset is not None, "the server did not accept the posted catalog"
    tool = toolset.tools["render_a2ui"]
    ctx = SimpleNamespace(tool_call_id="call-1")
    result = await tool.function(ctx, surfaceId="s1", components=components, data=DATA)
    (event,) = result.metadata
    return event.model_dump(mode="json", by_alias=True, exclude_none=True)


def refusal(catalog: dict[str, object], components: list[dict[str, object]]) -> str:
    try:
        asyncio.run(draw(catalog, components))
    except ModelRetry as error:
        return error.message
    raise AssertionError("the server accepted a surface it should refuse")


def main() -> None:
    bare = {key: value for key, value in CHART.items() if key != "rows"}
    fixture = {
        "catalog": json.dumps(CATALOG, separators=(",", ":"), ensure_ascii=False),
        "surface": asyncio.run(draw(CATALOG, COMPONENTS)),
        "withoutRows": refusal(CATALOG, [*COMPONENTS[:2], bare]),
        "underBasic": refusal(BASIC, COMPONENTS),
    }
    path = FIXTURES / "a2ui_chart.json"
    path.write_text(json.dumps(fixture, indent=2, ensure_ascii=False) + "\n")


main()
