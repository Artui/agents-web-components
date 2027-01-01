import { expect, it } from "vitest";
import { PrintWait } from "../src/widget/print_wait.js";

it("stays busy, spinner and all, when its words change while a print waits", () => {
  const button = document.createElement("button");
  const print = new PrintWait(button, "print-status");
  const spins = (): boolean => button.querySelector('[part="spinner"]') !== null;
  print.draw("Print", "Preparing to print...");
  expect(spins()).toBe(false);
  print.wait(true);
  print.draw("Drucken", "Druck wird vorbereitet...");
  expect(button.textContent).toBe("Drucken");
  expect(spins()).toBe(true);
  expect(button.getAttribute("aria-busy")).toBe("true");
  print.wait(false);
  print.draw("Print", "Preparing to print...");
  expect(spins()).toBe(false);
});
