// The widget demo: a live widget, a shared snapshot and one that is gone, with the
// host's catalog, its headers, a tool that reads the page, and a log of every request
// the elements send and every event they fire.
import {
  defineWidget,
  WIDGET_ACTED_EVENT,
  WIDGET_ERROR_EVENT,
  WIDGET_LOADED_EVENT,
  WIDGET_PINNED_EVENT,
  WIDGET_REFRESHED_EVENT,
} from "/widget.bundle.js";
import { HOST_CATALOG } from "/app/host-catalog.js";

const log = document.getElementById("log");
const note = (line) => {
  log.textContent = `${line}\n${log.textContent}`;
};

const send = window.fetch;
window.fetch = async (url, init) => {
  const response = await send(url, init);
  const wait = response.headers.get("Retry-After");
  note(`${init.method} ${url}: ${response.status}${wait === null ? "" : `, Retry-After ${wait}`}`);
  return response;
};

defineWidget();

for (const type of [
  WIDGET_LOADED_EVENT,
  WIDGET_REFRESHED_EVENT,
  WIDGET_ACTED_EVENT,
  WIDGET_PINNED_EVENT,
  WIDGET_ERROR_EVENT,
]) {
  document.addEventListener(type, (event) => note(`${type} ${JSON.stringify(event.detail)}`));
}

const READ_PAGE_NOTE = {
  name: "read_page_note",
  description: "Read the note on this page.",
  parameters: { type: "object", properties: { field: { type: "string" } } },
  refreshable: true, // It reads, and changes nothing.
  handler: ({ field }) => ({ note: document.getElementById(field)?.value ?? null }),
};

// In the task that connects the element, so the widget is fetched once, with all of it.
function setUp(widget) {
  widget.catalog = HOST_CATALOG;
  widget.getHeaders = () => ({ "X-CSRFToken": "demo-token" });
  widget.registerTool(READ_PAGE_NOTE);
}

document.querySelectorAll("ag-ui-widget").forEach(setUp);

// A new element knows nothing of the last one's floor, so the server has to hold it back.
document.getElementById("again").addEventListener("click", () => {
  const live = document.getElementById("live");
  const next = live.cloneNode();
  setUp(next);
  live.replaceWith(next);
});
