// compileFile on a scratch workspace with the real tl: a file no project owns, compiled as if it belonged to a
// project, resolves modules, type roots and globals from that project's compile target.
import type { ProjectGraph } from "@nx/devkit";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { compileFile, compileOptionsOf } from "../src/executors/compile/compile-file";

const rocksTree = resolve(__dirname, "../../../lua_modules");
const lua = process.env["NX_LUA_LUA"] ?? "luajit";
let scratch: string | undefined;
afterEach(() => {
  if (scratch) rmSync(scratch, { recursive: true, force: true });
  scratch = undefined;
});

const workspace = (files: Record<string, string>): string => {
  scratch = mkdtempSync(join(tmpdir(), "nx-lua-compile-file-"));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(scratch, dirname(path)), { recursive: true });
    writeFileSync(join(scratch, path), text);
  }
  return scratch;
};

/** A graph with `game` at apps/game, whose compile resolves from libs/ and sees the `engine` global. */
const graph: ProjectGraph = {
  nodes: {
    game: {
      name: "game",
      type: "app",
      data: {
        root: "apps/game",
        targets: {
          build: { executor: "nx:noop" },
          compile: {
            executor: "@evermind-sh/nx-lua:compile",
            options: {
              lua,
              rocksTree,
              modulePaths: ["{projectRoot}", "libs", "."],
              typeRoots: ["types"],
              globals: ["engine"],
            },
            configurations: { bare: { globals: [] } },
          },
        },
      },
    },
    docs: { name: "docs", type: "lib", data: { root: "docs", targets: {} } },
  },
  dependencies: {},
};

const files = {
  "types/engine.d.tl": "global record engine\n   version: string\nend\n",
  "libs/core/vec.tl": "local record Vec\n   x: number\nend\nreturn Vec\n",
  "apps/game/main.tl": 'local Vec = require("core.vec")\nreturn Vec\n',
  // no project owns bench/: alone it resolves neither core.vec nor engine
  "bench/move.tl": 'local Vec = require("core.vec")\nlocal v: Vec = { x = 1 }\nreturn { v, engine.version }\n',
  "bench/scenario.tl": 'describe("move", function() end)\nreturn {}\n',
};

describe("compileFile", () => {
  it("compiles a file no project owns with the project's module path, type roots and globals", async () => {
    const root = workspace(files);
    const result = await compileFile({
      workspaceRoot: root,
      project: "game",
      file: "bench/move.tl",
      out: join(root, "tmp/move.lua"),
      projectGraph: graph,
      quiet: true,
    });
    expect(result).toMatchObject({ success: true });
    expect(readFileSync(join(root, "tmp/move.lua"), "utf8")).toContain("engine.version");
  });

  it("applies a configuration's options and the caller's overrides", async () => {
    const root = workspace(files);
    const bare = await compileFile({
      workspaceRoot: root,
      project: "game",
      file: "bench/move.tl",
      out: "tmp/move.lua",
      configuration: "bare",
      projectGraph: graph,
      quiet: true,
    });
    expect(bare.success).toBe(false);
    expect(bare.output).toContain("bench/move.tl:3:13: unknown variable: engine");
    expect(existsSync(join(root, "tmp/move.lua"))).toBe(false);
    const recorded = await compileFile({
      workspaceRoot: root,
      project: "game",
      file: "bench/move.tl",
      out: "tmp/move.lua",
      options: { commandPrefix: ["sh", "-c", 'echo "$@" > wrapped.txt; exec "$@"', "sh"] },
      projectGraph: graph,
      quiet: true,
    });
    expect(recorded.success).toBe(true);
    expect(readFileSync(join(root, "wrapped.txt"), "utf8")).toContain("--file bench/move.tl --to tmp/move.lua");
  });

  it("checks a file as a spec, with busted's globals, when asked", async () => {
    const root = workspace(files);
    const options = { workspaceRoot: root, project: "game", file: "bench/scenario.tl", out: "tmp/s.lua" };
    const plain = await compileFile({ ...options, projectGraph: graph, quiet: true });
    expect(plain.output).toContain("unknown variable: describe");
    const spec = await compileFile({ ...options, spec: true, projectGraph: graph, quiet: true });
    expect(spec.success).toBe(true);
  });
});

describe("compileOptionsOf", () => {
  it("finds the project's compile target by its executor, or names what is missing", () => {
    expect(compileOptionsOf(graph, "game").root).toBe("apps/game");
    expect(compileOptionsOf(graph, "game", undefined, "bare").options.globals).toEqual([]);
    expect(() => compileOptionsOf(graph, "nope")).toThrow("there is no project named nope");
    expect(() => compileOptionsOf(graph, "docs")).toThrow("docs has no target using @evermind-sh/nx-lua:compile");
    expect(() => compileOptionsOf(graph, "game", "check")).toThrow("game has no target named check");
    expect(() => compileOptionsOf(graph, "game", undefined, "strict")).toThrow(
      "game:compile has no configuration named strict",
    );
  });
});
