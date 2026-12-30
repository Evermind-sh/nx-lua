import { describe, expect, it } from "vitest";
import { defaultModulePaths, foldersOf, interpolate, ownerOf, resolveModule } from "../src/graph/resolve";

describe("defaultModulePaths", () => {
  const projects = [
    { name: "game", root: "game", projectType: "application" },
    { name: "game-data", root: "game/data", projectType: "library" },
    { name: "sim", root: "libs/sim", projectType: "library" },
  ];

  it("searches the project, the module roots, then the workspace root", () => {
    expect(defaultModulePaths({ root: "libs/sim" }, ["libs"], projects)).toEqual(["libs/sim", "libs", "."]);
  });

  it("adds the application a project is nested in", () => {
    expect(defaultModulePaths({ root: "game/data" }, [], projects)).toEqual(["game/data", "game", "."]);
  });

  it("lists the workspace root once for a project at it", () => {
    expect(defaultModulePaths({ root: "." }, [], [])).toEqual(["."]);
  });
});

describe("interpolate", () => {
  it("replaces Nx's tokens and keeps paths workspace-relative", () => {
    const p = { name: "sim", root: "libs/sim" };
    expect(interpolate("{projectRoot}/gen", p)).toBe("libs/sim/gen");
    expect(interpolate("{workspaceRoot}/dist/{projectName}", p)).toBe("dist/sim");
    expect(interpolate("{workspaceRoot}", p)).toBe(".");
    expect(interpolate("./types/", p)).toBe("types");
  });
});

describe("resolveModule", () => {
  const files = new Set([
    "libs/sim/rng.tl",
    "libs/sim/init.tl",
    "libs/ui/init.lua",
    "types/love.d.tl",
    "game/data/gen/x.txt",
  ]);
  const folders = foldersOf(files);

  it("tries each folder with tl's suffixes, in order", () => {
    expect(resolveModule("sim.rng", ["libs/sim", "libs", "."], files, folders)).toBe("libs/sim/rng.tl");
    expect(resolveModule("sim", ["libs"], files, folders)).toBe("libs/sim/init.tl");
    expect(resolveModule("ui", ["libs"], files, folders)).toBe("libs/ui/init.lua");
    expect(resolveModule("types.love", ["."], files, folders)).toBe("types/love.d.tl");
  });

  it("falls back to the deepest folder on the way, for a module not generated yet", () => {
    expect(resolveModule("data.gen.tiles", ["game", "."], files, folders)).toBe("game/data/gen");
  });

  it("finds nothing for a rock or a built-in", () => {
    expect(resolveModule("luassert", ["libs/sim", "libs", "."], files, folders)).toBeUndefined();
  });
});

describe("ownerOf", () => {
  it("picks the deepest project root", () => {
    expect(ownerOf("game/data/a.tl", ["game", "game/data", "."])).toBe("game/data");
    expect(ownerOf("tools/x.lua", ["game", "."])).toBe(".");
  });
});
