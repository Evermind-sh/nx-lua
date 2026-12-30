// lua/compile.lua on scratch projects, with the real tl from this checkout's rocks tree (tools/setup.sh). What it
// reports when a module is checked once per environment and reused by every file that requires it: warnings are errors,
// so a module first checked as another file's dependency must still report its own when its turn as the main file
// comes, and the specs' environment, which starts from what the sources' checked cleanly, must report exactly what a
// fresh one would.
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { tlPath } from "../src/executors/compile/executor";
import { luaEnv, packageFile } from "../src/utils/lua";

const repo = resolve(__dirname, "../../..");
const lua = process.env["NX_LUA_LUA"] ?? "luajit";
let scratch: string | undefined;
afterEach(() => {
  if (scratch) rmSync(scratch, { recursive: true, force: true });
  scratch = undefined;
});

const workspace = (files: Record<string, string>): string => {
  scratch = mkdtempSync(join(tmpdir(), "nx-lua-compile-"));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(scratch, dirname(path)), { recursive: true });
    writeFileSync(join(scratch, path), text);
  }
  return scratch;
};

/** compile.lua over `files` as the project at `root`, resolving modules from it, libs/ and the workspace root. */
const compile = (cwd: string, root: string, files: string[], extra: string[] = []) => {
  const result = spawnSync(
    lua,
    [
      packageFile("lua", "compile.lua"),
      "--path",
      tlPath([root, "libs", ".", packageFile("types")]),
      "--spec",
      `${root}/spec/`,
      ...extra,
    ],
    { cwd, env: luaEnv(repo, {}), input: files.join("\n") + "\n", encoding: "utf8" },
  );
  return { ok: result.status === 0, lines: (result.stdout + result.stderr).trim().split("\n") };
};

