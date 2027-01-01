// A file the model made: the picture, when it is one, over a row that names and saves it.
export const MODEL_FILE_STYLES: string = `
.model-file {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  align-self: flex-start;
  box-sizing: border-box;
  max-width: 100%;
  min-width: 0;
}

/* A width of its own and a square until the picture says otherwise, so the
   space is there before it decodes. Its own ratio takes over once it has. */
.model-file-image {
  display: block;
  box-sizing: border-box;
  width: 320px;
  max-width: 100%;
  height: auto;
  aspect-ratio: auto 1 / 1;
  border-radius: var(--_radius);
  background: var(--_wash);
}

.model-file-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  max-width: 100%;
  min-width: 0;
  color: var(--_text);
  font-size: 0.85em;
}

.model-file-icon {
  display: inline-flex;
  flex: none;
  opacity: 0.75;
}

.model-file-icon .glyph {
  width: 1.25em;
  height: 1.25em;
}

.model-file[hidden],
.model-file-image[hidden],
.model-file-row[hidden],
.model-file-icon[hidden] {
  display: none !important;
}

.model-file-name {
  min-width: 0;
  overflow-wrap: anywhere;
}

.model-file-size {
  color: var(--_muted);
  white-space: nowrap;
}

.model-file-download {
  min-height: 28px;
  padding: 2px 10px;
  border: 1px solid var(--_border);
  border-radius: var(--_radius);
  background: var(--_bg);
  color: var(--_text);
  font: inherit;
  cursor: pointer;
}

.model-file-download:hover {
  background: var(--_hover);
}

@media (pointer: coarse) {
  .model-file-download {
    min-height: var(--_control-size-md);
  }
}
`;
