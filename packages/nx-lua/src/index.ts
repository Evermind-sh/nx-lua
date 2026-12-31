// @evermind-sh/nx-lua: Lua and Teal support for Nx. Add it to nx.json's `plugins` (or run `nx add @evermind-sh/nx-lua`)
// and every project with Teal or Lua sources gets inferred targets, with a project graph read from `require`.
export { createNodes, createNodesV2 } from "./plugin/create-nodes";
export { createDependencies } from "./graph/create-dependencies";
export type { LuaPluginOptions } from "./plugin/options";

// The API for tools outside Nx's own graph and task runner. The README's "API" section documents each; they follow
// semver like the executors' options.

// The require scanner and module resolution, as the project graph uses them.
export { requiresIn } from "./graph/requires";
export { defaultModulePaths, foldersOf, interpolate, ownerOf, resolveModule, type ProjectRef } from "./graph/resolve";
export { dependencies, isSource, modulePathsOf, type Dependency } from "./graph/create-dependencies";

// Compiling one file as part of a project.
export {
  compileFile,
  compileOptionsOf,
  type CompileFileOptions,
  type CompileFileResult,
} from "./executors/compile/compile-file";
export type { CompileExecutorSchema } from "./executors/compile/schema";
