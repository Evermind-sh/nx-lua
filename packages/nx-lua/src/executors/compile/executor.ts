// Type-checks a project's Teal and writes its Lua to <outDir>/<same path>.lua, with lua/compile.lua.
//
// The executor works out what the script needs: the project's Teal files (minus nested projects' and skipped folders),
// tl's module path (the type roots, the project's module path, then this package's declarations for busted, luassert,
// bit and ffi) and the spec folder. Before writing, it clears the project's previous output, leaving nested projects'.
import type { PromiseExecutor } from "@nx/devkit";
import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { diskTree, filesUnder, isInside, isLua, isTeal, nestedRoots } from "../../utils/files";
import { allRoots, luaEnv, packageFile, paths, prefixed, projectOf, rel, run } from "../../utils/lua";
import type { CompileExecutorSchema } from "./schema";

/** tl's module path for these folders: `?.lua` and `?/init.lua` in each (tl tries `.tl` and `.d.tl` for each). */
export const tlPath = (dirs: readonly string[]): string =>
  dirs.flatMap((d) => (d === "." ? ["./?.lua", "./?/init.lua"] : [`${d}/?.lua`, `${d}/?/init.lua`])).join(";");

/**
 * compile.lua's arguments for how a project's modules resolve and its Lua is written, shared by the executor and
 * compileFile: tl's module path (the type roots, the project's module path, then this package's declarations), the
 * spec folder, the code generation target and the global environments.
 */
export const resolutionArgs = (options: CompileExecutorSchema, project: { name: string; root: string }): string[] => {
  const modulePaths = paths(options.modulePaths ?? [project.root, "."], project);
  const typeRoots = paths(options.typeRoots ?? ["types"], project);
  return [
    "--path",
    tlPath([...typeRoots, ...modulePaths, packageFile("types")]),
    "--spec",
    `${rel(project.root, options.specDir ?? "spec")}/`,
    "--target",
    options.genTarget ?? "5.1",
    "--compat",
    options.genCompat ?? "off",
    ...(options.globals ?? []).flatMap((g) => ["--global", g]),
  ];
};

/** Where a project's compile writes its Lua, relative to the workspace root. */
export const outDirOf = (options: CompileExecutorSchema, project: { name: string; root: string }): string =>
  paths([options.outDir ?? "dist/lua"], project)[0] ?? "dist/lua";

const runExecutor: PromiseExecutor<CompileExecutorSchema> = async (options, context) => {
  const project = projectOf(context);
  const root = project.root;
  const tree = diskTree(context.root);
  const outDir = outDirOf(options, project);
  const skipped = new Set([
    ...nestedRoots(root, allRoots(context)),
    ...paths(options.skip, project).map((s) => rel(root, s)),
    outDir,
  ]);
  const scope = options.only ? rel(root, options.only) : root;
  const files = filesUnder(tree, scope, isTeal, skipped);
  if (files.length === 0) {
    console.log(`${project.name}: no Teal files to compile`);
    return { success: true };
  }
  if (!options.check) clearOutput(context.root, outDir, scope, skipped);

  const args = [
    packageFile("lua", "compile.lua"),
    ...resolutionArgs(options, project),
    ...paths(options.hooks, project).flatMap((h) => ["--hook", h]),
    "--project-root",
    root,
    "--project-name",
    project.name,
    "--out",
    outDir,
    ...(options.check ? ["--check"] : []),
  ];
  const result = await run(...prefixed(options.commandPrefix, options.lua ?? "luajit", args), {
    cwd: context.root,
    env: luaEnv(context.root, options),
    input: files.join("\n") + "\n",
  });
  return { success: result.code === 0 };
};

/** Removes the Lua a previous compile of `scope` wrote, except under `skipped` folders (other projects' output). */
const clearOutput = (workspace: string, outDir: string, scope: string, skipped: ReadonlySet<string>): void => {
  const mirror = rel(outDir, scope);
  if (!existsSync(join(workspace, mirror))) return;
  const theirs = [...skipped].map((s) => rel(outDir, s));
  for (const file of filesUnder(diskTree(workspace), mirror, isLua, new Set(theirs)))
    if (!theirs.some((t) => isInside(file, t))) rmSync(join(workspace, file));
};

export default runExecutor;
