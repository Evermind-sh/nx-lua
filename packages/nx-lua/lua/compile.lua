-- Type-checks Teal files and writes their Lua. The `compile` executor runs it once per project, from the workspace root,
-- with the project's files on stdin, one path a line:
--
--   lua compile.lua --out <dir> --path <tl module path> [--spec <prefix>]... [--global <module>]...
--                   [--target 5.1|5.3|5.4] [--compat off|optional|required] [--hook <file.lua>]... [--check]
--                   [--project-root <dir>] [--project-name <name>] < files
--
--   lua compile.lua --path <tl module path> [options] --file <file.tl> --to <file.lua>
--
-- Each file's Lua goes to <out>/<same path>.lua. Warnings count as errors, except one: a spec may redeclare `assert`
-- (`local assert = require("luassert")`). Files whose path starts with a `--spec` prefix also see busted's globals.
-- `--check` type-checks and writes nothing. The second form compiles one file, for a caller outside the executor
-- (compileFile in the package's API builds its arguments the way the executor does).
--
-- tl must be on the Lua path (the executor puts the workspace's rocks tree there). `--path` is tl's module path, the
-- folders a `require` is resolved from for type checking, as `?.lua` patterns: tl tries `.tl` and `.d.tl` for each.
--
-- How it stays fast: a module is checked once per environment and its result reused by every file that requires it,
-- rather than re-checking its whole dependency tree once per file. The specs' environment starts from every module
-- the sources' environment checked cleanly (spec_env_from), so the dependency tree the two share is checked once.
--
-- A hook is a Lua file returning a table with any of:
--   module(file, module_type, context)   called for each file that compiled, with the type tl gave its module
--   done(write, check_only, context)     called once at the end; `write(path, text)` writes a file
-- so a workspace can derive more output from the checked types without its own compiler. `context` is
-- { out_dir = <--out>, project_root = <--project-root>, project_name = <--project-name>, check_only = <--check> }, the
-- paths relative to the workspace root (the working directory); out_dir is set under --check too, though nothing is
-- written there.
--
-- LuaJIT's JIT compiler is switched off: on tl's code it records traces it throws away, and with it off a check takes
-- less than half the CPU time and about a fifth less memory, with the same Lua written.
if jit then
	jit.off()
end
local tl = require("tl")
local unpack = table.unpack or unpack

local out_dir, tl_path, gen_target, gen_compat = nil, nil, "5.1", "off"
local specs, globals, hook_files = {}, {}, {}
local check_only, single = false, {}
local project_root, project_name = nil, nil
local i = 1
while i <= #arg do
	local a = arg[i]
	local function value()
		i = i + 1
		return assert(arg[i], a .. " needs a value")
	end
	if a == "--check" then
		check_only = true
	elseif a == "--out" then
		out_dir = value():gsub("/$", "")
	elseif a == "--path" then
		tl_path = value()
	elseif a == "--spec" then
		specs[#specs + 1] = value()
	elseif a == "--global" then
		globals[#globals + 1] = value()
	elseif a == "--target" then
		gen_target = value()
	elseif a == "--compat" then
		gen_compat = value()
	elseif a == "--hook" then
		hook_files[#hook_files + 1] = value()
	elseif a == "--project-root" then
		project_root = value():gsub("/$", "")
	elseif a == "--project-name" then
		project_name = value()
	elseif a == "--file" or a == "--to" then
		single[a:sub(3)] = value()
	else
		error("compile.lua: unknown argument " .. a)
	end
	i = i + 1
end
assert(tl_path, "compile.lua: --path is required")
tl.path = tl_path

-- what a hook is told about the run
local context = { out_dir = out_dir, project_root = project_root, project_name = project_name, check_only = check_only }

local hooks = {}
for _, file in ipairs(hook_files) do
	hooks[#hooks + 1] = assert(dofile(file), file .. " must return a table")
end

-- Folders made this run: one `mkdir -p` per folder, not per file.
local made = {}
local function write(path, text)
	local dir = path:match("^(.*)/[^/]*$")
	if dir and not made[dir] then
		assert(os.execute(("mkdir -p %q"):format(dir)), "cannot create " .. dir)
		made[dir] = true
	end
	local f = assert(io.open(path, "wb"))
	f:write(text)
	f:close()
end

local function report(list, out)
	for _, e in ipairs(list) do
		out[#out + 1] = ("%s:%d:%d: %s"):format(e.filename, e.y or 0, e.x or 0, e.msg)
	end
end

local function is_spec(file)
	for _, prefix in ipairs(specs) do
		if file:sub(1, #prefix) == prefix then
			return true
		end
	end
	return false
end

-- The one warning allowed: specs take luassert's richer `assert` with `local assert = require("luassert")`.
local function allowed(w, spec)
	return spec and w.tag == "redeclaration" and w.msg:find("'assert'", 1, true)
end

local function new_env(predefined)
	return assert(tl.new_env({
		defaults = { gen_target = gen_target, gen_compat = gen_compat },
		predefined_modules = predefined,
	}))
end

local function names(map)
	local out = {}
	for name in pairs(map) do
		out[name] = true
	end
	return out
end

local function failed_check(result)
	return #(result.syntax_errors or {}) > 0 or #(result.type_errors or {}) > 0
end

-- The files `env` checked whose result a spec environment may keep: those whose whole require tree checked without an
-- error and without a cycle. Such a result depends only on the file and the results of its requires, so a spec
-- environment checking it afresh would get the same one: the busted globals it adds are names a module that checked
-- cleanly never looked up. A module in a cycle is left out because its result depends on which module of the cycle was
-- checked first (it sees the other's placeholder type), and one that failed because it may have failed on a busted
-- global. What is left out is closed downward, so a spec environment reaches the rest in the order it would from
-- scratch.
local function clean(env)
	local state = {} -- file: "open" while its requires are being walked, then whether it is clean
	local function walk(file)
		if state[file] ~= nil then
			return state[file] == true
		end
		local result = env.loaded[file]
		if not result or failed_check(result) then
			state[file] = false
			return false
		end
		state[file] = "open"
		local ok = true
		for _, dep in pairs(result.dependencies or {}) do
			-- an open file reached again closes a cycle through everything still open
			ok = walk(dep) and ok
		end
		state[file] = ok
		return ok
	end
	local out = {}
	for file in pairs(env.loaded) do
		if walk(file) then
			out[file] = true
		end
	end
	return out
end

-- A spec environment that starts with what the source environment `env` checked cleanly (clean()), with busted's
-- globals added the way tl predefines a module. Nil when a module in `env` declared a global of its own (`known` are the
-- names it started with): a spec would then see it whether or not it required that module.
local function spec_env_from(env, known)
	for name in pairs(env.globals) do
		if not known[name] then
			return nil
		end
	end
	local keep = clean(env)
	local spec = {}
	for key, value in pairs(env) do
		spec[key] = value
	end
	spec.globals, spec.loaded, spec.loaded_order, spec.modules, spec.module_filenames = {}, {}, {}, {}, {}
	for name, var in pairs(env.globals) do
		spec.globals[name] = var
	end
	for _, file in ipairs(env.loaded_order) do
		if keep[file] then
			spec.loaded[file] = env.loaded[file]
			spec.loaded_order[#spec.loaded_order + 1] = file
		end
	end
	for name, t in pairs(env.modules) do
		local file = env.module_filenames[name]
		-- a module without a file is one of the standard library's, which every environment starts with
		if not file or keep[file] then
			spec.modules[name], spec.module_filenames[name] = t, file
		end
	end
	local found, fd = tl.search_module("busted", true)
	local result = assert(tl.check_file(assert(found, "cannot find busted.d.tl on the module path"), spec, fd))
	spec.module_filenames.busted, spec.modules.busted = found, result.type
	return spec
end

local function with(list, extra)
	local out = { unpack(list) }
	out[#out + 1] = extra
	return out
end

-- The type-checking environments of one run: one for sources and one for specs (which also see busted's globals). The
-- spec one starts from what the source one checked cleanly when the sources are done (the caller checks them first).
local function environments()
	local src, spec, known
	return function(for_spec)
		if not for_spec then
			if not src then
				src = new_env(globals)
				known = names(src.globals)
			end
			return src
		end
		if not spec then
			spec = src and spec_env_from(src, known) or new_env(with(globals, "busted"))
		end
		return spec
	end
end

-- Checks one file. Returns the generated Lua and the module's type, or nil and the error lines.
local function compile(file, env_for)
	local spec = is_spec(file)
	local result, err = tl.check_file(file, env_for(spec))
	if not result then
		return nil, { file .. ": " .. tostring(err) }
	end
	local errors = {}
	report(result.syntax_errors or {}, errors)
	report(result.type_errors or {}, errors)
	local warnings = {}
	for _, w in ipairs(result.warnings or {}) do
		if w.filename == file and not allowed(w, spec) then
			warnings[#warnings + 1] = w
		end
	end
	report(warnings, errors)
	if #errors > 0 then
		return nil, errors
	end
	local code, gen_err = tl.generate(result.ast, gen_target)
	if not code then
		return nil, { file .. ": " .. tostring(gen_err) }
	end
	return code, nil, result.type
end

local function fail(lines)
	for _, line in ipairs(lines) do
		io.stderr:write(line, "\n")
	end
end

if single.file then
	assert(single.to, "compile.lua: --file needs --to <file.lua>")
	local code, errors = compile(single.file, environments())
	if not code then
		fail(errors)
		os.exit(1)
	end
	write(single.to, code)
	print("compiled " .. single.file)
	os.exit(0)
end
assert(out_dir or check_only, "compile.lua: --out is required unless --check")

local list = {}
for line in io.stdin:lines() do
	if line ~= "" then
		list[#list + 1] = line
	end
end

local env_for = environments()
local checked = {}
-- sources before specs, so the spec environment can start from the sources'
for _, for_specs in ipairs({ false, true }) do
	for _, file in ipairs(list) do
		if is_spec(file) == for_specs then
			checked[file] = { compile(file, env_for) }
		end
	end
end

local failed = 0
for _, file in ipairs(list) do
	local code, errors, module_type = unpack(checked[file], 1, 3)
	if code then
		if not check_only then
			write(out_dir .. "/" .. file:gsub("%.tl$", ".lua"), code)
		end
		for _, hook in ipairs(hooks) do
			if hook.module then
				hook.module(file, module_type, context)
			end
		end
	else
		failed = failed + 1
		fail(errors)
	end
end
for _, hook in ipairs(hooks) do
	if hook.done then
		hook.done(write, check_only, context)
	end
end

if failed > 0 then
	io.stderr:write(("%d of %d Teal files failed\n"):format(failed, #list))
	os.exit(1)
end
print(("%d Teal files %s"):format(#list, check_only and "checked" or "compiled"))
