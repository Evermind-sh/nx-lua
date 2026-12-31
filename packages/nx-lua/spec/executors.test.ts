// The compile and load-check executors on scratch workspaces, with the real tl: running the interpreter through a
// commandPrefix, and what compile hooks are told about the run.
import type { ExecutorContext } from "@nx/devkit";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import compile from "../src/executors/compile/executor";
import loadCheck from "../src/executors/load-check/executor";
import { prefixed } from "../src/utils/lua";

const rocksTree = resolve(__dirname, "../../../lua_modules");
const lua = process.env["NX_LUA_LUA"] ?? "luajit";
let scratch: string | undefined;
afterEach(() => {
  if (scratch) rmSync(scratch, { recursive: true, force: true });
  scratch = undefined;
  vi.restoreAllMocks();
});

const workspace = (files: Record<string, string>): string => {
  scratch = mkdtempSync(join(tmpdir(), "nx-lua-executors-"));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(scratch, dirname(path)), { recursive: true });
    writeFileSync(join(scratch, path), text);
  }
  return scratch;
};

/** An executor context for project `app` at `app/` in the workspace at `root`. */
const contextFor = (root: string): ExecutorContext =>
  ({
    root,
    cwd: root,
    isVerbose: false,
    projectName: "app",
    projectsConfigurations: { version: 2, projects: { app: { root: "app" } } },
    nxJsonConfiguration: {},
    projectGraph: { nodes: {}, dependencies: {} },
  }) as unknown as ExecutorContext;

/** A commandPrefix that records the command it was given in `wrapped.txt`, then runs it. */
const recorder = ["sh", "-c", 'echo "$@" > wrapped.txt; exec "$@"', "sh"];

const quiet = (): void => {
  vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  vi.spyOn(process.stderr, "write").mockImplementation(() => true);
  vi.spyOn(console, "log").mockImplementation(() => {});
};

describe("prefixed", () => {
  it("puts the prefix in front of the command, or runs the command alone without one", () => {
    expect(prefixed(["luajit", "tools/heavy/run.lua"], "luajit", ["compile.lua", "--check"])).toEqual([
      "luajit",
      ["tools/heavy/run.lua", "luajit", "compile.lua", "--check"],
    ]);
    expect(prefixed(undefined, "luajit", ["a.lua"])).toEqual(["luajit", ["a.lua"]]);
    expect(prefixed([], "luajit", ["a.lua"])).toEqual(["luajit", ["a.lua"]]);
  });
});

describe("compile executor", () => {
  it("runs the interpreter through commandPrefix", async () => {
    const root = workspace({ "app/main.tl": "return 1\n" });
    quiet();
    const result = await compile({ lua, rocksTree, commandPrefix: recorder }, contextFor(root));
    expect(result.success).toBe(true);
    expect(readFileSync(join(root, "wrapped.txt"), "utf8")).toMatch(new RegExp(`^${lua} \\S+/lua/compile\\.lua `));
    expect(readFileSync(join(root, "dist/lua/app/main.lua"), "utf8")).toContain("return 1");
  });

  it("tells hooks the out dir, project root and name, and whether it only checks", async () => {
    const root = workspace({
      "app/main.tl": "return 1\n",
      "hook.lua": [
        "local seen = {}",
        "return {",
        "   module = function(file, _, context) seen[#seen + 1] = file .. '>' .. context.out_dir end,",
        "   done = function(write, check_only, c)",
        "      seen[#seen + 1] = table.concat({ c.project_root, c.project_name, tostring(check_only), tostring(c.check_only) }, ' ')",
        "      write(c.out_dir .. '/' .. c.project_root .. '/seen.txt', table.concat(seen, '\\n'))",
        "   end,",
        "}",
        "",
      ].join("\n"),
    });
    quiet();
    expect((await compile({ lua, rocksTree, outDir: "out", hooks: ["hook.lua"] }, contextFor(root))).success).toBe(
      true,
    );
    expect(readFileSync(join(root, "out/app/seen.txt"), "utf8")).toBe("app/main.tl>out\napp app false false");
    // under check the hook still learns where the Lua would go
    expect(
      (await compile({ lua, rocksTree, outDir: "out", hooks: ["hook.lua"], check: true }, contextFor(root))).success,
    ).toBe(true);
    expect(readFileSync(join(root, "out/app/seen.txt"), "utf8")).toBe("app/main.tl>out\napp app true true");
  });
});

describe("load-check executor", () => {
  it("runs the interpreter through commandPrefix", async () => {
    const root = workspace({ "app/main.lua": "return 1\n" });
    quiet();
    const result = await loadCheck({ lua, commandPrefix: recorder }, contextFor(root));
    expect(result.success).toBe(true);
    expect(readFileSync(join(root, "wrapped.txt"), "utf8")).toMatch(new RegExp(`^${lua} \\S+/lua/load-check\\.lua`));
  });
});
