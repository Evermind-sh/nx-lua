-- Loads (compiles, without running) each Lua file named on stdin, one path a line, with the interpreter's own
-- `loadfile`, and prints `<path>\t<error>` for each that fails. That catches what a type check can't see: syntax the
-- interpreter rejects and the limits only its parser enforces (LuaJIT's 60 upvalues and 200 locals per function).
-- Always exits 0; the load-check executor reads the report.
for path in io.stdin:lines() do
	if path ~= "" then
		local _, err = loadfile(path)
		if err then
			io.stdout:write(path, "\t", (tostring(err):gsub("[\r\n]+", " ")), "\n")
		end
	end
end
