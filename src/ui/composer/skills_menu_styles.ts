import { FORCED_CHOSEN, FORCED_WITHIN } from "../shell/forced_styles.js";

// The menus over the composer: the skills' chips row and / palette, and the mentions
// menu, which is drawn with the palette's classes. Loaded with whichever comes first,
// into the slot just ahead of the suggestions and the skill hint.
export const SKILLS_MENU_STYLES: string = `
/* Skills — chips row + the /-command palette, above the input. A chip itself is
   drawn with the suggestions, in skill_styles.ts. */
.skill-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 10px 12px;
}

/* The row is hidden whenever the host offers no skills, which is most elements
   most of the time, and an author display beats the user-agent rule for the
   hidden attribute. Without this it kept its padding: 20px of panel between
   the transcript and the composer, under every placement, reading as the gap
   under whatever the transcript ends with. */
.skill-chips[hidden] {
  display: none !important;
}

.skill-palette {
  margin: 8px 12px 0;
  display: flex;
  flex-direction: column;
  max-height: 220px;
  overflow: auto;
  /* Scrolling past the end of this must not scroll the page behind it. */
  overscroll-behavior: contain;
  background: var(--_bg);
  border: 1px solid var(--_border);
  border-radius: 8px;
  box-shadow: var(--_shadow-set, var(--_frame-shadow));
}

/* Closed nearly all of the time and mounted on every element. The display
   above beats the user-agent rule for the hidden attribute, so without this a
   closed palette still painted its margin, border and shadow as a line over
   the composer. */
.skill-palette[hidden] {
  display: none !important;
}

.skill-item {
  display: flex;
  flex-direction: column;
  gap: 2px;
  align-items: flex-start;
  padding: 8px 12px;
  border: none;
  background: none;
  font: inherit;
  text-align: start;
  cursor: pointer;
  color: var(--_fg);
}

/* The bar is a shadow, which takes no room, so the text of the marked row does not move. */
.skill-item[aria-selected="true"] {
  background: var(--_hover);
  box-shadow: inset 3px 0 0 var(--_accent-text);
}

/* A shadow has no side that follows the text, so a right-to-left page turns it round. The
   :where() leaves the weight of the rule as it was. */
.skill-item[aria-selected="true"]:where(:dir(rtl)) {
  box-shadow: inset -3px 0 0 var(--_accent-text);
}

.skill-item-title {
  font-weight: 600;
}

/* The way out to the skill editor, at the foot and set apart from the skills. */
.skill-item--manage {
  border-top: 1px solid var(--_border);
  color: var(--_accent-text);
  font-size: 0.9em;
}

.skill-item--manage:first-child {
  border-top: none;
}

.skill-item-desc {
  font-size: 0.85em;
  color: var(--_muted);
}

/* The mentions menu saying that a search is out, found nothing or failed. */
.mention-note {
  padding: 8px 12px;
  font-size: 0.9em;
  color: var(--_muted);
}

.mention-note > p {
  margin: 0;
}

@media (forced-colors: active) {
  .skill-item[aria-selected="true"] {${FORCED_CHOSEN}
  }
  .skill-item[aria-selected="true"] * {${FORCED_WITHIN}
  }
}
`;
