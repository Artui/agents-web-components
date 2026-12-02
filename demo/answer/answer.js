// The answer demo: two subjects, one with no answer yet and one being written
// elsewhere, and a version bump that discards what is shown.
import { defineAnswer } from "/answer.bundle.js";

defineAnswer();

const fresh = document.getElementById("fresh");
document.getElementById("bump").addEventListener("click", () => {
  fresh.setAttribute("version", String(Number(fresh.getAttribute("version")) + 1));
});
