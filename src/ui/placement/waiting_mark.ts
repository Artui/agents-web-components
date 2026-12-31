/**
 * The mark a collapsed chat shows while it waits for the person, and its words, which
 * describe `control`: its own label says what a press does, and the unread count.
 *
 * The stylesheet draws them from the element's `data-asking`, and words that are not drawn
 * describe nothing. So the mark and the description come and go together, and nothing has to
 * write either. `name` is the part of what is drawn, and the id within the shadow root; the
 * part `<name>-mark` is the box that places it.
 */
export function waitingMark(control: HTMLElement, name: string, words: string): HTMLSpanElement {
  const mark = document.createElement("span");
  mark.className = "waiting";
  mark.id = name;
  mark.setAttribute("part", `${name}-mark`);
  const text = document.createElement("span");
  text.className = "waiting-words";
  text.setAttribute("part", name);
  text.textContent = words;
  // The round launcher and the rail draw no words, so a pointer on the dot finds them.
  text.title = words;
  mark.append(text);
  control.setAttribute("aria-describedby", name);
  return mark;
}
