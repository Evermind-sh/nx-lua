// `nx g @evermind-sh/nx-lua:library <directory>`: a project.json, a module and a passing spec. The plugin infers its
// targets from those files, so the project.json holds only the name and type.
import {
  addProjectConfiguration,
  formatFiles,
  joinPathFragments,
  runTasksInSerial,
  type GeneratorCallback,
  type Tree,
} from "@nx/devkit";
import { posix } from "node:path";
import { isInside } from "../../utils/files";
import { normalizeOptions } from "../../plugin/options";
import { initGenerator, registeredOptions } from "../init/generator";
import type { LibraryGeneratorSchema } from "./schema";

/** The name `require` finds a module folder by: its path under the first module root holding it, else the workspace's. */
export const moduleName = (root: string, moduleRoots: readonly string[]): string => {
  const base = moduleRoots.find((m) => m !== root && isInside(root, m));
  return (base === undefined ? root : posix.relative(base, root)).replaceAll("/", ".");
};

const tealModule = `local record M
end

-- Greets someone by name.
function M.greet(name: string): string
	return "Hello, " .. name .. "!"
end

return M
`;

const luaModule = `local M = {}

-- Greets someone by name.
function M.greet(name)
	return "Hello, " .. name .. "!"
end

return M
`;

const spec = (mod: string): string => `local assert = require("luassert")
local M = require("${mod}")

describe("${mod}", function()
	it("greets by name", function()
		assert.equal("Hello, Lua!", M.greet("Lua"))
	end)
end)
`;

export async function libraryGenerator(tree: Tree, options: LibraryGeneratorSchema): Promise<GeneratorCallback> {
  const tasks: GeneratorCallback[] = [await initGenerator(tree, { skipFormat: true })];
  const root = joinPathFragments(options.directory).replace(/^\.\//, "");
  if (root === "" || root === ".") throw new Error("nx-lua: give the library its own directory");
  const name = options.name ?? posix.basename(root);
  const ext = options.language === "lua" ? "lua" : "tl";
  const mod = moduleName(root, normalizeOptions(registeredOptions(tree)).moduleRoots);
  addProjectConfiguration(tree, name, {
    root,
    projectType: "library",
    sourceRoot: root,
    tags: options.tags ?? [],
    targets: {},
  });
  tree.write(joinPathFragments(root, `init.${ext}`), ext === "tl" ? tealModule : luaModule);
  tree.write(joinPathFragments(root, "spec", `init_spec.${ext}`), spec(mod));
  if (!options.skipFormat) await formatFiles(tree);
  return runTasksInSerial(...tasks);
}

export default libraryGenerator;
