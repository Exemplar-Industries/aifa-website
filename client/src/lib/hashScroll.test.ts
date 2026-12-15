import { describe, expect, it } from "vitest";
import { scrollToHashTarget } from "./hashScroll.ts";

describe("scroll to a hash target", () => {
  it("scrolls the element named by the hash into view", () => {
    const scrolled: string[] = [];
    const found = scrollToHashTarget("#production-inquiry", (id) => (
      id === "production-inquiry" ? { scrollIntoView: () => scrolled.push(id) } : null
    ));
    expect(found).toBe(true);
    expect(scrolled).toEqual(["production-inquiry"]);
  });

  it("does nothing when the hash is empty or the element is missing", () => {
    expect(scrollToHashTarget("", () => { throw new Error("should not look up"); })).toBe(false);
    expect(scrollToHashTarget("#", () => { throw new Error("should not look up"); })).toBe(false);
    expect(scrollToHashTarget("#production-inquiry", () => null)).toBe(false);
  });
});
