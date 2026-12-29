// The answer demo: two subjects, one with no answer yet and one being written
// elsewhere, a version bump that resets what is shown, one opened from code,
// one with a host's own content and the copy and rating row, and a log of every
// lifecycle event and rating.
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

const log = document.getElementById("log");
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
