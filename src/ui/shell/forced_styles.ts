// What a sheet draws where the reader forces the colours, as a high-contrast mode does. The
// browser then drops every shadow and puts its own colours over the page's, fills included, so
// only a system colour or a line still tells one state from another. Each sheet puts these on
// its own selectors, inside its own forced-colors block.
//
// Each turns the browser's adjustment off for its element, or the browser paints the text a
// ground of its own, in the ink's colour. Important, because without the adjustment a page's
// rule on the part would bring back the colours the reader turned off.
const PAIR = "forced-color-adjust: none;\n    outline-color: Highlight !important;";

/** The chosen one of several, and the main action beside another. */
export const FORCED_CHOSEN: string = `
    ${PAIR}
    border-color: Highlight !important;
    background: Highlight !important;
    color: HighlightText !important;`;

/** A button under the pointer, the main action among them: the pair above, turned round. */
export const FORCED_HOVER: string = `
    ${PAIR}
    border-color: Highlight !important;
    background: HighlightText !important;
    color: Highlight !important;`;

/** What a chosen row holds, which takes the row's colours and has no fill of its own. */
export const FORCED_WITHIN: string = `
    background: none !important;
    color: inherit !important;`;

/**
 * A count on a control, ringed to stand off it. Not important: a page's system colours hold on a
 * badge.
 */
export const FORCED_BADGE: string = `
    forced-color-adjust: none;
    outline: 2px solid Canvas;
    background: Highlight;
    color: HighlightText;`;
