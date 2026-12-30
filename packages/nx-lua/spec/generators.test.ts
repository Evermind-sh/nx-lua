import { readJson, readNxJson, type Tree } from "@nx/devkit";
import { createTreeWithEmptyWorkspace } from "@nx/devkit/testing";
import { beforeEach, describe, expect, it } from "vitest";
import { initGenerator } from "../src/generators/init/generator";
import { libraryGenerator, moduleName } from "../src/generators/library/generator";

let tree: Tree;
beforeEach(() => {
  tree = createTreeWithEmptyWorkspace();
});

describe("init", () => {
  it("registers the plugin once, ignores the Lua tools and writes tlconfig.lua", async () => {
    tree.write(".gitignore", "node_modules\n");
    await initGenerator(tree, { skipFormat: true, moduleRoots: ["libs"] });
    await initGenerator(tree, { skipFormat: true });
    const plugins = readNxJson(tree)?.plugins ?? [];
    expect(plugins.filter((p) => (typeof p === "string" ? p : p.plugin) === "@evermind-sh/nx-lua")).toEqual([
      { plugin: "@evermind-sh/nx-lua", options: { moduleRoots: ["libs"] } },
    ]);
    const ignore = tree.read(".gitignore", "utf-8") ?? "";
    expect(ignore).toContain("node_modules\n\n# Lua tools and output (nx-lua)\nlua_modules/\n");
    expect(ignore.match(/lua_modules\//g)).toHaveLength(1);
    expect(tree.read("tlconfig.lua", "utf-8")).toContain(
      'include_dir = { "types", "libs", ".", "node_modules/@evermind-sh/nx-lua/types" }',
    );
  });

  it("leaves an existing tlconfig.lua alone", async () => {
    tree.write("tlconfig.lua", "return {}\n");
    await initGenerator(tree, { skipFormat: true });
    expect(tree.read("tlconfig.lua", "utf-8")).toBe("return {}\n");
  });
});

describe("library", () => {
  it("writes a project.json, a Teal module and a spec that requires it by its module name", async () => {
    await initGenerator(tree, { skipFormat: true, moduleRoots: ["libs"] });
    await libraryGenerator(tree, { directory: "libs/core/math", skipFormat: true });
    expect(readJson(tree, "libs/core/math/project.json")).toMatchObject({ name: "math", projectType: "library" });
    expect(tree.read("libs/core/math/init.tl", "utf-8")).toContain("local record M");
    expect(tree.read("libs/core/math/spec/init_spec.tl", "utf-8")).toContain('require("core.math")');
  });

  it("writes plain Lua when asked", async () => {
    await libraryGenerator(tree, { directory: "util", name: "util-lib", language: "lua", skipFormat: true });
    expect(readJson(tree, "util/project.json").name).toBe("util-lib");
    expect(tree.exists("util/init.lua")).toBe(true);
    expect(tree.read("util/spec/init_spec.lua", "utf-8")).toContain('require("util")');
  });
});

describe("moduleName", () => {
  it("names a folder by its path under the module root holding it", () => {
    expect(moduleName("libs/core/math", ["libs"])).toBe("core.math");
    expect(moduleName("pkg/thing", ["libs"])).toBe("pkg.thing");
  });
});
