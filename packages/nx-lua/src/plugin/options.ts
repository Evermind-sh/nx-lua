/** The options of the plugin's entry in nx.json. Every one has a default; most workspaces set none. */
export interface LuaPluginOptions {
  /** Name of the inferred Teal compile target. Default: `compile`. */
  compileTargetName?: string;
  /** Name of the inferred lint target, which passes when the compile does. Default: `lint`. */
  lintTargetName?: string;
  /** Name of the inferred busted target. Default: `test`. */
  testTargetName?: string;
  /** Name of the inferred target that loads every Lua file without running it. Default: `load-check`. */
  loadCheckTargetName?: string;
  /** The Lua interpreter, a command on PATH or a path. Default: `luajit`. */
  lua?: string;
  /** The Lua version of the rocks tree (`<rocksTree>/share/lua/<luaVersion>`). Default: `5.1`, LuaJIT's. */
  luaVersion?: string;
  /** The LuaRocks tree that holds tl, busted and luacov, relative to the workspace root. Default: `lua_modules`. */
  rocksTree?: string;
  /** Where compiled Lua goes, mirroring each source path, relative to the workspace root. Default: `dist/lua`. */
  outDir?: string;
  /**
   * Folders, relative to the workspace root, whose paths are module names for every project: with `libs`,
   * `libs/core/math/vec.tl` is `require("core.math.vec")`. Searched after the project's own root. Default: none.
   */
  moduleRoots?: string[];
  /** Folders of `.d.tl` declarations and global environments, relative to the workspace root. Default: `types`. */
  typeRoots?: string[];
  /** Global environments every source sees, by module name in a type root (`love` for `types/love.d.tl`). */
  globals?: string[];
  /** The Lua version tl writes code for: `5.1` (also LuaJIT), `5.3` or `5.4`. Default: `5.1`. */
  genTarget?: string;
  /** How tl's output reaches features the target lacks: `off`, `optional` or `required`. Default: `off`. */
  genCompat?: string;
  /** Each project's busted spec folder, relative to its root. Default: `spec`. */
  specDir?: string;
}

export type NormalizedOptions = Required<LuaPluginOptions>;

export const normalizeOptions = (options: LuaPluginOptions | undefined): NormalizedOptions => ({
  compileTargetName: options?.compileTargetName ?? "compile",
  lintTargetName: options?.lintTargetName ?? "lint",
  testTargetName: options?.testTargetName ?? "test",
  loadCheckTargetName: options?.loadCheckTargetName ?? "load-check",
  lua: options?.lua ?? "luajit",
  luaVersion: options?.luaVersion ?? "5.1",
  rocksTree: trim(options?.rocksTree ?? "lua_modules"),
  outDir: trim(options?.outDir ?? "dist/lua"),
  moduleRoots: (options?.moduleRoots ?? []).map(trim),
  typeRoots: (options?.typeRoots ?? ["types"]).map(trim),
  globals: options?.globals ?? [],
  genTarget: options?.genTarget ?? "5.1",
  genCompat: options?.genCompat ?? "off",
  specDir: trim(options?.specDir ?? "spec"),
});

/** A workspace-relative path without `./` in front or `/` behind. */
const trim = (path: string): string => path.replace(/^\.\/+/, "").replace(/\/+$/, "") || ".";
