// A project's targets, inferred from its files:
//
// - compile and lint when it has Teal sources of its own (a nested project's files are its own);
// - test when its spec folder holds busted specs (`*_spec.tl` or `*_spec.lua`);
// - load-check when it has Teal or Lua sources.
//
// Each target is complete (executor, options, inputs, outputs, dependsOn, cache), so the plugin works with no
// targetDefaults. A workspace overrides any of it in nx.json's targetDefaults or a project.json, which win over
// inferred values.
import type { TargetConfiguration } from "@nx/devkit";
import {
  child,
  filesUnder,
  holds,
  isInside,
  isLua,
  isSpec,
  isTeal,
  nestedRoots,
  SKIP,
  type Tree,
} from "../utils/files";
import type { NormalizedOptions } from "./options";

const PACKAGE = "@evermind-sh/nx-lua";

/** What inference needs to know about the workspace beyond the project's own files. */
export interface InferContext {
  /** Every project root, so a project's search stops at the projects nested in it. */
  roots: readonly string[];
  /** The project's module path (resolve.ts). */
  modulePaths: readonly string[];
  /** Whether nx.json defines a `production` named input. */
  hasProduction: boolean;
}

/**
 * The outputs of a compile into `outDir`: the project's mirror folder, or, when projects are nested in it, the parts of
 * that folder that aren't theirs, so restoring one project's outputs from the cache never deletes another's.
 */
export const compileOutputs = (tree: Tree, root: string, nested: readonly string[], outDir: string): string[] => {
  const out = (path: string): string => `{workspaceRoot}/${child(outDir, path)}`;
  if (nested.length === 0) return [out(root)];
  const outputs: string[] = [];
  const split = (dir: string): void => {
    outputs.push(out(child(dir, "*.lua")));
    for (const e of tree.entries(dir)) {
      if (!e.isDirectory || SKIP.has(e.name)) continue;
      const path = child(dir, e.name);
      if (nested.includes(path)) continue;
      if (nested.some((n) => isInside(n, path))) split(path);
      else if (holds(tree, path, isTeal, new Set())) outputs.push(out(path));
    }
  };
  split(root);
  return outputs;
};

/** The runtime inputs every Lua target shares: the interpreter's version and the installed rocks. */
const runtimeInputs = (o: NormalizedOptions): { runtime: string }[] => [
  { runtime: `${o.lua} -v 2>&1` },
  {
    runtime: `cat ${o.rocksTree}/lib/luarocks/rocks-${o.luaVersion}/manifest 2>/dev/null | cksum || echo no-rocks`,
  },
];

/** The executor options the plugin's options decide, shared by its targets. */
const shared = (o: NormalizedOptions, modulePaths: readonly string[]): Record<string, unknown> => ({
  lua: o.lua,
  luaVersion: o.luaVersion,
  rocksTree: o.rocksTree,
  outDir: o.outDir,
  modulePaths: [...modulePaths],
});

export const inferTargets = (
  tree: Tree,
  root: string,
  o: NormalizedOptions,
  ctx: InferContext,
): Record<string, TargetConfiguration> => {
  const nested = nestedRoots(root, ctx.roots);
  const skip = new Set(nested);
  if (o.outDir !== ".") skip.add(o.outDir);
  if (o.rocksTree !== ".") skip.add(o.rocksTree);
  const teal = holds(tree, root, isTeal, skip);
  const lua = teal || holds(tree, root, isLua, skip);
  if (!lua) return {};
  const specDir = child(root, o.specDir);
  const specs = filesUnder(tree, specDir, isSpec, skip).length > 0;
  const technologies = teal ? ["teal", "lua"] : ["lua"];
  const production = ctx.hasProduction ? "production" : "default";
  const typeInputs = o.typeRoots.map((t) => `{workspaceRoot}/${child(t, "**/*.d.tl")}`);
  const targets: Record<string, TargetConfiguration> = {};

  if (teal) {
    targets[o.compileTargetName] = {
      executor: `${PACKAGE}:compile`,
      options: {
        ...shared(o, ctx.modulePaths),
        typeRoots: [...o.typeRoots],
        globals: [...o.globals],
        genTarget: o.genTarget,
        genCompat: o.genCompat,
        specDir: o.specDir,
      },
      inputs: ["default", `^${production}`, ...typeInputs, ...runtimeInputs(o)],
      outputs: compileOutputs(tree, root, nested, o.outDir),
      cache: true,
      metadata: {
        technologies,
        description: `Type-check the Teal sources (warnings are errors) and write their Lua to ${o.outDir}`,
      },
    };
    targets[o.lintTargetName] = {
      executor: "nx:noop",
      dependsOn: [o.compileTargetName],
      metadata: {
        technologies,
        description: `Passes when ${o.compileTargetName} does: tl's type check, with warnings as errors, is the lint`,
      },
    };
  }

  if (specs) {
    targets[o.testTargetName] = {
      executor: `${PACKAGE}:test`,
      options: { ...shared(o, ctx.modulePaths), specDir: o.specDir, compiled: teal },
      configurations: { coverage: { coverage: true } },
      dependsOn: teal ? [o.compileTargetName, `^${o.compileTargetName}`] : [`^${o.compileTargetName}`],
      inputs: [
        "default",
        `^${production}`,
        ...runtimeInputs(o),
        ...(teal ? [{ dependentTasksOutputFiles: "**/*.lua", transitive: true }] : []),
      ],
      outputs: ["{workspaceRoot}/coverage/{projectRoot}"],
      cache: true,
      metadata: {
        technologies,
        description: "Run the busted specs; -c coverage adds the LuaCov line coverage report and threshold",
      },
    };
  }

  targets[o.loadCheckTargetName] = {
    executor: `${PACKAGE}:load-check`,
    options: { lua: o.lua, dir: teal ? child(o.outDir, root) : root, compiled: teal },
    ...(teal ? { dependsOn: [o.compileTargetName] } : {}),
    inputs: teal
      ? ["default", { dependentTasksOutputFiles: "**/*.lua" }, ...runtimeInputs(o).slice(0, 1)]
      : ["default", ...runtimeInputs(o).slice(0, 1)],
    cache: true,
    metadata: {
      technologies,
      description: `Load every Lua file with ${o.lua}'s own parser, without running it, to catch what a type check can't`,
    },
  };
  return targets;
};
