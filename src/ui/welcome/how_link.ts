/**
 * The welcome's way to How this works, under what it says; its label is set as the welcome is drawn.
 * It stands outside `slot="welcome"`, so a host's own words have it too, and the model is not told of it.
 */
export function howLink(open: () => void): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "welcome-how";
  button.setAttribute("part", "welcome-how");
  button.addEventListener("click", open);
  return button;
}
