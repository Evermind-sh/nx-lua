// `nx add @evermind-sh/nx-lua` runs this: it registers the plugin in nx.json, ignores the LuaRocks tree and the build
// output, and writes a tlconfig.lua so editors resolve modules the way the compile does. It installs nothing: the Lua
// tools come from LuaRocks, and the README says how.
import { formatFiles, readNxJson, updateNxJson, type GeneratorCallback, type Tree } from "@nx/devkit";
import { normalizeOptions, type LuaPluginOptions } from "../../plugin/options";
import type { InitGeneratorSchema } from "./schema";

export const PLUGIN = "@evermind-sh/nx-lua";

/** The plugin's options in nx.json, or undefined when it isn't registered. */
export const registeredOptions = (tree: Tree): LuaPluginOptions | undefined => {
  for (const entry of readNxJson(tree)?.plugins ?? []) {
    if (entry === PLUGIN) return {};
    if (typeof entry === "object" && entry.plugin === PLUGIN) return (entry.options ?? {}) as LuaPluginOptions;
  }
  return undefined;
};

/** tlconfig.lua for the editor's language server and `tl check`, matching the compile's module path. */
export const tlconfig = (o: LuaPluginOptions): string => {
  const n = normalizeOptions(o);
  // the plugin's own busted, luassert, bit and ffi declarations come last, as in the compile
  const dirs = [...n.typeRoots, ...n.moduleRoots, ".", "node_modules/@evermind-sh/nx-lua/types"]
    .map((d) => JSON.stringify(d))
    .join(", ");
  return [
    "-- For the Teal language server and `tl check`. Builds use the compile target, which resolves modules from each",
    "-- project's own root first; keep this list in step with the plugin's typeRoots and moduleRoots in nx.json.",
    "return {",
    `\tinclude_dir = { ${dirs} },`,
    `\tgen_target = ${JSON.stringify(n.genTarget)},`,
    `\tgen_compat = ${JSON.stringify(n.genCompat)},`,
    "}",
    "",
  ].join("\n");
};

export async function initGenerator(tree: Tree, options: InitGeneratorSchema): Promise<GeneratorCallback> {
  const pluginOptions: LuaPluginOptions = {
    ...(options.outDir === undefined ? {} : { outDir: options.outDir }),
    ...(options.moduleRoots === undefined ? {} : { moduleRoots: options.moduleRoots }),
  };
  const nxJson = readNxJson(tree) ?? {};
  if (registeredOptions(tree) === undefined) {
    nxJson.plugins = [
      ...(nxJson.plugins ?? []),
      Object.keys(pluginOptions).length === 0 ? PLUGIN : { plugin: PLUGIN, options: pluginOptions },
    ];
    updateNxJson(tree, nxJson);
  }
  const o = normalizeOptions(registeredOptions(tree));

  const ignore = tree.exists(".gitignore") ? (tree.read(".gitignore", "utf-8") ?? "") : "";
  const have = new Set(ignore.split("\n").map((l) => l.trim()));
  const wanted = [`${o.rocksTree}/`, ".luarocks/", "/lua", "/luarocks", `${o.outDir}/`, "coverage/"].filter(
    (l) => !have.has(l),
  );
  if (wanted.length > 0) {
    const before = ignore === "" ? "" : `${ignore.replace(/\n*$/, "")}\n\n`;
    tree.write(".gitignore", `${before}# Lua tools and output (nx-lua)\n${wanted.join("\n")}\n`);
  }

  if (options.tlconfig !== false && !tree.exists("tlconfig.lua")) tree.write("tlconfig.lua", tlconfig(o));
  if (!options.skipFormat) await formatFiles(tree);

  return () => {
    const v = o.luaVersion;
    console.log(
      [
        "",
        "nx-lua: install the Lua tools into the workspace's rocks tree (LuaRocks 3.12 or later):",
        `  luarocks --tree ${o.rocksTree} --lua-version ${v} install tl`,
        `  luarocks --tree ${o.rocksTree} --lua-version ${v} install busted`,
        `  luarocks --tree ${o.rocksTree} --lua-version ${v} install luacov   # for -c coverage`,
        "",
      ].join("\n"),
    );
  };
}

export default initGenerator;
