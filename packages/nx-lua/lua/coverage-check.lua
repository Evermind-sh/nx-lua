-- Merges a project's LuaCov shards, reports its line coverage and fails under the threshold. The test executor runs it
-- after the specs under `-c coverage`:
--
--   lua coverage-check.lua --root <project root> --prefix <counted dir> --out <dir> [--teal] [--threshold <percent>]
--                          [--exclude-dir <dir>]... [--reason-check <file.lua>] --stats <shard file>...
--
-- Counts every Lua file under <counted dir> (the project's compiled mirror, or its root for plain Lua), modules no spec
-- loads included, minus the --exclude-dir folders (workspace paths: nested projects, the spec folder). With --teal, a
-- file counts only if it has a .tl source, and missed lines are reported against that source (tl keeps line numbers).
-- Writes the merged stats and LuaCov's report to <out>.
--
-- Files that can't be unit tested are listed, each with a reason, in a `coverage.lua` at the project root:
--
--   return { exclude = { ["main.tl"] = "entry point; covered by the e2e specs", ["views/"] = "drawing code" } }
--
-- A path ending in / excludes a whole folder, and "./" the whole project.
--
-- With --reason-check, that Lua file returns a function called as check(path, reason, project_root) for each exclusion,
-- from the workspace root: it returns nothing to accept the reason, or a message saying what is wrong with it. Every
-- exclusion is checked, and the run fails, listing each message, before any coverage is counted. A workspace whose
-- reasons name the end-to-end spec that covers the file can check that the spec exists, say.
local root, prefix, out, teal, threshold = nil, nil, nil, false, 0
local exclude_dirs, shards, reason_check = {}, {}, nil
local i = 1
while i <= #arg do
	local a = arg[i]
	local function value()
		i = i + 1
		return assert(arg[i], a .. " needs a value")
	end
	if a == "--root" then
		root = value():gsub("/$", "")
	elseif a == "--prefix" then
		prefix = value():gsub("/$", "") .. "/"
	elseif a == "--out" then
		out = value():gsub("/$", "")
	elseif a == "--teal" then
		teal = true
	elseif a == "--threshold" then
		threshold = assert(tonumber((value())), "--threshold needs a number")
	elseif a == "--exclude-dir" then
		exclude_dirs[#exclude_dirs + 1] = value():gsub("/$", "")
	elseif a == "--reason-check" then
		reason_check = value()
	elseif a == "--stats" then
		shards[#shards + 1] = value()
	else
		error("coverage-check.lua: unknown argument " .. a)
	end
	i = i + 1
end
assert(root and prefix and out, "coverage-check.lua: --root, --prefix and --out are required")
assert(#shards > 0, "coverage-check.lua: no LuaCov stats to check")
if prefix == "./" then
	prefix = ""
end

local function exists(path)
	local f = io.open(path)
	if f then
		f:close()
	end
	return f ~= nil
end

local function escape(s)
	return (s:gsub("[%^%$%(%)%%%.%[%]%*%+%-%?]", "%%%0"))
end

-- the source a counted file came from
local function source(filename)
	local path = filename:sub(#prefix + 1)
	path = root == "." and path or (root .. "/" .. path)
	return teal and (path:gsub("%.lua$", ".tl")) or path
end

-- the counted file a project-relative source path compiles to
local function counted(path)
	return prefix .. (teal and (path:gsub("%.tl$", ".lua")) or path)
end

local excluded = {}
local config = (root == "." and "" or root .. "/") .. "coverage.lua"
if exists(config) then
	local conf = assert(loadfile(config))()
	local entries = {}
	for path, reason in pairs(conf.exclude or {}) do
		assert(type(reason) == "string" and reason ~= "", config .. ": " .. path .. " needs a reason")
		local full = (root == "." and "" or root .. "/") .. path
		assert(path == "./" or exists(full:gsub("/$", "")), config .. ": " .. path .. " does not exist")
		entries[#entries + 1] = { path = path, reason = reason, full = full }
	end
	-- the same order every run, so the messages are too
	table.sort(entries, function(a, b)
		return a.path < b.path
	end)
	if reason_check then
		local check = assert(dofile(reason_check), reason_check .. " must return a function")
		assert(type(check) == "function", reason_check .. " must return a function")
		local problems = {}
		for _, e in ipairs(entries) do
			local ok, message = pcall(check, e.path, e.reason, root)
			if not ok then
				problems[#problems + 1] = ("%s: %s: %s failed: %s"):format(config, e.path, reason_check, tostring(message))
			elseif message ~= nil and message ~= true then
				problems[#problems + 1] = ("%s: %s: %s"):format(config, e.path, tostring(message))
			end
		end
		if #problems > 0 then
			for _, p in ipairs(problems) do
				io.stderr:write(p, "\n")
			end
			io.stderr:write(("%s: %d of %d exclusion reasons rejected\n"):format(root, #problems, #entries))
			os.exit(1)
		end
	end
	for _, e in ipairs(entries) do
		if e.path == "./" then
			print(("%s: excluded from line coverage (%s)"):format(root, e.reason))
			os.exit(0)
		elseif e.path:sub(-1) == "/" then
			exclude_dirs[#exclude_dirs + 1] = e.full:sub(1, -2)
		else
			excluded[counted(e.path)] = true
		end
	end
end

-- Sum the shards' hit counts line by line.
local luacov_stats = require("luacov.stats")
local merged = {}
for _, path in ipairs(shards) do
	for file, lines in pairs(assert(luacov_stats.load(path), "cannot read " .. path)) do
		local into = merged[file] or { max = 0, max_hits = 0 }
		merged[file] = into
		into.max = math.max(into.max, lines.max)
		for n = 1, lines.max do
			if lines[n] then
				into[n] = (into[n] or 0) + lines[n]
				into.max_hits = math.max(into.max_hits, into[n])
			end
		end
	end
end
local stats = out .. "/luacov.stats.out"
luacov_stats.save(stats, merged)

local reporter = require("luacov.reporter")
local Check = setmetatable({}, reporter.ReporterBase)
Check.__index = Check

local missed, files, total_hit, total_miss = {}, {}, 0, 0

function Check:on_file_error(filename, kind, message)
	error(("%s: %s error: %s"):format(filename, kind, message))
end

function Check:on_mis_line(filename, lineno)
	local list = missed[filename] or {}
	missed[filename] = list
	list[#list + 1] = lineno
end

function Check:on_end_file(filename, hits, miss)
	files[#files + 1] = { name = filename, hits = hits, miss = miss }
	total_hit, total_miss = total_hit + hits, total_miss + miss
end

local conf = require("luacov.runner").load_config({
	statsfile = stats,
	reportfile = out .. "/luacov.report.out",
	include = { "^" .. escape(prefix) },
	includeuntestedfiles = { prefix == "" and "." or prefix:sub(1, -2) },
})
local check = assert(Check:new(conf))

local function in_excluded_dir(src)
	for _, dir in ipairs(exclude_dirs) do
		if dir == "." or src:sub(1, #dir + 1) == dir .. "/" then
			return true
		end
	end
	return false
end

local kept = {}
for _, f in ipairs(check:files()) do
	local src = source(f)
	if f:sub(-4) == ".lua" and not excluded[f] and not in_excluded_dir(src) and (not teal or exists(src)) then
		kept[#kept + 1] = f
	end
end
check._files = kept
check:run()

for _, f in ipairs(files) do
	if f.miss > 0 then
		io.stderr:write(
			("%s: %d of %d lines missed: %s\n"):format(
				source(f.name),
				f.miss,
				f.hits + f.miss,
				table.concat(missed[f.name], ", ")
			)
		)
	end
end
local total = total_hit + total_miss
local pct = total == 0 and 100 or total_hit / total * 100
print(("%s: %.2f%% line coverage (%d of %d lines, %d files)"):format(root, pct, total_hit, total, #files))
if pct < threshold then
	io.stderr:write(("%s: line coverage %.2f%% is under the threshold of %g%%\n"):format(root, pct, threshold))
	os.exit(1)
end
