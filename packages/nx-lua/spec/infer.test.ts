import { describe, expect, it } from "vitest";
import { compileOutputs, inferTargets } from "../src/plugin/infer";
import { normalizeOptions } from "../src/plugin/options";
import { fixtureTree } from "./fixture";

const options = normalizeOptions({});
const ctx = (roots: string[], modulePaths: string[] = ["libs/sim", "."]) => ({
  roots,
  modulePaths,
  hasProduction: true,
});

describe("inferTargets", () => {
  it("gives a Teal library with specs compile, lint, test and load-check", () => {
    const tree = fixtureTree(["libs/sim/project.json", "libs/sim/init.tl", "libs/sim/spec/init_spec.tl"]);
    const targets = inferTargets(tree, "libs/sim", options, ctx(["libs/sim"]));
    expect(Object.keys(targets)).toEqual(["compile", "lint", "test", "load-check"]);
    expect(targets["compile"]).toMatchObject({
      executor: "@evermind-sh/nx-lua:compile",
      options: { modulePaths: ["libs/sim", "."], outDir: "dist/lua", specDir: "spec" },
      inputs: expect.arrayContaining(["default", "^production", "{workspaceRoot}/types/**/*.d.tl"]),
      outputs: ["{workspaceRoot}/dist/lua/libs/sim"],
      cache: true,
    });
    expect(targets["lint"]).toMatchObject({ executor: "nx:noop", dependsOn: ["compile"] });
    expect(targets["test"]).toMatchObject({
      executor: "@evermind-sh/nx-lua:test",
      options: { compiled: true },
      dependsOn: ["compile", "^compile"],
      configurations: { coverage: { coverage: true } },
    });
    expect(targets["load-check"]).toMatchObject({
      options: { dir: "dist/lua/libs/sim", compiled: true },
      dependsOn: ["compile"],
    });
  });

  it("gives a plain Lua project test and load-check, no compile", () => {
    const tree = fixtureTree(["util/project.json", "util/init.lua", "util/spec/init_spec.lua"]);
    const targets = inferTargets(tree, "util", options, ctx(["util"], ["util", "."]));
    expect(Object.keys(targets)).toEqual(["test", "load-check"]);
    expect(targets["test"]).toMatchObject({ options: { compiled: false }, dependsOn: ["^compile"] });
    expect(targets["load-check"]).toMatchObject({ options: { dir: "util", compiled: false } });
  });

  it("gives nothing to a project without Lua or Teal, or whose only Teal belongs to a nested project", () => {
    const tree = fixtureTree(["web/project.json", "web/index.ts", "web/lua/project.json", "web/lua/init.tl"]);
    expect(inferTargets(tree, "web", options, ctx(["web", "web/lua"]))).toEqual({});
  });

  it("uses default inputs when the workspace has no production named input", () => {
    const tree = fixtureTree(["a/project.json", "a/init.tl"]);
    const targets = inferTargets(tree, "a", options, { ...ctx(["a"]), hasProduction: false });
    expect(targets["compile"]?.inputs).toContain("^default");
  });

  it("honours renamed targets and options", () => {
    const tree = fixtureTree(["a/project.json", "a/init.tl", "a/tests/x_spec.tl"]);
    const o = normalizeOptions({
      compileTargetName: "build-tl",
      testTargetName: "busted",
      specDir: "tests",
      outDir: "out",
    });
    const targets = inferTargets(tree, "a", o, ctx(["a"]));
    expect(Object.keys(targets)).toEqual(["build-tl", "lint", "busted", "load-check"]);
    expect(targets["busted"]?.dependsOn).toEqual(["build-tl", "^build-tl"]);
    expect(targets["build-tl"]?.outputs).toEqual(["{workspaceRoot}/out/a"]);
  });
});

describe("compileOutputs", () => {
  it("splits around nested projects so restoring one never deletes another's output", () => {
    const tree = fixtureTree([
      "game/project.json",
      "game/main.tl",
      "game/ui/menu.tl",
      "game/assets/logo.png",
      "game/data/project.json",
      "game/data/items.tl",
      "game/world/map.tl",
      "game/world/gen/project.json",
      "game/world/gen/noise.tl",
    ]);
    expect(compileOutputs(tree, "game", ["game/data", "game/world/gen"], "dist/lua").sort()).toEqual(
      [
        "{workspaceRoot}/dist/lua/game/*.lua",
        "{workspaceRoot}/dist/lua/game/ui",
        "{workspaceRoot}/dist/lua/game/world/*.lua",
      ].sort(),
    );
  });
});
