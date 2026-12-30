import type { Tree } from "../src/utils/files";

/** An in-memory folder listing of the given workspace-relative file paths. */
export const fixtureTree = (files: readonly string[]): Tree => ({
  entries: (dir) => {
    const prefix = dir === "." ? "" : `${dir}/`;
    const seen = new Map<string, boolean>();
    for (const f of files) {
      if (!f.startsWith(prefix)) continue;
      const rest = f.slice(prefix.length);
      const slash = rest.indexOf("/");
      const name = slash === -1 ? rest : rest.slice(0, slash);
      seen.set(name, seen.get(name) === true || slash !== -1);
    }
    return [...seen].map(([name, isDirectory]) => ({ name, isDirectory }));
  },
});
