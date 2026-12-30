// The plugin's createNodes: finds the Lua and Teal projects and gives each its inferred targets (infer.ts).
//
// Lua has no per-project manifest, so a project is a folder with a `project.json` (any Nx project) or a `.rockspec`
// (a LuaRocks package; one in a `rockspecs/` folder belongs to the folder above). A folder holding neither Teal nor Lua
// sources gets nothing from this plugin.
import { createNodesFromFiles, type CreateNodesV2, type ProjectConfiguration } from "@nx/devkit";
import { existsSync, readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { defaultModulePaths, type ProjectRef } from "../graph/resolve";
import { diskTree } from "../utils/files";
import { inferTargets } from "./infer";
import { normalizeOptions, type LuaPluginOptions } from "./options";

export const PROJECT_FILES = "**/{project.json,*.rockspec}";

/** The project root a project file marks. */
export const rootOf = (file: string): string => {
  const dir = dirname(file);
  if (file.endsWith(".rockspec") && basename(dir) === "rockspecs") return dirname(dir);
  return dir;
};

/** The package name a rockspec declares (`package = "name"`), or undefined. */
export const rockspecName = (text: string): string | undefined => /^\s*package\s*=\s*["']([^"']+)["']/m.exec(text)?.[1];

/** Whether a project file belongs to installed rocks or other tooling rather than the workspace's own code. */
const isTooling = (file: string, rocksTree: string): boolean =>
  file.startsWith(`${rocksTree}/`) || /(^|\/)(lua_modules|\.luarocks|node_modules)\//.test(file);

export const createNodes: CreateNodesV2<LuaPluginOptions> = [
  PROJECT_FILES,
  async (files, rawOptions, context) => {
    const options = normalizeOptions(rawOptions);
    const tree = diskTree(context.workspaceRoot);
    const own = files.filter((f) => !isTooling(f, options.rocksTree));
    const projects: ProjectRef[] = own.map((f) => {
      const root = rootOf(f);
      if (!f.endsWith("project.json")) return { name: root, root };
      const json = JSON.parse(readFileSync(join(context.workspaceRoot, f), "utf8")) as {
        name?: unknown;
        projectType?: unknown;
      };
      return {
        name: typeof json.name === "string" ? json.name : root,
        root,
        projectType: typeof json.projectType === "string" ? json.projectType : undefined,
      };
    });
    const roots = [...new Set(projects.map((p) => p.root))];
    const hasProduction = context.nxJsonConfiguration.namedInputs?.["production"] !== undefined;
    return createNodesFromFiles(
      (file) => {
        const root = rootOf(file);
        const project = projects.find((p) => p.root === root) ?? { name: root, root };
        const modulePaths = defaultModulePaths(project, options.moduleRoots, projects);
        const targets = inferTargets(tree, root, options, { roots, modulePaths, hasProduction });
        if (Object.keys(targets).length === 0) return {};
        const config: Omit<ProjectConfiguration, "root"> & { root: string } = { root, targets };
        // A rockspec alone makes a project, which needs a name; a project.json beside it names it instead.
        if (file.endsWith(".rockspec") && !existsSync(join(context.workspaceRoot, root, "project.json"))) {
          const name = rockspecName(readFileSync(join(context.workspaceRoot, file), "utf8"));
          if (name) config.name = name;
        }
        return { projects: { [root]: config } };
      },
      own,
      rawOptions,
      context,
    );
  },
];

/** The same tuple under the name older Nx versions look for. */
export const createNodesV2 = createNodes;
