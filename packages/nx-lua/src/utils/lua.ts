// What the executors share: where the package's own Lua scripts and declarations are, the environment that lets a Lua
// process find the workspace's rocks, and running a process with its output passed through.
import type { ExecutorContext } from "@nx/devkit";
import { spawn } from "node:child_process";
import { join, resolve } from "node:path";
import { interpolate } from "../graph/resolve";

/** A file of this package (`lua/compile.lua`, `types`), from its root; the same in the source tree and when built. */
export const packageFile = (...parts: string[]): string => resolve(__dirname, "..", "..", ...parts);

/** The options every executor takes from the plugin's. */
export interface LuaOptions {
  lua?: string;
  /** A command to run the interpreter through, such as a resource limiter. */
  commandPrefix?: string[];
  luaVersion?: string;
  rocksTree?: string;
}

/**
 * The environment for a Lua process that finds the rocks in `rocksTree` (tl, busted, luacov) before any installed
 * elsewhere. `;;` keeps Lua's default path after them.
 */
export const luaEnv = (workspaceRoot: string, o: LuaOptions, extra: Record<string, string> = {}): NodeJS.ProcessEnv => {
  const tree = resolve(workspaceRoot, o.rocksTree ?? "lua_modules");
  const v = o.luaVersion ?? "5.1";
  return {
    ...process.env,
    LUA_PATH: `${tree}/share/lua/${v}/?.lua;${tree}/share/lua/${v}/?/init.lua;;`,
    LUA_CPATH: `${tree}/lib/lua/${v}/?.so;;`,
    ...extra,
  };
};

/** The project an executor runs for, with its root. */
export const projectOf = (context: ExecutorContext): { name: string; root: string } => {
  const name = context.projectName;
  const project = name === undefined ? undefined : context.projectsConfigurations.projects[name];
  if (name === undefined || project === undefined) throw new Error("nx-lua: the executor has no project");
  return { name, root: project.root };
};

/** Every project root in the workspace. */
export const allRoots = (context: ExecutorContext): string[] =>
  Object.values(context.projectsConfigurations.projects).map((p) => p.root);

/** A list of path options with `{projectRoot}`, `{projectName}` and `{workspaceRoot}/` resolved. */
export const paths = (list: readonly string[] | undefined, project: { name: string; root: string }): string[] =>
  (list ?? []).map((p) => interpolate(p, project));

export interface RunResult {
  code: number;
  output: string;
}

/**
 * Runs a command from the workspace root. Its output goes to the terminal as it comes unless `quiet`, and is also
 * returned (capped at the last 1 MiB). `input` is written to its stdin.
 */
export const run = (
  command: string,
  args: readonly string[],
  opts: { cwd: string; env?: NodeJS.ProcessEnv; input?: string; quiet?: boolean },
): Promise<RunResult> =>
  new Promise((done, fail) => {
    const child = spawn(command, args, {
      cwd: opts.cwd,
      env: opts.env ?? process.env,
      stdio: [opts.input === undefined ? "ignore" : "pipe", "pipe", "pipe"],
    });
    let output = "";
    const keep = (chunk: Buffer, to: NodeJS.WriteStream): void => {
      const text = chunk.toString("utf8");
      output = (output + text).slice(-1024 * 1024);
      if (!opts.quiet) to.write(text);
    };
    child.stdout?.on("data", (c: Buffer) => keep(c, process.stdout));
    child.stderr?.on("data", (c: Buffer) => keep(c, process.stderr));
    child.on("error", (e: NodeJS.ErrnoException) =>
      fail(e.code === "ENOENT" ? new Error(`nx-lua: ${command} was not found; is it installed and on PATH?`) : e),
    );
    child.on("close", (code) => done({ code: code ?? 1, output }));
    if (child.stdin) {
      // a process may exit before reading all its input; its exit code says how it went, not the broken pipe
      child.stdin.on("error", () => {});
      child.stdin.end(opts.input);
    }
  });

/**
 * The command and arguments that run `command args` through `prefix` (a wrapper such as a resource limiter, which runs
 * the rest of its arguments): `[prefix[0], [...prefix.slice(1), command, ...args]]`, or `command args` with no prefix.
 */
export const prefixed = (
  prefix: readonly string[] | undefined,
  command: string,
  args: readonly string[],
): [string, string[]] => {
  const [head, ...rest] = [...(prefix ?? []), command, ...args];
  return [head ?? command, rest];
};

/** `join` for workspace-relative paths that keeps them relative. */
export const rel = (...parts: string[]): string => join(...parts.filter((p) => p !== "."));
