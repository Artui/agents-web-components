// The answer demo: two subjects, one with no answer yet and one being written
// elsewhere, a version bump that resets what is shown, one opened from code,
// one with a host's own content and the copy and rating row, one whose Stop cancels
// its run, and a log of every lifecycle event, rating and cancel.
import { defineAnswer } from "/agents-web-components/demo/answer.bundle.js";

defineAnswer();

const fresh = document.getElementById("fresh");
document.getElementById("bump").addEventListener("click", () => {
  fresh.setAttribute("version", String(Number(fresh.getAttribute("version")) + 1));
  showDate();
});

// The date is known on loaded, and after a stream on stored: done fires before it.
const written = document.getElementById("written");
function showDate() {
  const at = fresh.generatedAt;
  written.textContent = at === null ? "No date yet." : `Written ${new Date(at).toLocaleString()}.`;
}
for (const type of ["loaded", "streaming", "stored"]) {
  fresh.addEventListener(`ag-ui-answer-${type}`, showDate);
}

const coded = document.getElementById("coded");
document.getElementById("toggle-open").addEventListener("click", () => {
  coded.open = !coded.open;
});
document.getElementById("generate").addEventListener("click", () => coded.generate());

const hooked = document.getElementById("hooked");
hooked.renderMessageFooter = (message) => {
  const footer = document.createElement("small");
  footer.textContent = `Message ${message.id ?? "(streamed)"}, ${message.restored ? "restored" : "live"}`;
  return footer;
};
hooked.disposeMessageFooter = (node) => {
  log.textContent = `footer disposed: ${node.textContent}\n${log.textContent}`;
};

const detached = document.getElementById("detached");
document.getElementById("cancel-on-stop").addEventListener("change", (event) => {
  detached.toggleAttribute("data-cancel-on-stop", event.target.checked);
});
const says = document.getElementById("server-says");
document.getElementById("ask-server").addEventListener("click", async () => {
  const response = await fetch("/agents-web-components/demo/answers/answers/explain-event/?subject=49");
  const { status } = await response.json();
  says.textContent = { running: "The run is going.", done: "An answer is stored." }[status] ?? "No run, and no answer stored.";
});

const log = document.getElementById("log");
const send = window.fetch;
window.fetch = async (url, init) => {
  const response = await send(url, init);
  if (String(url).endsWith("/agents-web-components/demo/cancel/")) {
    log.textContent = `POST ${url} ${init.body}: ${response.status}\n${log.textContent}`;
  }
  return response;
};
document.addEventListener("ag-ui-feedback", (event) => {
  log.textContent = `ag-ui-feedback ${JSON.stringify(event.detail)}\n${log.textContent}`;
});
for (const type of ["loaded", "streaming", "done", "regenerated", "stored", "error", "stopped"]) {
  document.addEventListener(`ag-ui-answer-${type}`, (event) => {
    const { target, detail } = event;
    const line = {
      subject: target.getAttribute("subject"),
      ...detail,
      runId: target.runId,
      messageId: target.messageId,
    };
    log.textContent = `${event.type} ${JSON.stringify(line)}\n${log.textContent}`;
  });
}
