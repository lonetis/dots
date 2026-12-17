import { describe, expect, it } from "vitest";
import {
  actionValueOk,
  descriptionValueOk,
  fillTemplate,
  matchTemplate,
  pairTemplates,
  placeholderToken,
  renderTemplate,
  templateFromTokens,
  templateInfo,
  templateKey,
  tokenize,
} from "../src/lib/templates";

const summon = (workspace: string) =>
  `show workspace ${workspace} on the display under the pointer and focus it, or switch to it when it is there already; ` +
  `if ${workspace} was visible on another display, that display shows its last focused workspace, and pressing again ` +
  `within 0.5 s sends the workspace that ${workspace} replaced to that display instead, so the two swap displays ` +
  `(not when the replaced one is pinned)`;

const cycle = (bundleId: string) =>
  `OMNIWM_PINNED_WORKSPACES='7,8,9' ~/.config/omniwm/helper/omniwm-helper cycle ${bundleId} || open -b '${bundleId}'`;

function keys(a: string, b: string, options?: Parameters<typeof pairTemplates>[2]): string[][] {
  return pairTemplates(a, b, options).map((template) => template.parts);
}

describe("tokenize", () => {
  it("splits words, whitespace runs and single symbols", () => {
    expect(tokenize("open the Sound settings, now!")).toEqual([
      "open",
      " ",
      "the",
      " ",
      "Sound",
      " ",
      "settings",
      ",",
      " ",
      "now",
      "!",
    ]);
  });

  it("keeps keycap and variation-selector emoji whole", () => {
    expect(tokenize("paste 1️⃣")).toEqual(["paste", " ", "1️⃣"]);
    expect(tokenize("❤️ (heart)")).toEqual(["❤️", " ", "(", "heart", ")"]);
    expect(tokenize("a\t \nb")).toEqual(["a", "\t \n", "b"]);
  });

  it("gives nothing for an empty text", () => {
    expect(tokenize("")).toEqual([]);
  });
});

describe("pairTemplates", () => {
  it("finds the value between the common prefix and suffix", () => {
    expect(keys("focus the Firefox window focused last", "focus the Safari window focused last")).toContainEqual([
      "focus the ",
      " window focused last",
    ]);
  });

  it("backs off to values that share leading tokens", () => {
    const templates = pairTemplates("open -b 'com.apple.finder'", "open -b 'com.apple.Safari'");
    expect(templates.map((t) => t.parts)).toEqual(
      expect.arrayContaining([
        ["open -b 'com.apple.", "'"],
        ["open -b '", "'"],
      ]),
    );
    const template = templates.find((t) => templateKey(t) === `open -b '${placeholderToken}'`)!;
    expect(matchTemplate(template, "open -b 'org.mozilla.firefox'")).toBe("org.mozilla.firefox");
  });

  it("backs off at most the given number of tokens", () => {
    const parts = keys("open -b 'com.apple.finder'", "open -b 'com.apple.Safari'", { backoff: 2 });
    expect(parts).toContainEqual(["open -b 'com.", "'"]);
    expect(parts).not.toContainEqual(["open -b '", "'"]);
  });

  it("finds a value that occurs several times", () => {
    const templates = pairTemplates(summon("1"), summon("2"), { valueOk: descriptionValueOk });
    const parts = summon("\u0001").split("\u0001");
    expect(templates.map((t) => t.parts)).toContainEqual(parts);
    const template = templates.find((t) => t.parts.length === 4)!;
    expect(matchTemplate(template, summon("Ä"))).toBe("Ä");
  });

  it("finds a repeated value in commands", () => {
    const templates = pairTemplates(cycle("com.apple.finder"), cycle("org.mozilla.firefox"), {
      valueOk: actionValueOk,
    });
    expect(templates.map((t) => t.parts)).toContainEqual(cycle("\u0001").split("\u0001"));
  });

  it("gives nothing for equal texts", () => {
    expect(pairTemplates("same text", "same text")).toEqual([]);
  });

  it("needs a word in the fixed text", () => {
    expect(pairTemplates("1", "2")).toEqual([]);
    expect(pairTemplates("(1)", "(2)")).toEqual([]);
  });

  it("drops values that valueOk rejects", () => {
    expect(keys("type ⏎; the space held types nothing", "type a space; the space held types nothing")).toContainEqual([
      "type ",
      "; the space held types nothing",
    ]);
    expect(
      keys("paste the clipboard as plain text; strips formatting", "paste ❤️", { valueOk: descriptionValueOk }),
    ).toEqual([]);
  });

  it("needs the same number of occurrences in both texts", () => {
    const parts = keys("move 1 to 1", "move 2 to 3").filter((p) => p.length > 2);
    expect(parts).toEqual([]);
  });
});

