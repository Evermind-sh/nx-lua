// Loads every Lua file of a project with the interpreter's own `loadfile`, which compiles without running, through
// lua/load-check.lua: for a Teal project, its compiled mirror and any plain Lua among its sources. tl checks types, not the interpreter's parser, so code past one of its limits (LuaJIT allows 60
// upvalues and 200 locals per function) passes the type check and fails only when it is loaded; this fails first.
import type { PromiseExecutor } from "@nx/devkit";
import { relative } from "node:path";
import { diskTree, filesUnder, isLua, nestedRoots } from "../../utils/files";
import { allRoots, packageFile, paths, prefixed, projectOf, rel, run } from "../../utils/lua";
import type { LoadCheckExecutorSchema } from "./schema";

/** The problems in load-check.lua's report: one `<path>\t<error>` line per file that failed to load. */
export const parseReport = (report: string): string[] =>
  report
    .split("\n")
    .filter((line) => line.includes("\t"))
    .map((line) => {
      const [path = "", error = ""] = line.split("\t");
      return `${path}: does not load: ${error}`;
    });

const runExecutor: PromiseExecutor<LoadCheckExecutorSchema> = async (options, context) => {
  const project = projectOf(context);
  const dir = paths([options.dir ?? project.root], project)[0] ?? project.root;
  // a nested project's files are its own; in a compiled mirror they sit under the same relative path
  const nested = nestedRoots(project.root, allRoots(context)).map((n) =>
    options.compiled ? rel(dir, relative(project.root, n)) : n,
  );
  const skip = new Set([...nested, ...paths(options.exclude, project).map((e) => rel(dir, e))]);
  const tree = diskTree(context.root);
  // a Teal project's own plain Lua is not in the compiled mirror: check it where it is
  const sources = options.compiled
    ? filesUnder(tree, project.root, isLua, new Set(nestedRoots(project.root, allRoots(context))))
    : [];
  const files = [...new Set([...filesUnder(tree, dir, isLua, skip), ...sources])];
  if (files.length === 0) {
    console.log(`${project.name}: no Lua files under ${dir}`);
    return { success: true };
  }
  const result = await run(
    ...prefixed(options.commandPrefix, options.lua ?? "luajit", [packageFile("lua", "load-check.lua")]),
    {
      cwd: context.root,
      input: files.join("\n") + "\n",
      quiet: true,
    },
  );
  if (result.code !== 0) {
    console.error(result.output);
    return { success: false };
  }
  const problems = parseReport(result.output);
  for (const p of problems) console.error(p);
  console.log(
    problems.length === 0
      ? `${project.name}: ${files.length} Lua files load`
      : `${project.name}: ${problems.length} of ${files.length} Lua files do not load`,
  );
  return { success: problems.length === 0 };
};

export default runExecutor;
