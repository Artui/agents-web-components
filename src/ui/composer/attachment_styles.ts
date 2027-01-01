// The composer's attachment picker, voice button and attachment tray.
export const ATTACHMENT_STYLES: string = `
/* ── File attachments ───────────────────────────────────────────────────── */
/* The picker button sits in the composer's tool row; hidden until
   data-attachments-url. */
.attach-input {
  display: none;
}

/* The mic button's mount point; filled only once ComposerVoice.wire mounts
   the control, which it skips unless transcription is configured. */
.voice-slot {
  display: contents;
}

/* Recording: a red tint + a gentle pulse so it's clearly "live". */
.voice-btn[data-state="recording"] {
  background: var(--_danger);
  color: var(--_on-danger);
  animation: ag-ui-voice-pulse 1.2s ease-in-out infinite;
}

.voice-btn[data-state="recording"]:hover {
  background: var(--_danger);
  color: var(--_on-danger);
}

@keyframes ag-ui-voice-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.6; }
}

@media (prefers-reduced-motion: reduce) {
  .voice-btn[data-state="recording"] {
    animation: none;
  }
}

/* Pending-attachments tray, above the input row; collapses (hidden) when empty. */
.attachment-slot {
  display: contents;
}

/* The padding is the only separation the tray gets: its slot is display:
   contents, so the tray is a direct child of the .chat column, and that column
   sets no gap. The bottom value keeps a chip off the composer's top edge.
   The inline value here is only the default: the page placement overrides
   padding-inline further down to compute its reading-column gutter, and wins
   on specificity whichever way this declaration is written. Read the two
   together before changing either.

   The height is capped, and the rest scrolls, so that many files leave the composer in the
   panel and some of the transcript in view. The scroll padding keeps the focus ring of a
   chip's button inside when the focus scrolls to it. */
.attachment-tray {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 8px 12px;
  max-height: 30%;
  overflow-y: auto;
  overscroll-behavior: contain;
  scroll-padding-block: 8px;
}

/* The tray sets the hidden property while empty, and an author display beats
   the UA stylesheet's rule for it, so without this the empty tray keeps
   laying out and its padding is permanent dead space above the composer. */
.attachment-tray[hidden],
.attachment-note[hidden] {
  display: none !important;
}

/* Why the files above it are not being sent. Its row and the tray's share a
   gutter, so the words start under the first chip. */
.attachment-note {
  padding: 0 12px 8px;
  color: var(--_muted);
  font-size: var(--_text-sm);
  line-height: 1.4;
}

/* The reading column's gutter, which the page placement gives the composer. */
:host([placement="page"]) .attachment-note {
  padding-inline: max(12px, calc((100% - var(--_content-max-width)) / 2));
}

/* A collapsed embedded chat is its header bar alone, and has no composer for
   what is waiting to stand over. */
:host([collapsed][placement="embedded"]) :is(.attachment-tray, .attachment-note, .queued) {
  display: none;
}

.attachment-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 6px;
}
`;
