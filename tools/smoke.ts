// Installs the packed plugin the way a user would and drives it through Nx in a scratch workspace: `nx g` runs its init
// and library generators, then every inferred target runs for real, coverage included, and the project graph must show
// the dependency a `require` makes. Catches a file missing from the tarball (a Lua script, a schema), a broken
// executors.json or generators.json, and an executor that only works from the source tree.
//
//   node tools/smoke.ts <built package dir>
//
// The package is packed with `npm pack` and unpacked into the scratch workspace's node_modules beside links to this
// workspace's nx and @nx/devkit and its rocks tree (tools/setup.sh). The plugin is named as users name it.
import { strict as assert } from "node:assert";
import { execFileSync, spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const dir = process.argv[2];
if (!dir) throw new Error("usage: node tools/smoke.ts <built package dir>");
const name = (JSON.parse(readFileSync(join(resolve(dir), "package.json"), "utf8")) as { name: string }).name;

const workspace = mkdtempSync(join(tmpdir(), "nx-lua-smoke-"));
const nxManifest = JSON.parse(readFileSync(resolve("node_modules/nx/package.json"), "utf8")) as { bin: { nx: string } };
const nxBin = resolve("node_modules/nx", nxManifest.bin.nx);
const env = { ...process.env, NX_DAEMON: "false", NX_NO_CLOUD: "true", NX_TUI: "false", CI: "true" };

/** Runs nx in the scratch workspace; returns its output, failing with it unless `fails`. */
const nx = (args: string[], fails = false): string => {
  const r = spawnSync(process.execPath, [nxBin, ...args], { cwd: workspace, env, encoding: "utf8" });
  const output = `${r.stdout}${r.stderr}`;
  if ((r.status === 0) === fails) {
    console.error(output);
    throw new Error(`nx ${args.join(" ")} ${fails ? "passed but should fail" : "failed"}`);
  }
  return output;
};
const write = (path: string, text: string): void => {
  mkdirSync(join(workspace, path, ".."), { recursive: true });
  writeFileSync(join(workspace, path), text);
};

try {
  const tarball = execFileSync("npm", ["pack", resolve(dir), "--pack-destination", workspace, "--silent"], {
    encoding: "utf8",
  }).trim();
  const installed = join(workspace, "node_modules", ...name.split("/"));
  mkdirSync(installed, { recursive: true });
  execFileSync("tar", ["-xzf", join(workspace, tarball), "-C", installed, "--strip-components", "1"]);
  mkdirSync(join(workspace, "node_modules", "@nx"), { recursive: true });
  symlinkSync(realpathSync("node_modules/nx"), join(workspace, "node_modules", "nx"), "dir");
  symlinkSync(realpathSync("node_modules/@nx/devkit"), join(workspace, "node_modules", "@nx", "devkit"), "dir");
  symlinkSync(resolve("lua_modules"), join(workspace, "lua_modules"), "dir");
  write("package.json", JSON.stringify({ name: "smoke", private: true }));
  write(
    "nx.json",
    JSON.stringify({
      namedInputs: { default: ["{projectRoot}/**/*"], production: ["default", "!{projectRoot}/spec/**/*"] },
    }),
  );
  writeFileSync(join(workspace, ".gitignore"), "node_modules\n");

  nx(["g", `${name}:init`, "--moduleRoots=libs", "--no-interactive"]);
  nx(["g", `${name}:library`, "libs/greet", "--no-interactive"]);
  nx(["g", `${name}:library`, "util", "--language=lua", "--no-interactive"]);
  // a second library that requires the first: the graph must show it and its specs must reach greet's compiled Lua
  // its compile and load-check run through a commandPrefix that logs what it runs, and its exclusion reasons must name
  // an end-to-end spec that exists
  const logged = ["sh", "-c", 'echo "$1 $(basename "$2")" >> wrapped.log; exec "$@"', "sh"];
  write(
    "libs/hello/project.json",
    JSON.stringify({
      name: "hello",
      projectType: "library",
      targets: {
        compile: { options: { commandPrefix: logged } },
        "load-check": { options: { commandPrefix: logged } },
        test: { options: { coverageReasonCheck: "tools/reason-check.lua" } },
      },
    }),
  );
  write("libs/hello/untested.tl", "return { later = function(): integer return 1 end }\n");
  write("libs/hello/coverage.lua", 'return { exclude = { ["untested.tl"] = "covered by e2e/hello_e2e.tl" } }\n');
  write(
    "tools/reason-check.lua",
    'return function(path, reason)\n\tlocal spec = reason:match("^covered by (%S+)$")\n\tif not spec or not io.open(spec) then\n\t\treturn "names no end-to-end spec that exists"\n\tend\nend\n',
  );
  write(
    "libs/hello/init.tl",
    'local greet = require("greet")\nreturn { world = function(): string return greet.greet("world") end }\n',
  );
  write(
    "libs/hello/spec/hello_spec.tl",
    'local assert = require("luassert")\nlocal hello = require("hello")\ndescribe("hello", function()\n\tit("greets the world", function()\n\t\tassert.equal("Hello, world!", hello.world())\n\tend)\nend)\n',
  );
  // plain Lua inside a Teal project: its spec runs and the module is load-checked where it is, not from the mirror
  write("libs/hello/legacy.lua", "return { answer = function() return 42 end }\n");
  write(
    "libs/hello/spec/legacy_spec.lua",
    'local legacy = require("hello.legacy")\ndescribe("legacy", function()\n\tit("answers", function()\n\t\tassert.equal(42, legacy.answer())\n\tend)\nend)\n',
  );

  const targets = Object.keys((JSON.parse(nx(["show", "project", "hello", "--json"])) as { targets: object }).targets);
  for (const t of ["compile", "lint", "test", "load-check"]) assert.ok(targets.includes(t), `hello has no ${t} target`);
  nx(["graph", "--file=graph.json"]);
  const graph = JSON.parse(readFileSync(join(workspace, "graph.json"), "utf8")) as {
    graph: { dependencies: Record<string, { target: string }[]> };
  };
  assert.deepEqual(
    graph.graph.dependencies["hello"]?.map((d) => d.target),
    ["greet"],
  );

  nx(["run-many", "-t", "compile", "lint", "test", "load-check", "--output-style=stream"]);
  assert.match(nx(["run", "hello:test", "--output-style=stream", "--skip-nx-cache"]), /2 successes/);
  const wrapped = readFileSync(join(workspace, "wrapped.log"), "utf8");
  for (const run of ["luajit compile.lua", "luajit load-check.lua"]) assert.ok(wrapped.includes(run), `no ${run}`);
  assert.match(
    nx(["run", "hello:test:coverage", "--output-style=stream"], true),
    /untested\.tl: names no end-to-end spec that exists/,
  );
  write("e2e/hello_e2e.tl", "");
  assert.match(nx(["run", "hello:test:coverage", "--output-style=stream"]), /100\.00% line coverage/);

  // a file no project owns, compiled through the API as part of hello: greet resolves along hello's module path
  write("bench/greet_bench.tl", 'local greet = require("greet")\nreturn greet.greet("bench")\n');
  const compiled = spawnSync(
    process.execPath,
    [
      "-e",
      `require(${JSON.stringify(name)}).compileFile({ project: "hello", file: "bench/greet_bench.tl", out: "tmp/greet_bench.lua" }).then((r) => process.exit(r.success ? 0 : 1))`,
    ],
    { cwd: workspace, env, encoding: "utf8" },
  );
  assert.equal(compiled.status, 0, `compileFile failed:\n${compiled.stdout}${compiled.stderr}`);
  assert.match(readFileSync(join(workspace, "tmp/greet_bench.lua"), "utf8"), /require\("greet"\)/);
  assert.match(nx(["run", "util:test:coverage", "--output-style=stream"]), /100\.00% line coverage/);

  // the failures the targets exist to catch
  write("libs/greet/bad.tl", "local n: integer = 'one'\nreturn n\n");
  assert.match(nx(["run", "greet:compile", "--output-style=stream"], true), /bad\.tl:1:20: in local declaration/);
  rmSync(join(workspace, "libs/greet/bad.tl"));
  write(
    "util/big.lua",
    `local function f()\n${Array.from({ length: 201 }, (_, i) => `local v${i} = ${i}`).join("\n")}\nend\nreturn f\n`,
  );
  assert.match(nx(["run", "util:load-check", "--output-style=stream"], true), /big\.lua: does not load/);
  renameSync(join(workspace, "util/big.lua"), join(workspace, "libs/hello/big.lua"));
  assert.match(nx(["run", "hello:load-check", "--output-style=stream"], true), /hello\/big\.lua: does not load/);
  console.log(`smoke: ${tarball} installs, generates, compiles, tests with coverage, loads and builds the graph`);
} finally {
  rmSync(workspace, { recursive: true, force: true });
}
