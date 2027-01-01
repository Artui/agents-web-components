import { FORCED_CHOSEN } from "../shell/forced_styles.js";
import { THEME_HOST } from "../themes/theme_hosts.js";

// The action row under a message: copy, retry, feedback and the rest, and the
// new-conversation offer a failed run can put beneath it.
// Guest: the whole coarse-pointer block near the end (the resize handle hidden,
// the 44px touch-target tokens on :host, the buttons that read no size token for a
// mouse, the 16px composer font floor).
export const MESSAGE_ACTION_STYLES: string = `
/* Message action row. Sits under a finished assistant bubble.
   The wrap is insurance rather than a fix: these buttons are glyph-only, so at
   every width tested they fit on one line and removing the wrap changes
   nothing. It is here because the confirmation row one release earlier did
   overflow when it gained a third button, off the left edge and outside its own
   card, and the difference between the two rows is only that this one's labels
   are icons today. */
.message-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  /* Negative, and that is the point. The answer group is a flex column with its
     own gap, so a positive margin here pushes the row further from the message
     it acts on than the next card is below it -- the buttons then read as
     belonging to whatever follows. Pulling back inside the gap is what makes
     them the message's own. */
  margin-top: -6px;
}

/* The offer borrows the suggestion chip's look; its own rule only keeps it at
   its natural width at the start of the column, as the stopped note sits. */
.run-error-offer {
  align-self: flex-start;
  margin-top: 4px;
}

/* The row's controls are icon-only, so the box is the whole target. Sized from
   a variable a host can raise, with a floor rather than a fixed height: the
   compact density shrinks the font, and a target that shrinks with it lands
   under the 24px minimum that makes a control reliably tappable. It used to,
   at roughly 20px square. */
.message-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  min-width: var(--_action-size);
  min-height: var(--_action-size);
  padding: 4px;
  border: none;
  border-radius: 6px;
  font: inherit;
  line-height: 1.2;
  cursor: pointer;
  background: transparent;
  color: var(--_muted);
  opacity: 0.75;
  /* The tooltip below is positioned against this box. */
  position: relative;
}

.message-action:hover,
.message-action:focus-visible {
  opacity: 1;
  background: var(--_border);
}

/* It does nothing while a run goes on, nor while the chat learns where the conversation is kept.
   Hidden, not gone, so the row does not shift. */
:host([data-running]) .message-action--retry,
:host([data-restoring]) .message-action--retry {
  visibility: hidden;
}

.message-action-icon {
  display: inline-flex;
  width: var(--_action-icon-size);
  height: var(--_action-icon-size);
}

.message-action-icon .glyph {
  width: 100%;
  height: 100%;
}

/* The label, drawn rather than left to the browser.

   A title attribute is the usual answer and covers only half the readers: it
   never appears on keyboard focus, so tabbing onto an icon-only control shows
   nothing at all. The attribute stays for the pointer users who expect it, and
   this shows the same words on hover and on focus alike.

   Set from the start rather than centred because the row sits at the starting
   edge of an answer inside a scrolling column, and a centred tooltip on the first
   control is clipped by that column. Growing towards the end keeps it inside.

   Not exposed to assistive technology: the button already carries the same
   string as its accessible name, and this would be a second copy of it. */
.message-action::after {
  content: attr(data-tooltip);
  position: absolute;
  bottom: calc(100% + 4px);
  inset-inline-start: 0;
  z-index: 3;
  padding: 3px 6px;
  border-radius: 4px;
  background: var(--_tooltip-bg);
  color: var(--_tooltip-fg);
  font-size: 11px;
  line-height: 1.4;
  white-space: nowrap;
  pointer-events: none;
  opacity: 0;
  transition: opacity var(--_motion) var(--_ease);
}

.message-action:hover::after,
.message-action:focus-visible::after {
  opacity: 1;
}

/* Touch has no hover to reveal it, and a tooltip that latches open under a
   finger covers the answer it belongs to. */
@media (hover: none) {
  .message-action::after {
    content: none;
  }
}

/* Touch. Separate from the width breakpoint in the small-viewport placement
   rules on purpose: width decides the layout, the pointer decides which
   controls make sense, and a touch laptop is coarse-pointered and wide while a
   narrow desktop window is fine-pointered and small. */
@media (pointer: coarse) {
  /* A 6px edge strip is not a control, it is a trap that eats a scroll. The
     corners are 14px, still under the 24px floor a target is meant to clear,
     and the panel has other ways to be resized on a device that has a pointer
     precise enough to grab one. */
  .resize-handle {
    display: none;
  }

  /* Platform guidance is 44pt on iOS and 48dp on Android. These sit at 28-30px,
     which clears the WCAG minimum and misses both. */
  :host {
    --_action-size: var(--ag-ui-action-size, 44px);
    --_tool-btn-size: var(--ag-ui-tool-btn-size, 44px);
    --_send-size: var(--ag-ui-send-size, 44px);
    /* Missed the first time these were raised, which left the header -- the
       widget's primary controls, and the only way to reach history, a new chat
       or the collapse -- at half the size of everything beside it. */
    --_header-btn-size: var(--ag-ui-header-btn-size, 44px);
    --_header-gap: var(--ag-ui-header-gap, 6px);
    /* Every button with words on it, a day and a segment take one of these. */
    --_control-size-sm: var(--ag-ui-control-size-sm, 44px);
    --_control-size-md: var(--ag-ui-control-size-md, 44px);
    --_control-size-lg: var(--ag-ui-control-size-lg, 44px);
  }

  /* The ones that read no size token for a mouse. */
  .tool-call-raw-toggle,
  .tool-call-toggle,
  .tool-group-head,
  .subagent-row:enabled,
  .thoughts-toggle,
  .child-report-toggle,
  .child-report-link,
  .child-session-link,
  .parent-breadcrumb-link,
  .run-notice-undo,
  .mcp-app-view-exit,
  .jump-latest,
  .quote-selection,
  .sheet-strip-title,
  .code-copy {
    min-height: var(--_control-size-md);
  }

  /* One line of code is lower than its copy button, which the block would cut off. */
  .message--assistant pre.has-copy {
    box-sizing: border-box;
    min-height: calc(var(--_control-size-md) + 10px);
  }

  .message--assistant pre.has-copy:dir(rtl) {
    padding-top: calc(var(--_control-size-md) + 6px);
  }

  /* iOS Safari zooms the page when a control under 16px takes focus, which
     drags the whole fixed panel with it and leaves the user pinching back out
     of a chat they only wanted to type into. The composer inherits the widget
     font, which is 14px by default and 13px at compact density, so it has to
     say 16 outright -- and only ever upward, so a host that has deliberately
     set something larger keeps it. */
  .input {
    font-size: max(16px, var(--_font-size));
  }
}

.message-action[aria-pressed="true"] {
  opacity: 1;
  color: var(--_accent-text);
}

/* The default theme tells a pressed thumb by its icon alone. */
${THEME_HOST.named} .message-action[aria-pressed="true"] {
  background: color-mix(in srgb, var(--_accent) 18%, transparent);
}

.message-action--confirmed {
  opacity: 1;
  color: var(--_accent-text);
}
/* The focus ring stands off the fill, whose colour it has; the tooltip stays the reader's. */
@media (forced-colors: active) {
  .message-action[aria-pressed="true"] {${FORCED_CHOSEN}
    outline-offset: 2px;
  }

  .message-action::after {
    forced-color-adjust: auto;
  }
}
`;
