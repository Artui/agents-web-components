// The place chip: where in the app the user is, drawn in the composer's tool
// row between the attach and voice controls and Send. After it, the chip for
// the saved widget the conversation is about.
export const PLACE_STYLES: string = `
/* One quiet pill: a mark, the place, its detail, and the eye toggle. Muted at
   rest so it reads as a fact about the message rather than a control. It takes
   what the row's buttons leave and shrinks before Send can leave the row: the
   label truncates with an ellipsis and the chip's title carries it in full. */
.place {
  display: inline-flex;
  align-items: center;
  flex: 0 1 auto;
  gap: 6px;
  min-width: 0;
  height: var(--_tool-btn-size);
  box-sizing: border-box;
  margin-inline-start: 4px;
  padding: 0;
  padding-inline: 8px 2px;
  border: 1px solid var(--_border);
  border-radius: 999px;
  color: var(--_muted);
  font-size: 0.85em;
  line-height: 1;
}

.place-icon {
  display: inline-flex;
  flex: none;
}

.place-icon .glyph,
.place-toggle-icon,
.place-icon img {
  width: 14px;
  height: 14px;
}

.place-icon img {
  border-radius: 3px;
}

.place-text {
  display: inline-flex;
  gap: 6px;
  min-width: 0;
  overflow: hidden;
}

.place-label,
.place-detail {
  flex: 0 1 auto;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.place-label {
  color: var(--_fg);
}

.place-detail::before {
  content: "\\00B7";
  margin-inline-end: 6px;
}

.place-toggle {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 22px;
  height: 22px;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: var(--_muted);
  cursor: pointer;
}

.place-toggle:hover {
  background: var(--_hover);
  color: var(--_fg);
}

/* The holder is the part a page styles. The eye takes its size, fill and stroke from it, so a
   page's rule on the part can leave the built-in eye undrawn. */
.place-toggle-icon {
  flex: none;
  fill: none;
  stroke: currentColor;
}

.place-toggle-icon > .glyph {
  display: block;
  width: 100%;
  height: 100%;
  fill: inherit;
  stroke: inherit;
}

/* An author display beats the user-agent rule for the hidden property, so each
   class above that sets one says it again for the hidden state: a chip with no
   place takes no space in the row. */
.place[hidden],
.place-icon[hidden],
.place-text[hidden],
.place-detail[hidden],
.place-toggle[hidden] {
  display: none !important;
}

/* Withheld from the next message: dashed and struck through, so the chip still
   says where the user is while saying plainly the agent is not told. */
.place[data-excluded] {
  border-style: dashed;
}

.place[data-excluded] .place-label,
.place[data-excluded] .place-detail {
  color: var(--_muted);
  text-decoration: line-through;
}

/* The widget the conversation is about: the place chip's pill, with a list of
   what the agent is to look at and a button that takes it away. */
.reference {
  display: inline-flex;
  align-items: center;
  flex: 1 1 200px;
  gap: 6px;
  min-width: 0;
  max-width: max-content;
  height: var(--_tool-btn-size);
  box-sizing: border-box;
  margin-inline-start: 4px;
  padding: 0;
  padding-inline: 8px 2px;
  border: 1px solid var(--_border);
  border-radius: 999px;
  color: var(--_muted);
  font-size: 0.85em;
  line-height: 1;
}

/* Both chips and the buttons do not fit one line of a narrow panel, so while
   there is a widget the row takes a second one and Send goes along. Each chip
   asks for a width it can be read at, then grows to its text or shrinks to its
   line. */
.composer-tools[data-reference] {
  flex-wrap: wrap;
  row-gap: 4px;
}

.composer-tools[data-reference] > .place {
  flex: 1 1 110px;
  max-width: max-content;
}

.reference-icon {
  display: inline-flex;
  flex: none;
}

:is(.reference-icon, .reference-remove) .glyph {
  width: 14px;
  height: 14px;
}

.reference-label {
  flex: 0 1 auto;
  min-width: 0;
  color: var(--_fg);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* Narrower than the panel's other selects, whose chevron the shared rule draws:
   its padding and place outweigh that rule by the doubled class. */
.reference .reference-include.reference-include.reference-include {
  flex: 0 2 auto;
  min-width: 48px;
  height: 22px;
  padding: 0;
  padding-inline: 4px 16px;
  border: none;
  border-radius: 6px;
  background-color: transparent;
  background-position:
    calc(100% - 8px) 50%,
    calc(100% - 3px) 50%;
  color: var(--_muted);
  font: inherit;
  text-overflow: ellipsis;
  cursor: pointer;
}
.reference .reference-include.reference-include.reference-include:dir(rtl) {
  background-position:
    3px 50%,
    8px 50%;
}

.reference-remove {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 22px;
  height: 22px;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: var(--_muted);
  font: inherit;
  cursor: pointer;
}

.reference .reference-include:hover,
.reference-remove:hover {
  background-color: var(--_hover);
  color: var(--_fg);
}

.reference[hidden] {
  display: none !important;
}
`;
