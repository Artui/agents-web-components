import { afterEach, describe, expect, it } from "vitest";
import { LINK_EVENT } from "../src/constants.js";
import type { LinkDetail } from "../src/core/events/link_detail.js";
import { interceptLinks } from "../src/ui/transcript/intercept_links.js";

/** A root holding one link, wired to an owner that records each event's detail. */
function mount(messageId: string | null | undefined): {
  root: HTMLDivElement;
  link: HTMLAnchorElement;
  details: LinkDetail[];
} {
  const owner = document.createElement("div");
  const root = document.createElement("div");
  const link = document.createElement("a");
  link.href = "https://example.com/orders/42";
  link.textContent = "order 42";
  root.append(link);
  owner.append(root);
  document.body.append(owner);
  const details: LinkDetail[] = [];
  owner.addEventListener(LINK_EVENT, (event) => {
    details.push((event as CustomEvent<LinkDetail>).detail);
    event.preventDefault();
  });
  interceptLinks(root, owner, () => messageId);
  return { root, link, details };
}

function click(target: EventTarget): MouseEvent {
  const event = new MouseEvent("click", { bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}

afterEach(() => {
  document.body.replaceChildren();
});

describe("interceptLinks", () => {
  it("names the message, and a null one while it has no id", () => {
    for (const messageId of ["m1", null]) {
      const { link, details } = mount(messageId);

      expect(click(link).defaultPrevented).toBe(true);
      expect(details).toEqual([{ href: "https://example.com/orders/42", messageId }]);
    }
  });

  it("leaves a link the element did not draw from an answer alone", () => {
    const { link, details } = mount(undefined);

    expect(click(link).defaultPrevented).toBe(false);
    expect(details).toEqual([]);
  });

  it("leaves a click that is already cancelled, and a link that downloads, alone", () => {
    const cancelled = mount(null);
    cancelled.link.addEventListener("click", (event) => event.preventDefault());
    const download = mount(null);
    download.link.download = "orders.csv";

    click(cancelled.link);

    expect(click(download.link).defaultPrevented).toBe(false);
    expect([...cancelled.details, ...download.details]).toEqual([]);
  });

  it("ignores a click on anything but a link, and one dispatched on a text node", () => {
    const { root, link, details } = mount("m1");
    const text = link.firstChild as Text;
    const plain = document.createElement("span");
    root.append(plain);

    click(plain);
    click(text);
    const bare = document.createElement("a");
    root.append(bare);
    click(bare);

    expect(details).toEqual([]);
  });
});
