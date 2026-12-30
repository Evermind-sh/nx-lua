-- LuaJIT's built-in `bit` module (https://bitop.luajit.org/api.html). Every result is a signed 32-bit integer;
-- arguments are taken modulo 2^32.
local record bit
	tobit: function(x: number): integer
	tohex: function(x: number, n?: integer): string
	bnot: function(x: number): integer
	band: function(x: number, ...: number): integer
	bor: function(x: number, ...: number): integer
	bxor: function(x: number, ...: number): integer
	lshift: function(x: number, n: integer): integer
	rshift: function(x: number, n: integer): integer
	arshift: function(x: number, n: integer): integer
	rol: function(x: number, n: integer): integer
	ror: function(x: number, n: integer): integer
	bswap: function(x: number): integer
end

return bit
