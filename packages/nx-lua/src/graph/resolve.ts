// Where a project's `require`s resolve from. One function computes it, and every consumer takes it from there: the
// project graph, the compile (tl's module path) and the specs (busted's Lua path), so the three can't disagree.
import { isInside } from "../utils/files";

/** A project as module resolution needs it. */
export interface ProjectRef {
  name: string;
  root: string;
  projectType?: string | undefined;
}

/**
 * A project's default module path, the folders `require` searches in order: the project's own root, the workspace's
 * module roots, the root of the application it is nested in (if any), then the workspace root.
 */
export const defaultModulePaths = (
  project: Pick<ProjectRef, "root">,
  moduleRoots: readonly string[],
  projects: readonly ProjectRef[],
): string[] => {
  const app = projects
    .filter((p) => p.projectType === "application" && p.root !== project.root && isInside(project.root, p.root))
    .map((p) => p.root)
    .sort((a, b) => b.length - a.length)[0];
  return unique([project.root, ...moduleRoots, ...(app === undefined ? [] : [app]), "."]);
};

/** `{projectRoot}` and `{projectName}` in a path replaced; `{workspaceRoot}/` dropped, as paths are relative to it. */
export const interpolate = (path: string, project: Pick<ProjectRef, "name" | "root">): string => {
  const out = path
    .replaceAll("{projectRoot}", project.root)
    .replaceAll("{projectName}", project.name)
    .replace(/^\{workspaceRoot\}\/?/, "")
    .replace(/^\.\/+/, "")
    .replace(/\/+$/, "");
  return out === "" ? "." : out.replace(/^\.\//, "");
};

/** The suffixes tl and `require` try for a module, in order. */
const SUFFIXES = [".tl", ".lua", ".d.tl", "/init.tl", "/init.lua", "/init.d.tl"];

/**
 * Where module `mod` lives: the first source file found along `dirs`, else the deepest folder on its way that holds
 * files (a generated module isn't there before a build, but its folder usually is), else undefined (a rock, a
 * built-in). The folder fallback skips the workspace root, where it would match almost anything.
 */
export const resolveModule = (
  mod: string,
  dirs: readonly string[],
  files: ReadonlySet<string>,
  folders: ReadonlySet<string>,
): string | undefined => {
  const rel = mod.replaceAll(".", "/");
  for (const dir of dirs)
    for (const suffix of SUFFIXES) {
      const path = join(dir, rel + suffix);
      if (files.has(path)) return path;
    }
  for (const dir of dirs) {
    if (dir === ".") continue;
    let path = join(dir, rel);
    while (path !== dir && path.length > dir.length) {
      if (folders.has(path)) return path;
      path = path.slice(0, path.lastIndexOf("/"));
    }
  }
  return undefined;
};

/** The deepest project root holding `path`, or undefined. */
export const ownerOf = (path: string, roots: readonly string[]): string | undefined =>
  roots.filter((r) => isInside(path, r)).sort((a, b) => b.length - a.length)[0];

/** Every folder that holds one of `files`, at any depth. */
export const foldersOf = (files: Iterable<string>): Set<string> => {
  const out = new Set<string>();
  for (const file of files) {
    let i = file.lastIndexOf("/");
    while (i > 0) {
      const dir = file.slice(0, i);
      if (out.has(dir)) break;
      out.add(dir);
      i = dir.lastIndexOf("/");
    }
  }
  return out;
};

const join = (dir: string, rel: string): string => (dir === "." ? rel : `${dir}/${rel}`);

const unique = (list: string[]): string[] => [...new Set(list)];
