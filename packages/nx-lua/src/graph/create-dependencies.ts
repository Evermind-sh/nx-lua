// The plugin's createDependencies: one static dependency for each project another project's sources `require`.
// Every `require` in a project's `.tl`, `.lua` and `.d.tl` files (specs included) resolves the way tl and busted resolve
// it, along that project's module path, and the project owning the file it lands on becomes a dependency. So `^compile`
// order, `^production` inputs and `nx affected` follow the code, and nobody lists dependencies by hand.
import type { CreateDependencies, ProjectConfiguration, RawProjectGraphDependency } from "@nx/devkit";
import { DependencyType } from "@nx/devkit";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { normalizeOptions, type LuaPluginOptions } from "../plugin/options";
import { defaultModulePaths, foldersOf, interpolate, ownerOf, resolveModule, type ProjectRef } from "./resolve";
import { requiresIn } from "./requires";

/** The executors whose `modulePaths` option, when a project sets one, overrides its default module path. */
const OWN_EXECUTORS = new Set(["@evermind-sh/nx-lua:compile", "@evermind-sh/nx-lua:test"]);

/** A source file's requires by content hash, so the daemon reads only what changed. */
const cache = new Map<string, string[]>();

/** Whether a file's requires are read: Teal, Lua and Teal declarations. */
export const isSource = (file: string): boolean => /\.(tl|lua)$/.test(file);

/** A project's module path: a `modulePaths` option on one of this plugin's targets, else the default. */
export const modulePathsOf = (
  project: ProjectRef & { targets?: ProjectConfiguration["targets"] },
  moduleRoots: readonly string[],
  projects: readonly ProjectRef[],
): string[] => {
  for (const target of Object.values(project.targets ?? {})) {
    const paths = (target.options as { modulePaths?: unknown } | undefined)?.modulePaths;
    if (target.executor && OWN_EXECUTORS.has(target.executor) && Array.isArray(paths))
      return paths.map((p) => interpolate(String(p), project));
  }
  return defaultModulePaths(project, moduleRoots, projects);
};

/** One project-to-project dependency, with the file and module that show it. */
export interface Dependency {
  source: string;
  target: string;
  sourceFile: string;
  module: string;
}

/**
 * Every dependency the requires show, one per (file, required project).
 * @param sources each project's source files, with a function that reads one's requires
 * @param files every file in the workspace, to resolve against
 */
export const dependencies = (
  projects: readonly (ProjectRef & { modulePaths: readonly string[] })[],
  sources: Iterable<{ project: string; file: string; requires: () => string[] }>,
  files: ReadonlySet<string>,
): Dependency[] => {
  const roots = projects.map((p) => p.root);
  const byRoot = new Map(projects.map((p) => [p.root, p]));
  const byName = new Map(projects.map((p) => [p.name, p]));
  const folders = foldersOf(files);
  const out: Dependency[] = [];
  for (const { project, file, requires } of sources) {
    const own = byName.get(project);
    if (!own) continue;
    const seen = new Set<string>();
    for (const mod of requires()) {
      const at = resolveModule(mod, own.modulePaths, files, folders);
      const root = at === undefined ? undefined : ownerOf(at, roots);
      const dep = root === undefined ? undefined : byRoot.get(root);
      if (dep && dep !== own && !seen.has(dep.name)) {
        seen.add(dep.name);
        out.push({ source: own.name, target: dep.name, sourceFile: file, module: mod });
      }
    }
  }
  return out;
};

export const createDependencies: CreateDependencies<LuaPluginOptions> = (rawOptions, context) => {
  const options = normalizeOptions(rawOptions);
  const refs: ProjectRef[] = Object.entries(context.projects).map(([name, p]) => ({
    name,
    root: p.root,
    projectType: p.projectType,
  }));
  const projects = Object.entries(context.projects).map(([name, p]) => ({
    name,
    root: p.root,
    projectType: p.projectType,
    modulePaths: modulePathsOf({ name, root: p.root, targets: p.targets }, options.moduleRoots, refs),
  }));
  const files = new Set<string>();
  for (const list of Object.values(context.fileMap.projectFileMap)) for (const f of list) files.add(f.file);
  for (const f of context.fileMap.nonProjectFiles) files.add(f.file);
  const sources = Object.entries(context.fileMap.projectFileMap).flatMap(([project, list]) =>
    list
      .filter((f) => isSource(f.file))
      .map((f) => ({
        project,
        file: f.file,
        requires: (): string[] => {
          const hit = cache.get(f.hash);
          if (hit) return hit;
          const found = requiresIn(readFileSync(join(context.workspaceRoot, f.file), "utf8"));
          cache.set(f.hash, found);
          return found;
        },
      })),
  );
  return dependencies(projects, sources, files).map(({ source, target, sourceFile }): RawProjectGraphDependency => ({
    source,
    target,
    sourceFile,
    type: DependencyType.static,
  }));
};
