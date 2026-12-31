# Contributing

Thanks for helping. This guide covers setting up the repo, making a change and getting it released.

## Before you start

- For a bug, [open an issue](https://github.com/Evermind-sh/nx-lua/issues/new/choose) with the smallest workspace that
  shows it: the folders, the Teal or Lua code, the plugin's entry in `nx.json` and what `nx show project <name> --json`
  printed.
- For a new target, option or executor, open an issue first so the approach can be agreed on before you write code.
- Small fixes (typos, a missing test case) can go straight to a pull request.

## Set up

You need:

- Node.js 24 (`.node-version` names it; [fnm](https://github.com/Schniz/fnm) or nvm reads it).
- pnpm 12. `corepack enable` installs the version `package.json` names.
- LuaJIT and [LuaRocks](https://luarocks.org) 3.12 or later on your `PATH`. `tools/install-luarocks.sh` builds a
  pinned LuaRocks for LuaJIT where your system's is older.

```sh
git clone https://github.com/Evermind-sh/nx-lua.git
cd nx-lua
pnpm install
tools/setup.sh   # tl, busted and luacov into lua_modules/
pnpm check
```

`pnpm install` will not install a version published less than a day ago or one published with weaker trust than
earlier versions, and no dependency may run install scripts (`pnpm-workspace.yaml`). If an install fails on one of
those checks, say so in your pull request rather than turning the check off.

## Layout

```
packages/nx-lua/
  src/index.ts                the plugin's entry (createNodes, createDependencies) and the API (README, "API")
  src/plugin/                 finding projects (create-nodes.ts) and inferring their targets (infer.ts), options
  src/graph/                  the require scanner, module resolution and createDependencies
  src/executors/<name>/       compile, test and load-check: options, then a Lua script from lua/
  src/generators/<name>/      init (run by `nx add`) and library
  lua/compile.lua             type-checks Teal with tl and writes Lua
  lua/busted-helper.lua       starts LuaCov and the workspace's helpers inside busted
  lua/coverage-check.lua      merges LuaCov shards, reports and applies the threshold
  lua/load-check.lua          loads Lua files without running them
  types/                      the declarations the package ships (busted, luassert, bit, ffi)
  spec/                       vitest specs
tools/                        checks on the built package (verify-package.ts, smoke.ts) and setup scripts
```

## Commands

| Command                         | What it does                                                                              |
| ------------------------------- | ----------------------------------------------------------------------------------------- |
| `pnpm test`                     | Runs the specs                                                                            |
| `pnpm typecheck`                | Type-checks the source, specs and tools                                                   |
| `pnpm build`                    | Builds the package into `dist/packages/nx-lua`                                            |
| `pnpm nx verify-package nx-lua` | Builds, then checks the package needs only its peer and has every runtime file            |
| `pnpm nx smoke nx-lua`          | Builds, installs the packed package in a scratch Nx workspace and runs every target in it |
| `pnpm check`                    | Everything CI runs: type-check, tests, build, verify, smoke and the format check          |
| `pnpm format`                   | Formats the repo with Prettier                                                            |

## Writing tests

- Pure logic (the require scanner, module resolution, target inference, the generators) has unit specs in
  `packages/nx-lua/spec/`. Inference runs over an in-memory file listing (`spec/fixture.ts`).
- `spec/compile.test.ts` runs `lua/compile.lua` on scratch projects with the real tl. Add a case there for anything
  about what the compile reports or writes.
- `tools/smoke.ts` drives the packed package through Nx end to end. Add a step there for a new target or executor
  option that only shows up when Nx runs it.

## Pull requests

- Keep each pull request to one change, with tests.
- Run `pnpm check` before pushing. CI runs the same.
- Title the pull request as a [Conventional Commit](https://www.conventionalcommits.org): `fix: resolve init.d.tl
modules`, `feat: add a luacheck target`, `docs: ...`, `chore: ...`. Pull requests are squash-merged, so the title
  becomes the commit on `main`, and the release notes are built from those titles: `feat` is a minor release, `fix` a
  patch, and a `!` after the type (`feat!:`) or a `BREAKING CHANGE:` footer a major one.
- Don't edit `CHANGELOG.md` or the version in `package.json`; the release workflow writes both.

## Releasing

Maintainers release from GitHub Actions; see [docs/RELEASING.md](docs/RELEASING.md).

## Code of conduct

Everyone taking part follows the [code of conduct](CODE_OF_CONDUCT.md).
