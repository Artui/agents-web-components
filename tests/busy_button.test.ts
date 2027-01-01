import { afterEach, describe, expect, it } from "vitest";
import { BusyButton } from "../src/ui/busy/busy_button.js";

/** A form whose submit button can be busy, and what reached its owner. */
function mount() {
  const heard: string[] = [];
  const form = document.createElement("form");
  const button = document.createElement("button");
  button.type = "submit";
  button.textContent = "Save";
  // The owner listens before the button can be busy, as a module that owns the button may.
  button.addEventListener("click", () => heard.push("click"));
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    heard.push("submit");
  });
  form.append(button);
  document.body.append(form);
  return { heard, button, busy: new BusyButton(button) };
}

const spinners = (button: HTMLElement) => [...button.querySelectorAll('[part="spinner"]')];

afterEach(() => {
  document.body.replaceChildren();
});

describe("BusyButton", () => {
  it("leaves the button as its owner drew it until it is busy", () => {
    const { heard, button, busy } = mount();
    expect(busy.busy).toBe(false);
    expect(button.outerHTML).toBe('<button type="submit">Save</button>');
    button.click();
    expect(heard).toEqual(["click", "submit"]);
  });

  it("is busy with its words and the focus kept, and lets no press through", () => {
    const { heard, button, busy } = mount();
    button.focus();
    busy.busy = true;
    expect(busy.busy).toBe(true);
    expect([button.getAttribute("aria-busy"), button.getAttribute("aria-disabled")]).toEqual([
      "true",
      "true",
    ]);
    expect(button.disabled).toBe(false);
    expect(document.activeElement).toBe(button);
    expect(button.textContent).toBe("Save");
    expect(spinners(button).map((ring) => ring.getAttribute("aria-hidden"))).toEqual(["true"]);
    button.click();
    expect(heard).toEqual([]);
  });

  it("draws one spinner however often it is told, and works again once it is not busy", () => {
    const { heard, button, busy } = mount();
    busy.busy = true;
    busy.busy = true;
    expect(spinners(button)).toHaveLength(1);
    busy.busy = false;
    expect(busy.busy).toBe(false);
    expect(button.textContent).toBe("Save");
    expect(spinners(button)).toEqual([]);
    expect(button.getAttribute("aria-disabled")).toBe("false");
    button.click();
    expect(heard).toEqual(["click", "submit"]);
  });

  it("waits for another button with no spinner, and lets no press through", () => {
    const { heard, button, busy } = mount();
    button.focus();
    busy.waiting = true;
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(button.hasAttribute("aria-busy")).toBe(false);
    expect(spinners(button)).toEqual([]);
    expect(document.activeElement).toBe(button);
    button.click();
    expect(heard).toEqual([]);
    busy.waiting = false;
    expect(button.getAttribute("aria-disabled")).toBe("false");
    button.click();
    expect(heard).toEqual(["click", "submit"]);
  });
});
