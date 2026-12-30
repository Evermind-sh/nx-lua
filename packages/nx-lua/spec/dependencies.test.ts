import { describe, expect, it } from "vitest";
import { dependencies, modulePathsOf } from "../src/graph/create-dependencies";
import { requiresIn } from "../src/graph/requires";

const source = (project: string, file: string, text: string) => ({ project, file, requires: () => requiresIn(text) });

describe("dependencies", () => {
  const projects = [
    { name: "app", root: "app", projectType: "application", modulePaths: ["app", "libs", "."] },
    { name: "sim", root: "libs/sim", modulePaths: ["libs/sim", "libs", "."] },
    { name: "ui", root: "libs/ui", modulePaths: ["libs/ui", "libs", "."] },
  ];
  const files = new Set([
    "app/main.tl",
    "libs/sim/init.tl",
    "libs/sim/rng.tl",
    "libs/ui/init.tl",
    "libs/ui/spec/init_spec.tl",
  ]);

  it("adds one edge per file and required project, not to itself or a rock", () => {
    const deps = dependencies(
      projects,
      [
        source("app", "app/main.tl", 'require("sim.rng") require("sim") require("ui") require("luassert")'),
        source("sim", "libs/sim/init.tl", 'return require("sim.rng")'),
        source("ui", "libs/ui/spec/init_spec.tl", 'require("sim")'),
      ],
      files,
    );
    expect(deps).toEqual([
      { source: "app", target: "sim", sourceFile: "app/main.tl", module: "sim.rng" },
      { source: "app", target: "ui", sourceFile: "app/main.tl", module: "ui" },
      { source: "ui", target: "sim", sourceFile: "libs/ui/spec/init_spec.tl", module: "sim" },
    ]);
  });
});

describe("modulePathsOf", () => {
  it("takes a modulePaths option on one of the plugin's targets over the default", () => {
    const project = {
      name: "sim",
      root: "libs/sim",
      targets: {
        compile: { executor: "@evermind-sh/nx-lua:compile", options: { modulePaths: ["{projectRoot}", "game", "."] } },
      },
    };
    expect(modulePathsOf(project, ["libs"], [])).toEqual(["libs/sim", "game", "."]);
    expect(modulePathsOf({ name: "sim", root: "libs/sim" }, ["libs"], [])).toEqual(["libs/sim", "libs", "."]);
  });
});
