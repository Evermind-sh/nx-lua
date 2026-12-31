// Compiles one Teal file as if it belonged to a project: for a file no project owns (a scenario spec, a benchmark) that
// must resolve modules exactly as that project's compile does. It reads the project's compile target from the project
// graph (target defaults and the chosen configuration applied) and builds compile.lua's arguments with the executor's
// own resolutionArgs, so the module path, type roots, globals and code generation options can't drift from it.
import {
  createProjectGraphAsync,
  workspaceRoot as nxWorkspaceRoot,
  type ProjectGraph,
  type TargetConfiguration,
} from "@nx/devkit";
import { isAbsolute, relative } from "node:path";
import { luaEnv, packageFile, prefixed, run } from "../../utils/lua";
import { resolutionArgs } from "./executor";
import type { CompileExecutorSchema } from "./schema";

const COMPILE_EXECUTOR = "@evermind-sh/nx-lua:compile";

export interface CompileFileOptions {
  /** The project whose compile the file is checked as part of, by name. */
  project: string;
  /** The Teal file to compile, relative to the workspace root (or absolute). */
  file: string;
  /** Where its Lua goes, relative to the workspace root (or absolute). */
  out: string;
  /** The workspace root. Default: the one Nx finds from the current directory. */
  workspaceRoot?: string;
  /** The project's compile target. Default: its target that uses `@evermind-sh/nx-lua:compile`. */
  target?: string;
  /** A configuration of that target whose options apply. Default: the target's `defaultConfiguration`, if any. */
  configuration?: string;
  /** Check the file as a spec, with busted's globals, even though it is outside the project's spec folder. */
  spec?: boolean;
  /** Options that override the target's (`globals`, `commandPrefix`, ...). */
  options?: Partial<CompileExecutorSchema>;
  /** The project graph to read the target from. Default: `createProjectGraphAsync()`. */
  projectGraph?: ProjectGraph;
  /** Don't echo tl's output to the terminal; it is still returned. */
  quiet?: boolean;
}

export interface CompileFileResult {
  /** Whether the file type-checked (warnings are errors) and its Lua was written. */
  success: boolean;
  /** What compile.lua printed: the errors on failure. */
  output: string;
}

/** The options of a project's compile target, with a configuration's applied. */
export const compileOptionsOf = (
  graph: ProjectGraph,
  project: string,
  target?: string,
  configuration?: string,
): { root: string; options: CompileExecutorSchema } => {
  const node = graph.nodes[project];
  if (!node) throw new Error(`nx-lua: there is no project named ${project}`);
  const targets: Record<string, TargetConfiguration> = node.data.targets ?? {};
  const name = target ?? Object.keys(targets).find((t) => targets[t]?.executor === COMPILE_EXECUTOR);
  const config = name === undefined ? undefined : targets[name];
  if (!config)
    throw new Error(
      target === undefined
        ? `nx-lua: ${project} has no target using ${COMPILE_EXECUTOR} (does it have Teal sources?)`
        : `nx-lua: ${project} has no target named ${target}`,
    );
  const chosen = configuration ?? config.defaultConfiguration;
  const configured = chosen === undefined ? undefined : config.configurations?.[chosen];
  if (configuration !== undefined && !configured)
    throw new Error(`nx-lua: ${project}:${name} has no configuration named ${chosen}`);
  return {
    root: node.data.root,
    options: { ...(config.options as CompileExecutorSchema), ...(configured as CompileExecutorSchema | undefined) },
  };
};

/**
 * Type-checks one Teal file and writes its Lua, resolving modules, type roots and globals exactly as `project`'s
 * compile target does. Resolves with `success: false` (and the errors in `output`) when the file doesn't check.
 */
export const compileFile = async (o: CompileFileOptions): Promise<CompileFileResult> => {
  const workspaceRoot = o.workspaceRoot ?? nxWorkspaceRoot;
  const graph = o.projectGraph ?? (await createProjectGraphAsync());
  const { root, options: targetOptions } = compileOptionsOf(graph, o.project, o.target, o.configuration);
  const options: CompileExecutorSchema = { ...targetOptions, ...o.options };
  const fromRoot = (p: string): string => {
    if (!isAbsolute(p)) return p;
    const r = relative(workspaceRoot, p);
    return r.startsWith("..") || isAbsolute(r) ? p : r;
  };
  const file = fromRoot(o.file);
  const args = [
    packageFile("lua", "compile.lua"),
    ...resolutionArgs(options, { name: o.project, root }),
    ...(o.spec ? ["--spec", file] : []),
    "--file",
    file,
    "--to",
    fromRoot(o.out),
  ];
  const result = await run(...prefixed(options.commandPrefix, options.lua ?? "luajit", args), {
    cwd: workspaceRoot,
    env: luaEnv(workspaceRoot, options),
    quiet: o.quiet ?? false,
  });
  return { success: result.code === 0, output: result.output };
};
