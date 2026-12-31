// lua/coverage-check.lua on a scratch Teal project, with a hand-written LuaCov shard: the coverage.lua exclusions and
// the --reason-check that validates their reasons.
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { luaEnv, packageFile } from "../src/utils/lua";

const repo = resolve(__dirname, "../../..");
const lua = process.env["NX_LUA_LUA"] ?? "luajit";
let scratch: string | undefined;
afterEach(() => {
  if (scratch) rmSync(scratch, { recursive: true, force: true });
  scratch = undefined;
});

const workspace = (files: Record<string, string>): string => {
  scratch = mkdtempSync(join(tmpdir(), "nx-lua-coverage-"));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(scratch, dirname(path)), { recursive: true });
    writeFileSync(join(scratch, path), text);
  }
  return scratch;
};

/** The project `app`, compiled to out/app; its specs ran a.lua's one line. main and views/ are excluded. */
const project = (reasons: { main: string; views: string }): Record<string, string> => ({
  "app/a.tl": "return 1\n",
  "app/main.tl": "return 2\n",
  "app/views/v.tl": "return 3\n",
  "out/app/a.lua": "return 1\n",
  "out/app/main.lua": "return 2\n",
  "out/app/views/v.lua": "return 3\n",
  "app/coverage.lua": `return { exclude = { ["main.tl"] = ${JSON.stringify(reasons.main)}, ["views/"] = ${JSON.stringify(reasons.views)} } }\n`,
  "e2e/main_e2e.tl": "",
  "shard.out": "1:out/app/a.lua\n1 \n",
  "cov/.keep": "", // the test executor makes the --out folder
  // the workspace's convention: a reason names the end-to-end spec covering the file, which must exist
  "check.lua": [
    "return function(path, reason, root)",
    '   assert(root == "app", "wrong project root " .. root)',
    '   local spec = reason:match("^covered by (%S+)$")',
    '   if not spec then return "the reason must name the end-to-end spec that covers it" end',
    "   local f = io.open(spec)",
    '   if not f then return spec .. " does not exist" end',
    "   f:close()",
    "end",
    "",
  ].join("\n"),
});

const check = (cwd: string, extra: string[]) => {
  const result = spawnSync(
    lua,
    [
      packageFile("lua", "coverage-check.lua"),
      ...["--root", "app", "--prefix", "out/app", "--out", "cov", "--teal", "--threshold", "100"],
      ...extra,
      ...["--stats", "shard.out"],
    ],
    { cwd, env: luaEnv(repo, {}), encoding: "utf8" },
  );
  return { ok: result.status === 0, stdout: result.stdout.trim(), stderr: result.stderr.trim() };
};

describe("coverage-check.lua --reason-check", () => {
  it("fails, listing every rejected reason, before counting coverage", () => {
    const cwd = workspace(project({ main: "covered by e2e/main_e2e.tl", views: "covered by e2e/v.tl" }));
    const result = check(cwd, ["--reason-check", "check.lua"]);
    expect(result).toEqual({
      ok: false,
      stdout: "",
      stderr: ["app/coverage.lua: views/: e2e/v.tl does not exist", "app: 1 of 2 exclusion reasons rejected"].join(
        "\n",
      ),
    });
  });

  it("reports a check that throws, and a reason it can't read", () => {
    const cwd = workspace(project({ main: "entry point", views: "covered by e2e/main_e2e.tl" }));
    writeFileSync(join(cwd, "throws.lua"), 'return function() error("boom", 0) end\n');
    expect(check(cwd, ["--reason-check", "check.lua"]).stderr).toBe(
      [
        "app/coverage.lua: main.tl: the reason must name the end-to-end spec that covers it",
        "app: 1 of 2 exclusion reasons rejected",
      ].join("\n"),
    );
    expect(check(cwd, ["--reason-check", "throws.lua"]).stderr).toBe(
      [
        "app/coverage.lua: main.tl: throws.lua failed: boom",
        "app/coverage.lua: views/: throws.lua failed: boom",
        "app: 2 of 2 exclusion reasons rejected",
      ].join("\n"),
    );
  });

  it("counts coverage as before when every reason passes, and without a check", () => {
    const cwd = workspace(project({ main: "covered by e2e/main_e2e.tl", views: "covered by e2e/main_e2e.tl" }));
    const passing = check(cwd, ["--reason-check", "check.lua"]);
    expect(passing).toMatchObject({ ok: true, stdout: "app: 100.00% line coverage (1 of 1 lines, 1 files)" });
    writeFileSync(join(cwd, "app/coverage.lua"), 'return { exclude = { ["main.tl"] = "anything" } }\n');
    // without a check any reason goes, and views/v.tl is counted again, unrun
    expect(check(cwd, [])).toMatchObject({
      ok: false,
      stderr: expect.stringContaining("app/views/v.tl: 1 of 1 lines missed"),
    });
  });
});
