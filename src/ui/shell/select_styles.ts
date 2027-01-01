// Every select in the panel: the browser's chevron is dropped for one drawn in
// --ag-ui-select-chevron (the text's ink by default), inset from the border. The
// doubled :not outweighs each module's select rule, so its padding and image hold.
export const SELECT_STYLES: string = `
select:not([multiple]):not([size]) {
  appearance: none;
  padding-inline-end: 28px;
  background-image:
    linear-gradient(45deg, transparent 50%, var(--_select-chevron) 50%),
    linear-gradient(135deg, var(--_select-chevron) 50%, transparent 50%);
  background-position:
    calc(100% - 15px) 50%,
    calc(100% - 10px) 50%;
  background-size: 5px 5px;
  background-repeat: no-repeat;
}
/* A background has no side that follows the text. */
select:not([multiple]):not([size]):dir(rtl) {
  background-position:
    10px 50%,
    15px 50%;
}
`;
