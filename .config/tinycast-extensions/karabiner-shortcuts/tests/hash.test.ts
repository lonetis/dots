import { describe, expect, it } from "vitest";
import { fnv1a } from "../src/lib/hash";

describe("fnv1a", () => {
  it("hashes to 8 hex digits, as the reference FNV-1a 32", () => {
    expect(fnv1a("")).toBe("811c9dc5");
    expect(fnv1a("a")).toBe("e40c292c");
    expect(fnv1a("foobar")).toBe("bf9cf968");
  });

  it("hashes non-ASCII text by its UTF-16 code units, stably", () => {
    expect(fnv1a("‹app›")).toMatch(/^[0-9a-f]{8}$/);
    expect(fnv1a("❤️")).toBe(fnv1a("❤️"));
    expect(fnv1a("Ä")).not.toBe(fnv1a("A"));
  });
});