describe("matchTemplate", () => {
  it("captures the first placeholder lazily and requires the others to repeat it", () => {
    const template = { parts: ["show ", " and ", ""] };
    expect(matchTemplate(template, "show 1 and 1")).toBe("1");
    expect(matchTemplate(template, "show 1 and 2")).toBeNull();
  });

  it("is anchored at both ends", () => {
    const template = { parts: ["paste ", ""] };
    expect(matchTemplate(template, "paste ❤️")).toBe("❤️");
    expect(matchTemplate(template, "please paste ❤️")).toBeNull();
    expect(matchTemplate({ parts: ["a ", " b"] }, "a x b b")).toBe("x b");
  });

  it("rejects values with whitespace at an edge and empty values", () => {
    expect(matchTemplate({ parts: ["paste ", ""] }, "paste  x")).toBeNull();
    expect(matchTemplate({ parts: ["paste ", ""] }, "paste ")).toBeNull();
  });

  it("treats regex syntax in the fixed text literally", () => {
    const template = { parts: ["run (", ") [a-z]+ $HOME|*"] };
    expect(matchTemplate(template, "run (x) [a-z]+ $HOME|*")).toBe("x");
    expect(matchTemplate(template, "run (x) aa $HOME|*")).toBeNull();
  });

  it("matches values across lines", () => {
    expect(matchTemplate({ parts: ["key ", "\nkey spacebar"] }, "key equal_sign\nkey spacebar")).toBe("equal_sign");
  });
});

describe("rendering", () => {
  const template = { parts: ["switch to workspace ", " and send ", " back"] };

  it("renders a named placeholder in every slot", () => {
    expect(renderTemplate(template, "workspace")).toBe("switch to workspace ‹workspace› and send ‹workspace› back");
  });

  it("fills in a value in every slot", () => {
    expect(fillTemplate(template, "7")).toBe("switch to workspace 7 and send 7 back");
  });

  it("keys a template by its parts", () => {
    expect(templateKey(template)).toBe(`switch to workspace ${placeholderToken} and send ${placeholderToken} back`);
    expect(templateKey({ parts: [...template.parts] })).toBe(templateKey(template));
  });
});

describe("templateInfo", () => {
  it("scores fixed text, clean values and fixed words", () => {
    const info = templateInfo({ parts: ["open the ", " settings"] });
    expect(info.fixed).toBe("openthesettings".length);
    expect(info.clean).toBe(true);
    expect(info.words).toBe(3);
    expect(templateInfo({ parts: ["paste ", ""] }).words).toBe(1);
    expect(templateInfo({ parts: ["x-apple.systempreferences:", "'"] }).clean).toBe(true);
    expect(templateInfo({ parts: ["workspace", "s"] }).clean).toBe(false);
  });

  it("gives a template read back from its parts the tokens it was built from", () => {
    const tokens = ["focus", " ", "the", " ", placeholderToken, " ", "window", ";", " ", placeholderToken];
    const built = templateFromTokens(tokens);
    expect(built.parts).toEqual(["focus the ", " window; ", ""]);
    expect(templateInfo({ parts: [...built.parts] }).tokens).toEqual(tokens);
    expect(templateInfo({ parts: [...built.parts] }).re.source).toBe(templateInfo(built).re.source);
  });
});

describe("descriptionValueOk", () => {
  it("accepts short values", () => {
    expect(descriptionValueOk("Firefox")).toBe(true);
    expect(descriptionValueOk("Privacy & Security")).toBe(true);
    expect(descriptionValueOk("🤷‍♂️ (don't know)")).toBe(true);
    expect(descriptionValueOk("7,")).toBe(true);
  });

  it("rejects long values and clauses", () => {
    expect(descriptionValueOk("one two three four five six")).toBe(false);
    expect(descriptionValueOk("x".repeat(49))).toBe(false);
    expect(descriptionValueOk("the clipboard as plain text; strips formatting")).toBe(false);
    expect(descriptionValueOk("a space,")).toBe(false);
    expect(descriptionValueOk("the end.")).toBe(false);
  });
});

describe("actionValueOk", () => {
  it("accepts one line of at most 200 characters", () => {
    expect(actionValueOk("com.apple.finder")).toBe(true);
    expect(actionValueOk("a\nb")).toBe(false);
    expect(actionValueOk("x".repeat(201))).toBe(false);
  });
});
