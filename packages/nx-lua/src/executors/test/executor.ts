// Runs a project's busted specs. For a Teal project they run from the compiled Lua in <outDir>, along with any plain
// `_spec.lua` among its sources; for a Lua project, from its sources. Modules resolve along the project's module path, at each folder the compiled Lua first, then the source,
// then any extra folders.
//
// With `coverage` (the `coverage` configuration), each spec file runs in its own busted process under LuaCov, as many
// at once as there are cores (LuaCov's line hook stops LuaJIT compiling, so a project's specs run much slower under it
// than without), each writing its own stats. lua/coverage-check.lua then merges them, reports and applies the threshold.
import type { PromiseExecutor } from "@nx/devkit";
import { mkdirSync, rmSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import { diskTree, filesUnder, nestedRoots } from "../../utils/files";
import { allRoots, luaEnv, packageFile, paths, projectOf, rel, run } from "../../utils/lua";
import type { TestExecutorSchema } from "./schema";

/** busted's `--lpath`: `?.lua` and `?/init.lua` in each folder. */
export const lpath = (dirs: readonly string[]): string =>
  dirs.flatMap((d) => (d === "." ? ["./?.lua", "./?/init.lua"] : [`${d}/?.lua`, `${d}/?/init.lua`])).join(";");

/** The folders specs resolve modules from: for each module path folder, its compiled mirror (if any) then itself. */
export const specLuaDirs = (
  modulePaths: readonly string[],
  outDir: string | undefined,
  extra: readonly string[],
): string[] => [
  ...new Set([...modulePaths.flatMap((d) => (outDir === undefined ? [d] : [rel(outDir, d), d])), ...extra]),
];

/** A Lua pattern matching `s` literally. */
const escape = (s: string): string => s.replace(/[\^$()%.[\]*+\-?]/g, "%$&");

const runExecutor: PromiseExecutor<TestExecutorSchema> = async (options, context) => {
  const project = projectOf(context);
  const root = project.root;
  const compiled = options.compiled ?? false;
  const outDir = paths([options.outDir ?? "dist/lua"], project)[0] ?? "dist/lua";
  const mirror = compiled ? rel(outDir, root) : root;
  const specDir = rel(mirror, options.specDir ?? "spec");
  const modulePaths = paths(options.modulePaths ?? [root, "."], project);
  const dirs = specLuaDirs(modulePaths, compiled ? outDir : undefined, paths(options.luaPaths, project));
  const tree = options.rocksTree ?? "lua_modules";
  const busted = options.busted ?? `${tree}/bin/busted`;
  const helpers = paths(options.helpers, project);
  // the command and its arguments up to the spec path: a wrapper (commandPrefix) if any, then busted
  const [command = busted, ...base] = [
    ...(options.commandPrefix ?? []),
    busted,
    `--lpath=${lpath(dirs)}`,
    ...(options.cpath?.length ? [`--cpath=${paths(options.cpath, project).join(";")}`] : []),
    ...(options.seed === undefined ? [] : [`--seed=${options.seed}`]),
    `--helper=${packageFile("lua", "busted-helper.lua")}`,
  ];
  const env = (extra: Record<string, string>): NodeJS.ProcessEnv =>
    luaEnv(context.root, options, { NX_LUA_HELPERS: helpers.join("\n"), ...extra });

  const isSpecFile = (p: string): boolean => p.endsWith("_spec.lua");
  const sourceSpecDir = rel(root, options.specDir ?? "spec");
  const specs = [
    ...filesUnder(diskTree(context.root), specDir, isSpecFile, new Set()),
    // a Teal project's plain Lua specs are not compiled into the mirror: run them where they are
    ...(compiled ? filesUnder(diskTree(context.root), sourceSpecDir, isSpecFile, new Set()) : []),
  ];
  if (specs.length === 0) {
    console.error(`${project.name}: no *_spec.lua files under ${specDir}`);
    return { success: false };
  }

  if (!options.coverage) {
    const specDirs = [specDir, ...(compiled ? [sourceSpecDir] : [])].filter((d) =>
      specs.some((s) => s.startsWith(`${d}/`)),
    );
    const result = await run(command, [...base, ...specDirs], { cwd: context.root, env: env({}) });
    return { success: result.code === 0 };
  }

  const out = paths([options.coverageDir ?? "{workspaceRoot}/coverage/{projectRoot}"], project)[0] ?? "coverage";
  rmSync(join(context.root, out), { recursive: true, force: true });
  mkdirSync(join(context.root, out), { recursive: true });
  const nested = nestedRoots(root, allRoots(context));
  const excludeDirs = [...nested, rel(root, options.specDir ?? "spec")];
  const counted = `^${escape(mirror === "." ? "" : `${mirror}/`)}`;
  const coverageEnv = (stats: string): NodeJS.ProcessEnv =>
    env({
      NX_LUA_COVERAGE_STATS: stats,
      NX_LUA_COVERAGE_INCLUDE: counted,
      NX_LUA_COVERAGE_EXCLUDE: excludeDirs.map((d) => `^${escape(`${compiled ? rel(outDir, d) : d}/`)}`).join("\n"),
    });

  const shards = specs.map((spec, n) => ({ spec, stats: `${out}/luacov.stats.${n + 1}.out` }));
  const workers = Math.max(1, Math.min(options.parallel ?? availableParallelism(), shards.length));
  let next = 0;
  let failed = false;
  let passed = 0;
  const worker = async (): Promise<void> => {
    while (!failed && next < shards.length) {
      const shard = shards[next++];
      if (!shard) break;
      const result = await run(command, [...base, shard.spec], {
        cwd: context.root,
        env: coverageEnv(shard.stats),
        quiet: true,
      });
      if (result.code !== 0) {
        failed = true;
        console.error(`FAILED: ${shard.spec}\n${result.output}`);
      } else passed++;
    }
  };
  await Promise.all(Array.from({ length: workers }, worker));
  if (failed) return { success: false };
  console.log(`${project.name}: ${passed} spec files passed under LuaCov`);

  const check = await run(
    options.lua ?? "luajit",
    [
      packageFile("lua", "coverage-check.lua"),
      "--root",
      root,
      "--prefix",
      mirror,
      "--out",
      out,
      ...(compiled ? ["--teal"] : []),
      "--threshold",
      String(options.coverageThreshold ?? 0),
      ...excludeDirs.flatMap((d) => ["--exclude-dir", d]),
      ...paths(options.coverageReasonCheck === undefined ? [] : [options.coverageReasonCheck], project).flatMap((f) => [
        "--reason-check",
        f,
      ]),
      ...shards.flatMap((s) => ["--stats", s.stats]),
    ],
    { cwd: context.root, env: luaEnv(context.root, options) },
  );
  return { success: check.code === 0 };
};

export default runExecutor;
