// The package's public API: what tools outside Nx import from "@evermind-sh/nx-lua". Removing or renaming any of these
// is a breaking change.
import { describe, expect, it } from "vitest";
import * as api from "../src/index";

describe("the package's exports", () => {
  it("include the plugin, the graph helpers and compileFile", () => {
    const functions = [
      "createDependencies",
      "requiresIn",
      "dependencies",
      "defaultModulePaths",
      "modulePathsOf",
      "resolveModule",
      "ownerOf",
      "foldersOf",
      "interpolate",
      "isSource",
      "compileFile",
      "compileOptionsOf",
    ];
    expect(Array.isArray(api.createNodes)).toBe(true);
    for (const name of functions) expect(typeof (api as Record<string, unknown>)[name], name).toBe("function");
  });

  it("resolve a workspace's requires the way the graph does", () => {
    const projects = [
      { name: "game", root: "apps/game", projectType: "application" },
      { name: "vec", root: "libs/vec" },
    ];
    const withPaths = projects.map((p) => ({ ...p, modulePaths: api.defaultModulePaths(p, ["libs"], projects) }));
    const files = new Set(["apps/game/main.tl", "libs/vec/init.tl"]);
    const text = 'local vec = require("vec") -- require("nope")\n';
    expect(api.requiresIn(text)).toEqual(["vec"]);
    expect(
      api.dependencies(
        withPaths,
        [{ project: "game", file: "apps/game/main.tl", requires: () => api.requiresIn(text) }],
        files,
      ),
    ).toEqual([{ source: "game", target: "vec", sourceFile: "apps/game/main.tl", module: "vec" }]);
  });
});
