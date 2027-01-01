import { beforeEach, describe, expect, it } from "vitest";
import { AddedSpaces } from "../src/ui/composer/added_spaces.js";

/** `@A ` where the menu added the space at 2, as a pick in `@a` leaves it. */
let spaces: AddedSpaces;

beforeEach(() => {
  spaces = new AddedSpaces();
  spaces.edited("@a", "@A ", 0, 3);
  spaces.add("@A ", 2);
});

describe("AddedSpaces", () => {
  it("knows an added space in the text it was added to, and no other", () => {
    expect(spaces.has("@A ", 2)).toBe(true);
    expect(spaces.has("@A ", 1)).toBe(false);
    expect(spaces.has("@B ", 2)).toBe(false);
  });

  it("keeps several, and moves each with text typed before it", () => {
    spaces.edited("@A ", "@A @b", 3, 5);
    spaces.edited("@A @b", "@A @B ", 3, 6);
    spaces.add("@A @B ", 5);
    spaces.edited("@A @B ", "@A x@B ", 3, 4);
    expect([2, 5, 6].map((at) => spaces.has("@A x@B ", at))).toEqual([true, false, true]);
    spaces.edited("@A x@B ", "Hi @A x@B ", 0, 3);
    expect([2, 5, 9].map((at) => spaces.has("Hi @A x@B ", at))).toEqual([false, true, true]);
  });

  it("drops one that was deleted, or that a space was typed over", () => {
    spaces.edited("@A ", "@A", 3, 2);
    spaces.edited("@A", "@A ", 2, 3);
    expect(spaces.has("@A ", 2)).toBe(false);
    spaces.add("@A ", 2);
    spaces.edited("@A ", "@A ", 2, 3);
    expect(spaces.has("@A ", 2)).toBe(false);
  });

  it("drops one whose place another character took by an edit away from the caret", () => {
    spaces.edited("@A ", "@Ab ", 3, 4);
    expect([2, 3].map((at) => spaces.has("@Ab ", at))).toEqual([false, false]);
  });

  it("tells an added space from a typed one in the same place, through undo and redo", () => {
    spaces.edited("@A ", "@A", 3, 2);
    spaces.edited("@A", "@A ", 2, 3);
    spaces.undone("@A");
    spaces.undone("@A ");
    expect(spaces.has("@A ", 2)).toBe(true);
    spaces.redone("@A");
    spaces.redone("@A ");
    expect(spaces.has("@A ", 2)).toBe(false);
  });

  it("comes back to the first one from text before it, however many steps that was", () => {
    spaces.undone("@a");
    spaces.undone("");
    spaces.redone("@a");
    expect(spaces.has("@a", 2)).toBe(false);
    spaces.redone("@A ");
    expect(spaces.has("@A ", 2)).toBe(true);
  });

  it("has nothing to redo once something was typed after an undo", () => {
    spaces.edited("@A ", "@A x", 3, 4);
    spaces.undone("@A ");
    spaces.edited("@A ", "@A y", 3, 4);
    spaces.redone("@A x");
    expect(spaces.has("@A x", 2)).toBe(false);
    spaces.undone("@A ");
    spaces.undone("@a");
    spaces.edited("@a", "@ab", 2, 3);
    spaces.redone("@A ");
    expect(spaces.has("@A ", 2)).toBe(false);
  });

  it("forgets all after text it did not see written, and when cleared", () => {
    spaces.edited("other", "other ", 5, 6);
    spaces.undone("@A ");
    expect(spaces.has("@A ", 2)).toBe(false);
    spaces.add("@A ", 2);
    spaces.clear();
    expect(spaces.has("@A ", 2)).toBe(false);
  });

  it("keeps the last thousand steps", () => {
    for (let at = 0; at < 1000; at += 1) {
      const before = `@A ${"x".repeat(at)}`;
      spaces.edited(before, `${before}x`, before.length, before.length + 1);
    }
    expect(spaces.has(`@A ${"x".repeat(1000)}`, 2)).toBe(true);
    spaces.undone("@A x");
    expect(spaces.has("@A x", 2)).toBe(true);
    spaces.undone("@A ");
    expect(spaces.has("@A ", 2)).toBe(false);
  });

  it("gives up one that the person typed too, and no other", () => {
    spaces.edited("@A ", "@A @B ", 3, 6);
    spaces.add("@A @B ", 5);
    spaces.claim(5);
    expect([2, 5].map((at) => spaces.has("@A @B ", at))).toEqual([true, false]);
  });
});