describe("compile.lua", () => {
  // `a` and `b` require `zdep/m`, which sorts last, so it is checked as their dependency before its own turn
  const files: Record<string, string> = {
    "libs/scratch/a.tl": 'local m = require("scratch.zdep.m")\nreturn { s = m.f(1) }\n',
    "libs/scratch/b.tl": 'local m = require("scratch.zdep.m")\nreturn { t = m.f(2) }\n',
    "libs/scratch/zdep/m.tl": [
      "local record M",
      "end",
      "local unused = 1",
      "function M.f(n: integer): string",
      "   return n",
      "end",
      "return M",
      "",
    ].join("\n"),
    "libs/scratch/spec/a_spec.tl": 'local a = require("scratch.a")\nlocal bad: integer = a.s\n',
  };
  const list = Object.keys(files).sort();

  it("reports a module's own errors and warnings once, even when it was checked first as a dependency", () => {
    const cwd = workspace(files);
    const { ok, lines } = compile(cwd, "libs/scratch", list, ["--check"]);
    expect(ok).toBe(false);
    expect(lines).toEqual([
      "libs/scratch/spec/a_spec.tl:2:23: in local declaration: bad: got string, expected integer",
      "libs/scratch/spec/a_spec.tl:2:7: unused variable bad: integer",
      "libs/scratch/zdep/m.tl:5:11: in return value: got integer, expected string",
      "libs/scratch/zdep/m.tl:3:7: unused variable unused: integer",
      "2 of 4 Teal files failed",
    ]);
  });

  it("writes the same Lua for a file whether or not another file required it first", () => {
    const fixed = { ...files };
    fixed["libs/scratch/zdep/m.tl"] = (files["libs/scratch/zdep/m.tl"] ?? "")
      .replace("local unused = 1\n", "")
      .replace("return n", "return tostring(n)");
    fixed["libs/scratch/spec/a_spec.tl"] = 'local a = require("scratch.a")\nlocal s: string = a.s\nreturn s\n';
    const cwd = workspace(fixed);
    const all = compile(cwd, "libs/scratch", list, ["--out", "out"]);
    expect(all).toMatchObject({ ok: true, lines: ["4 Teal files compiled"] });
    const alone = compile(cwd, "libs/scratch", [], ["--file", "libs/scratch/zdep/m.tl", "--to", "one/m.lua"]);
    expect(alone.ok).toBe(true);
    expect(readFileSync(join(cwd, "out/libs/scratch/zdep/m.lua"), "utf8")).toBe(
      readFileSync(join(cwd, "one/m.lua"), "utf8"),
    );
  });

  // a source file that uses a busted global fails, while a spec that requires it gets it checked with the busted
  // globals, as a fresh spec environment would: the spec then sees `run`'s real type and reports its own error
  it("checks a source module that failed again for the specs, with busted's globals", () => {
    const cwd = workspace({
      "libs/scratch/b.tl": "return { run = describe }\n",
      "libs/scratch/spec/b_spec.tl": 'local b = require("scratch.b")\nlocal n: integer = b.run\nreturn n\n',
    });
    const { ok, lines } = compile(
      cwd,
      "libs/scratch",
      ["libs/scratch/b.tl", "libs/scratch/spec/b_spec.tl"],
      ["--check"],
    );
    expect(ok).toBe(false);
    expect(lines).toEqual([
      "libs/scratch/b.tl:1:16: unknown variable: describe",
      "libs/scratch/spec/b_spec.tl:2:21: in local declaration: n: got function(string, function()), expected integer",
      "2 of 2 Teal files failed",
    ]);
  });

  // cyc.p and cyc.q require each other's types, so the one checked second sees the first as a placeholder and fails.
  // The sources reach the cycle through p and the spec through q: the spec must see q checked first, as it would in a
  // fresh environment, so that its own error about q's type is still reported.
  it("checks a module in a require cycle again for the specs, entering the cycle where they do", () => {
    const cwd = workspace({
      "libs/cyc/p.tl": [
        'local type q = require("cyc.q")',
        "local record P",
        "   record Thing",
        "      n: integer",
        "   end",
        "end",
        "function P.has(b: q): boolean",
        "   return b ~= nil",
        "end",
        "return P",
        "",
      ].join("\n"),
      "libs/cyc/q.tl": [
        'local type p = require("cyc.p")',
        "local record Q",
        "end",
        "function Q.box(n: integer): p.Thing",
        "   return { n = n }",
        "end",
        "return Q",
        "",
      ].join("\n"),
      "libs/scratch/a.tl": 'local type p = require("cyc.p")\nlocal x: p.Thing = { n = 1 }\nreturn x\n',
      "libs/scratch/spec/q_spec.tl": 'local q = require("cyc.q")\nlocal s: string = q.box(1).n\nreturn s\n',
    });
    const { ok, lines } = compile(
      cwd,
      "libs/scratch",
      ["libs/scratch/a.tl", "libs/scratch/spec/q_spec.tl"],
      ["--check"],
    );
    expect(ok).toBe(false);
    expect(lines).toEqual([
      "libs/scratch/spec/q_spec.tl:2:27: in local declaration: s: got integer, expected string",
      "1 of 2 Teal files failed",
    ]);
  });

  it("lets a spec redeclare assert as luassert, and passes predefined globals and hooks", () => {
    const cwd = workspace({
      "types/engine.d.tl": "global record engine\n   version: string\nend\n",
      "app/main.tl": "local v: string = engine.version\nreturn v\n",
      "app/spec/main_spec.tl": [
        'local assert = require("luassert")',
        'describe("main", function()',
        '   it("runs", function() assert.equal(1, 1) end)',
        "end)",
        "",
      ].join("\n"),
      "hook.lua": [
        "local seen = {}",
        "return {",
        "   module = function(file) seen[#seen + 1] = file end,",
        '   done = function(write) write("out/seen.txt", table.concat(seen, "\\n")) end,',
        "}",
        "",
      ].join("\n"),
    });
    const result = spawnSync(
      lua,
      [
        packageFile("lua", "compile.lua"),
        "--path",
        tlPath(["types", "app", ".", packageFile("types")]),
        "--spec",
        "app/spec/",
        "--global",
        "engine",
        "--hook",
        "hook.lua",
        "--out",
        "out",
      ],
      { cwd, env: luaEnv(repo, {}), input: "app/main.tl\napp/spec/main_spec.tl\n", encoding: "utf8" },
    );
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    expect(readFileSync(join(cwd, "out/seen.txt"), "utf8")).toBe("app/main.tl\napp/spec/main_spec.tl");
    expect(readFileSync(join(cwd, "out/app/main.lua"), "utf8")).toContain("engine.version");
  });
});
