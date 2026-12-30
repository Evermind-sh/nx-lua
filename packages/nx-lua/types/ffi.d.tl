-- LuaJIT's built-in `ffi` module (https://luajit.org/ext_ffi_api.html), the common calls. A cdata value comes back as
-- `any`; cast it to a record or array type where it is made.
local record ffi
	new: function(ct: string, n?: integer): any
	copy: function(dst: any, src: any, len?: integer)
	fill: function(dst: any, len: integer, c?: integer)
	sizeof: function(ct: any): integer
	-- C declarations, once per Lua state (a struct declared twice is an error).
	cdef: function(def: string)
	typeof: function(ct: string): any
	cast: function(ct: string, value: any): any
	string: function(ptr: any, len?: integer): string
	errno: function(): integer
	os: string
	arch: string
	-- The C library's symbols; cast it to a record of the functions declared with cdef.
	C: any
end

return ffi
