// @evermind-sh/nx-lua: Lua and Teal support for Nx. Add it to nx.json's `plugins` (or run `nx add @evermind-sh/nx-lua`)
// and every project with Teal or Lua sources gets inferred targets, with a project graph read from `require`.
export { createNodes, createNodesV2 } from "./plugin/create-nodes";
export { createDependencies } from "./graph/create-dependencies";
export type { LuaPluginOptions } from "./plugin/options";
