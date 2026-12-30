# nx-lua

<!-- evermind-home:start -->

## Evermind home repo

This repo is public. If you work on Evermind and can open its private home repo
(`~/WebstormProjects/evermind-home`), read that repo's `AGENTS.md` before starting. If you can't, skip
this section: everything needed to work here is in this file and `CONTRIBUTING.md`.

_Generated from Evermind's home repo; edits to this block are overwritten._

<!-- evermind-home:end -->

## This repo

`nx-lua`, the Nx plugin for Lua and Teal, published to npm as `@evermind-sh/nx-lua`, an open source package.

Don't commit time-tracking or session records here.

- Nx + pnpm workspace with one publishable project, `packages/nx-lua` (generated with `@nx/plugin:plugin`, its
  executors and generators with `@nx/plugin:executor` and `@nx/plugin:generator`): `build` is `@nx/js:tsc` into
  `dist/packages/nx-lua`, `test` is inferred by the `@nx/vitest` plugin, and `typecheck`, `verify-package` and
  `smoke` are in its `project.json`. `pnpm check` runs everything CI runs. Use Nx generators for new projects,
  executors and generators (`nx g … --no-interactive`), then adapt their output.
- The package is CommonJS (`"type": "commonjs"`), so Nx can `require` it in every version it supports.
- The specs and the smoke test need LuaJIT and LuaRocks 3.12 or later on `PATH`; `tools/setup.sh` installs tl, busted
  and luacov into `lua_modules/`. `tools/install-luarocks.sh` builds a pinned LuaRocks where the system's is older.
- Layout: `src/plugin/` (createNodes and target inference), `src/graph/` (the `require` scanner, module resolution,
  createDependencies), `src/executors/` (each calls a script in `lua/`), `src/generators/`, `lua/` (the Lua the
  executors run), `types/` (the declarations the package ships), `spec/` (vitest specs).
- Module resolution is computed in one place (`src/graph/resolve.ts`) and passed to tl and busted; don't add a second
  copy of the search order anywhere.
- The published package has **no `dependencies`, `devDependencies` or `optionalDependencies`**: `@nx/devkit` is its
  only peer, and `nx verify-package` fails if the built manifest has anything else. Tools go in the root
  `package.json`.
- Keep the supply-chain settings in `pnpm-workspace.yaml` (`minimumReleaseAge`, `trustPolicy`, `blockExoticSubdeps`,
  `strictDepBuilds`). If an install trips one, ask before adding an exception.
- CI is Nx Cloud CI (`.nx/pipelines/ci.yaml`). `.github/workflows/release.yml` is the only GitHub Actions workflow, and
  it only releases: npm trusted publishing works from GitHub Actions, GitLab CI and CircleCI, not Nx Cloud CI. Don't
  add checks or other workflows to it.
- Pin every GitHub Action to a full commit SHA with its version in a comment.
- **Never publish to npm or run `nx release` locally.** Releases go only through `.github/workflows/release.yml`
  (docs/RELEASING.md); a maintainer approves each staged version with 2FA. Don't rename that workflow or its `npm`
  environment: npm's trusted publisher names them.
- Markdown files are named in SCREAMING_SNAKE_CASE (`RELEASING.md`, `CODE_OF_CONDUCT.md`), wherever they live.
- Pull request titles are Conventional Commits; they become the changelog. Don't edit `CHANGELOG.md` or the package
  version by hand.
