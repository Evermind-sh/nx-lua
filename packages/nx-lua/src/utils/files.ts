import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

/** A folder listing relative to the workspace root, so inference can run over a real disk or a fixture. */
export interface Tree {
  /** The entries of a folder, or an empty list when it doesn't exist. */
  entries: (dir: string) => { name: string; isDirectory: boolean }[];
}

/** The workspace on disk at `root`. */
export const diskTree = (root: string): Tree => ({
  entries: (dir) => {
    const at = join(root, dir);
    if (!existsSync(at)) return [];
    return readdirSync(at, { withFileTypes: true }).map((e) => ({
      name: e.name,
      isDirectory: e.isDirectory(),
    }));
  },
});

/** Folders that never hold a project's own sources. */
export const SKIP = new Set(["node_modules", ".git", ".nx", ".luarocks", "lua_modules", "dist", "coverage"]);

/** `dir/name`, without a `./` in front for the workspace root. */
export const child = (dir: string, name: string): string => (dir === "." ? name : `${dir}/${name}`);

/** Whether `path` is `dir` or inside it. The workspace root `.` holds everything. */
export const isInside = (path: string, dir: string): boolean =>
  dir === "." || path === dir || path.startsWith(`${dir}/`);

/** The project roots nested inside `root`. */
export const nestedRoots = (root: string, roots: readonly string[]): string[] =>
  roots.filter((r) => r !== root && r !== "." && isInside(r, root));

/**
 * Every file under `dir` that `test` accepts, as workspace-relative paths, sorted. Doesn't enter `SKIP` folders or
 * the folders in `skip` (nested projects, a project's skipped folders).
 */
export const filesUnder = (
  tree: Tree,
  dir: string,
  test: (path: string) => boolean,
  skip: ReadonlySet<string>,
): string[] => {
  const out: string[] = [];
  const walk = (d: string): void => {
    for (const e of tree.entries(d)) {
      const path = child(d, e.name);
      if (e.isDirectory) {
        if (!SKIP.has(e.name) && !skip.has(path)) walk(path);
      } else if (test(path)) out.push(path);
    }
  };
  walk(dir);
  return out.sort();
};

/** Whether any file under `dir` passes `test`, stopping at the first. Same folders skipped as `filesUnder`. */
export const holds = (tree: Tree, dir: string, test: (path: string) => boolean, skip: ReadonlySet<string>): boolean =>
  tree.entries(dir).some((e) => {
    const path = child(dir, e.name);
    return e.isDirectory ? !SKIP.has(e.name) && !skip.has(path) && holds(tree, path, test, skip) : test(path);
  });

/** A Teal source: `.tl`, not a `.d.tl` declaration. */
export const isTeal = (path: string): boolean => path.endsWith(".tl") && !path.endsWith(".d.tl");

/** A plain Lua source. */
export const isLua = (path: string): boolean => path.endsWith(".lua");

/** A busted spec file, Teal or Lua. */
export const isSpec = (path: string): boolean => /_spec\.(tl|lua)$/.test(path);
