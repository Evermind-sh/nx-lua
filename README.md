# nx-lua

Lua and [Teal](https://github.com/teal-language/tl) support for [Nx](https://nx.dev). Add the plugin and every
project with Teal or Lua sources gets inferred targets for type-checking, compiling, testing and loading, with
caching, and a project graph read from `require`, so `nx affected` and task order follow the code.

- **compile**: type-checks a project's Teal with tl, warnings as errors, and writes its Lua to `dist/lua/<same path>`.
  Each module is checked once per project and reused by every file that requires it, and the specs' environment starts
  from the sources' clean results, so a large project checks in seconds rather than once per file.
- **test**: runs the project's [busted](https://lunarmodules.github.io/busted/) specs, from the compiled Lua for a
  Teal project. `-c coverage` runs each spec file in its own process under
  [LuaCov](https://lunarmodules.github.io/luacov/), on every core, and reports line coverage against a threshold.
- **load-check**: loads every Lua file (a Teal project's compiled Lua and any plain Lua among its sources) with the interpreter's own parser, without running it, which catches what a
  type check can't (LuaJIT's limits of 60 upvalues and 200 locals per function, say).
- **lint**: passes when compile does; tl's type check is the lint.
- **The project graph** comes from every `require` in each project's `.tl`, `.lua` and `.d.tl` files, specs included,
  resolved the way tl and busted resolve it.

## Requirements

- Nx 24 and Node.js 20 or later.
- A Lua interpreter: [LuaJIT](https://luajit.org) by default (it is what the plugin is tested with); any Lua 5.1 to
  5.4 through the `lua` and `luaVersion` options.
- [LuaRocks](https://luarocks.org) 3.12 or later, to install the Lua tools into a rocks tree in the workspace:

```sh
luarocks --tree lua_modules --lua-version 5.1 install tl        # the Teal compiler, for compile
luarocks --tree lua_modules --lua-version 5.1 install busted    # for test
luarocks --tree lua_modules --lua-version 5.1 install luacov    # for test -c coverage
```

## Install

```sh
nx add @evermind-sh/nx-lua
```

That installs the package and runs its `init` generator, which adds the plugin to `nx.json`, ignores the rocks tree
and the output in `.gitignore` and writes a `tlconfig.lua` so editors resolve modules much as the compile does (the compile also searches each project's own root first).

Then create a library, or add a `project.json` to a folder of existing Lua code:

```sh
nx g @evermind-sh/nx-lua:library libs/greet           # Teal: init.tl and spec/init_spec.tl
nx g @evermind-sh/nx-lua:library libs/util --language=lua
nx run-many -t compile test load-check
nx show project greet                                 # the inferred targets
```

## Projects and targets

A project is a folder with a `project.json` or a `.rockspec` (one in a `rockspecs/` folder belongs to the folder
above). The plugin looks at its files, minus those of projects nested inside it:

| Target       | When                                      | What it runs                                           |
| ------------ | ----------------------------------------- | ------------------------------------------------------ |
| `compile`    | the project has `.tl` sources             | the `compile` executor: tl, then Lua into `outDir`     |
| `lint`       | the project has `.tl` sources             | nothing; depends on `compile`                          |
| `test`       | `spec/` holds `*_spec.tl` or `*_spec.lua` | the `test` executor: busted; `-c coverage` adds LuaCov |
| `load-check` | the project has `.tl` or `.lua` sources   | the `load-check` executor                              |

Every target is complete, with its inputs (the interpreter's version and the installed rocks among them), outputs,
`dependsOn` and caching, so the plugin needs no `targetDefaults`. Anything can be overridden in `nx.json`'s
`targetDefaults` or a `project.json`, which win over inferred values: a coverage threshold, say.

```json
{
  "targetDefaults": {
    "test": { "configurations": { "coverage": { "coverageThreshold": 100 } } }
  }
}
```

## Modules

A project's `require`s resolve from, in order: its own root, the workspace's `moduleRoots`, the root of the
application it is nested in (if any), then the workspace root. The project graph, tl's module path and busted's Lua
path all come from that one list, so they agree. With `"moduleRoots": ["libs"]`, `libs/core/math/vec.tl` is
`require("core.math.vec")` from any project.

A project with different needs sets `modulePaths` on its `compile` and `test` targets; the graph reads it from there:

```json
{ "targets": { "compile": { "options": { "modulePaths": ["{projectRoot}", "libs", "apps/shell", "."] } } } }
```

A `require` with a computed name (`require(name)`) can't be read without running the code; declare that dependency in
the project's `implicitDependencies`.

## Types and globals

`compile` searches the `typeRoots` (default `types/`) for `.d.tl` declarations before the module path. The plugin
ships declarations for busted, luassert, and LuaJIT's `bit` and `ffi`, searched last, so a workspace's own win. Files
under a project's spec folder also see busted's globals. Global environments every source sees, such as a game
engine's, are named in `globals`: `"globals": ["love"]` loads `types/love.d.tl`.

A plain Lua module (a vendored library, generated data) needs a `.d.tl` beside it for Teal code to require it.

## Plugin options

Set in the plugin's entry in `nx.json`:

```json
{ "plugins": [{ "plugin": "@evermind-sh/nx-lua", "options": { "moduleRoots": ["libs"], "globals": ["love"] } }] }
```

| Option                | Default       | What                                                                             |
| --------------------- | ------------- | -------------------------------------------------------------------------------- |
| `lua`                 | `luajit`      | The Lua interpreter, a command on PATH or a path                                 |
| `luaVersion`          | `5.1`         | The rocks tree's Lua version (`<rocksTree>/share/lua/<luaVersion>`)              |
| `rocksTree`           | `lua_modules` | The LuaRocks tree holding tl, busted and luacov                                  |
| `outDir`              | `dist/lua`    | Where compiled Lua goes, mirroring each source path                              |
| `moduleRoots`         | `[]`          | Folders whose paths are module names for every project                           |
| `typeRoots`           | `["types"]`   | Folders of `.d.tl` declarations and global environments                          |
| `globals`             | `[]`          | Global environments every source sees, by module name in a type root             |
| `genTarget`           | `5.1`         | The Lua version tl writes code for: `5.1` (also LuaJIT), `5.3` or `5.4`          |
| `genCompat`           | `off`         | How tl's output reaches features the target lacks: `off`, `optional`, `required` |
| `specDir`             | `spec`        | Each project's spec folder                                                       |
| `compileTargetName`   | `compile`     | Target names; rename any that clash with another plugin's                        |
| `lintTargetName`      | `lint`        |                                                                                  |
| `testTargetName`      | `test`        |                                                                                  |
| `loadCheckTargetName` | `load-check`  |                                                                                  |

## Executor options

Beyond the plugin's, each executor takes options a project can set in `targetDefaults` or its `project.json`; `nx
show project <name>` lists what was inferred, and each executor's `schema.json` describes them all.

- `compile`: `skip` (folders to leave out), `only` (compile one folder), `check` (type-check, write nothing), and
  `hooks`: Lua files returning `{ module = function(file, type) end, done = function(write, check_only) end }`, to
  derive more output from the checked types.
- `test`: `coverage`, `coverageThreshold`, `coverageDir`, `parallel`, `helpers` (busted helpers), `luaPaths` (more
  folders to resolve modules from, such as generated Lua), `cpath` (native modules), `seed`, `busted` and
  `commandPrefix` (a command to run busted through).
- `load-check`: `dir` and `exclude`.

A project lists files that can't be unit tested in a `coverage.lua` at its root, each with the reason:

```lua
return { exclude = { ["main.tl"] = "entry point; covered by the end-to-end tests", ["views/"] = "drawing code" } }
```

## Limits

- Tested with LuaJIT 2.1, tl 0.24, busted 2.3 and LuaCov 0.17. CI runs on Linux; it is also used on macOS.
- In a Teal project, plain `_spec.lua` files run beside the compiled specs, but line coverage counts only the
  compiled Teal.
- Compile hooks are not among the compile target's inputs, and what they write is not among its outputs: add both to
  the target (`inputs`, `outputs`) when you use hooks, or the cache can replay a stale result.
- Inference and the graph read files on disk, gitignored ones included (folders such as `node_modules`, `dist`,
  `coverage` and `lua_modules` are always skipped).
- The executors run POSIX tools only through Lua (`mkdir -p` in the compile); Windows is untested.

## License

MIT. See [LICENSE](LICENSE).
