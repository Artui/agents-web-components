import type { FooterMessage } from "./footer_message.js";

/**
 * Draw the footer under one finished answer, or `null` for none.
 *
 * The contract is {@link ActivityRenderer}'s, for the same reason: a restored
 * answer is redrawn on every thread load, so the renderer is
 *
 * - a pure function of the message -- no host state, no network, no clock;
 * - deterministic, so a reload reproduces what was there before;
 * - free of effects outside the node it returns, which the component places.
 *
 * Whatever it mounts into that node is undone in the element's
 * `disposeMessageFooter(node)`, which the component calls once for each node it
 * takes out of the transcript. A throw draws nothing and is logged; the rest
 * of the transcript still draws.
 */
export type MessageFooterRenderer = (message: FooterMessage) => Node | null;
