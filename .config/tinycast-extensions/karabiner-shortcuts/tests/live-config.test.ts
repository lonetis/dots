import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { extractBindings } from "../src/lib/bindings";
import { parseConfig, readConfigFile } from "../src/lib/config";
import { comboParts, formatContextOf } from "../src/lib/format";
import { parseQuery } from "../src/lib/query";
import { buildIndex, search } from "../src/lib/search";
import { jxaKeys, triggerScript } from "../src/lib/trigger/script";
import type { ConfigFile, Entry, Model } from "../src/lib/types";
import { configFile, fixtureIndex, fixtureText, modelOf } from "./fixtures/synthetic";

// Invariants that any karabiner.json has to keep, checked on the live config so a change to it
// that breaks an assumption fails `dots check` before it fails ⌃⌥K. Nothing here depends on exact
// counts. The same checks run on the frozen fixture, so they also run where the live config is absent.

const livePath = join(homedir(), ".config", "karabiner", "karabiner.json");

/**
 * How long building the model on a cache miss (the grouping included) and searching it may take
 * together. It is about 0.5 s, but over 2 s while other test files or programs keep every core busy,
 * since the clock also counts the time the process waits for a core. The bound only has to catch a
 * config that makes building or searching blow up, so it leaves room for any load.
 */
const budgetMs = 10_000;

function shownIds(entries: Entry[]): string[] {
  return entries.flatMap((entry) =>
    entry.kind === "single" ? [entry.binding.id] : entry.family.members.map((member) => member.binding.id),
  );
}

function duplicates(values: string[]): string[] {
  const seen = new Set<string>();
  return values.filter((value) => seen.has(value) || !seen.add(value));
}

function checkInvariants(name: string, load: () => ConfigFile) {
  describe(name, () => {
    const apps = fixtureIndex;
    let file: ConfigFile;
    let model: Model;
    let buildMs = 0;

    // In beforeAll rather than at collection time, so a skipped suite never reads its file.
    beforeAll(() => {
      file = load();
      const started = performance.now();
      model = modelOf(file.text);
      buildMs = performance.now() - started;
    });

    it("has bindings", () => {
      expect(model.bindings.length).toBeGreaterThan(0);
    });

    it("1. accounts for every manipulator: twins + layer triggers + merged + malformed + bindings", () => {
      const parsed = parseConfig(file);
      if (!parsed.ok) throw new Error(JSON.stringify(parsed.error));
      const extraction = extractBindings(parsed.value.profile, { layout: "de", apps });
      const { counts } = extraction;
      const ruleBindings = extraction.bindings.filter((binding) => binding.source === "rule").length;
      expect(counts.twins + counts.layerTriggers + counts.merged + counts.malformed + ruleBindings).toBe(
        counts.manipulators,
      );
      const ids = new Set(extraction.bindings.map((binding) => binding.id));
      for (const [alias, target] of extraction.aliases) expect(ids.has(target), alias).toBe(true);
    });

    it("2. shows every binding in exactly one row", () => {
      const ids = shownIds(model.entries);
      expect(duplicates(ids)).toEqual([]);
      expect(new Set(ids)).toEqual(new Set(model.bindings.map((binding) => binding.id)));
    });

    it("3. gives every family at least 3 members and a word in its template", () => {
      for (const entry of model.entries) {
        if (entry.kind !== "family") continue;
        const template = entry.family.template.parts.join("‹›");
        expect(entry.family.members.length, template).toBeGreaterThanOrEqual(3);
        expect(entry.family.template.parts.join(" "), template).toMatch(/\p{L}{2}/u);
      }
    });

    it("4. gives every row and section a title", () => {
      for (const entry of model.entries) expect(entry.text.title.trim(), entry.id).not.toBe("");
      for (const section of model.sections) {
        expect(section.title.trim(), section.id).not.toBe("");
      }
    });

    it("5. gives every binding trigger plans or a reason why it can't be triggered", () => {
      for (const binding of model.bindings) {
        if (binding.run.ok) {
          expect(binding.run.plans.length, binding.id).toBeGreaterThan(0);
        } else {
          expect(binding.run.reason.trim(), binding.id).not.toBe("");
        }
      }
    });

    it("6. writes trigger scripts that /bin/sh parses", () => {
      const scripts: string[] = [];
      for (const binding of model.bindings) {
        if (!binding.run.ok) continue;
        for (const plan of binding.run.plans) {
          scripts.push(
            triggerScript(plan, {
              label: binding.description,
              bindingId: binding.id,
              repeat: 2,
              gapMs: 200,
              delayMs: 0,
              logPath: "/tmp/karabiner-shortcuts-test/trigger.log",
              notifyAfterSeconds: 5,
              jxaKeys,
            }),
          );
        }
      }
      expect(scripts.length).toBeGreaterThan(0);
      // `sh -n` only parses, so one run checks them all; on a failure, find the scripts that break.
      if (syntaxError(scripts.join("\n")) !== "") {
        const broken = scripts.filter((script) => syntaxError(script) !== "");
        expect(broken.map((script) => `${script.split("\n")[1]}: ${syntaxError(script)}`)).toEqual([]);
      }
    });

    it("7. keeps binding, entry, family and section ids unique", () => {
      expect(duplicates(model.bindings.map((binding) => binding.id))).toEqual([]);
      expect(duplicates(model.entries.map((entry) => entry.id))).toEqual([]);
      expect(duplicates(model.sections.map((section) => section.id))).toEqual([]);
      expect(duplicates([...new Set(model.memberOf.values())].map((family) => family.id))).toEqual([]);
    });

    it(`9. builds the model, indexes it and answers a search per row in under ${budgetMs / 1000} s`, () => {
      const started = performance.now();
      const index = buildIndex(model, apps);
      const ctx = { layout: model.layout, hyper: model.hyper, layers: model.layers, hasChords: model.hasChords };
      const format = { ...formatContextOf(model), apps };
      // What people type: the start of a title, a whole title, a binding's shortcut, a key, and nonsense.
      const queries = [
        ...model.entries.map((entry) => entry.text.title.split(" ").slice(0, 2).join(" ")),
        ...model.entries.slice(0, 10).map((entry) => entry.text.title),
        ...model.bindings.slice(0, 20).map((binding) => comboParts(binding.combo, format).text),
        "a",
        "zzzz",
      ];
      for (const query of queries) {
        const sections = search(model, index, parseQuery(query, ctx), { kind: "all" }, format);
        expect(Array.isArray(sections), query).toBe(true);
      }
      expect(buildMs + performance.now() - started).toBeLessThan(budgetMs);
    });
  });
}

function syntaxError(script: string): string {
  const result = spawnSync("/bin/sh", ["-n"], { input: script, encoding: "utf8" });
  return result.status === 0 ? "" : result.stderr || `exit ${result.status}`;
}

checkInvariants("the frozen fixture", () => configFile(fixtureText()));

describe.skipIf(!existsSync(livePath))("the live config", () => {
  checkInvariants(livePath, () => {
    const file = readConfigFile(livePath);
    if (!file.ok) throw new Error(`can't read ${livePath}: ${JSON.stringify(file.error)}`);
    return file.value;
  });
});
