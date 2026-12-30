import type { CreateNodesContext } from "@nx/devkit";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createNodes, rockspecName, rootOf } from "../src/plugin/create-nodes";

let workspace: string | undefined;
afterEach(() => {
  if (workspace) rmSync(workspace, { recursive: true, force: true });
  workspace = undefined;
});

const make = (files: Record<string, string>): string => {
  workspace = mkdtempSync(join(tmpdir(), "nx-lua-nodes-"));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(workspace, dirname(path)), { recursive: true });
    writeFileSync(join(workspace, path), text);
  }
  return workspace;
};

const context = (root: string): CreateNodesContext => ({
  workspaceRoot: root,
  nxJsonConfiguration: { namedInputs: { default: ["{projectRoot}/**/*"], production: ["default"] } },
});

describe("createNodes", () => {
  it("infers targets for project.json and rockspec projects, naming a rockspec-only one from its package", async () => {
    const root = make({
      "app/project.json": JSON.stringify({ name: "app", projectType: "application" }),
      "app/main.tl": "",
      "app/data/project.json": JSON.stringify({ name: "app-data" }),
      "app/data/items.tl": "",
      "rock/rockspecs/thing-1.0-1.rockspec": 'package = "thing"\nversion = "1.0-1"\n',
      "rock/thing.lua": "return {}",
      "docs/project.json": JSON.stringify({ name: "docs" }),
      "docs/index.md": "",
      "lua_modules/lib/luarocks/rocks-5.1/busted/2.3.0-1/busted-2.3.0-1.rockspec": 'package = "busted"',
    });
    const [, fn] = createNodes;
    const results = await fn(
      [
        "app/project.json",
        "app/data/project.json",
        "rock/rockspecs/thing-1.0-1.rockspec",
        "docs/project.json",
        "lua_modules/lib/luarocks/rocks-5.1/busted/2.3.0-1/busted-2.3.0-1.rockspec",
      ],
      { moduleRoots: [] },
      context(root),
    );
    const byFile = Object.fromEntries(results);
    expect(Object.keys(byFile)).not.toContain(
      "lua_modules/lib/luarocks/rocks-5.1/busted/2.3.0-1/busted-2.3.0-1.rockspec",
    );
    expect(byFile["docs/project.json"]).toEqual({});
    const data = byFile["app/data/project.json"]?.projects?.["app/data"];
    expect(data?.targets?.["compile"]?.options).toMatchObject({ modulePaths: ["app/data", "app", "."] });
    const appProject = byFile["app/project.json"]?.projects?.["app"];
    expect(appProject?.targets?.["compile"]?.outputs).toEqual(["{workspaceRoot}/dist/lua/app/*.lua"]);
    const rock = byFile["rock/rockspecs/thing-1.0-1.rockspec"]?.projects?.["rock"];
    expect(rock?.name).toBe("thing");
    expect(Object.keys(rock?.targets ?? {})).toEqual(["load-check"]);
  });
});

describe("rootOf and rockspecName", () => {
  it("puts a rockspecs/ folder's rockspec in the folder above", () => {
    expect(rootOf("a/rockspecs/x-1.0-1.rockspec")).toBe("a");
    expect(rootOf("a/x-1.0-1.rockspec")).toBe("a");
    expect(rootOf("project.json")).toBe(".");
  });
  it("reads the package name", () => {
    expect(rockspecName('rockspec_format = "3.0"\npackage = "nx"\n')).toBe("nx");
    expect(rockspecName("version = '1'")).toBeUndefined();
  });
});
