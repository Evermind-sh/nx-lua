-- busted helper for the test executor (`busted --helper=<this file>`), configured by environment variables so busted's
-- own arguments stay as they are:
--
--   NX_LUA_HELPERS            the workspace's own helpers, one path a line, each run with dofile first
--   NX_LUA_COVERAGE_STATS     when set, start LuaCov writing its hit counts to this file
--   NX_LUA_COVERAGE_INCLUDE   Lua patterns of the files to count, one a line
--   NX_LUA_COVERAGE_EXCLUDE   Lua patterns of the files not to count, one a line
local function lines(name)
	local out = {}
	for line in (os.getenv(name) or ""):gmatch("[^\n]+") do
		out[#out + 1] = line
	end
	return out
end

for _, helper in ipairs(lines("NX_LUA_HELPERS")) do
	dofile(helper)
end

local stats = os.getenv("NX_LUA_COVERAGE_STATS")
if stats and stats ~= "" then
	require("luacov.runner").init({
		statsfile = stats,
		include = lines("NX_LUA_COVERAGE_INCLUDE"),
		exclude = lines("NX_LUA_COVERAGE_EXCLUDE"),
	})
end
