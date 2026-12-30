-- luassert, the assertion library busted bundles (https://lunarmodules.github.io/luassert/). The common forms; open an
-- issue or a pull request for one that is missing.
local interface Compare
	equal: function(expected: any, actual: any, message?: string)
	same: function(expected: any, actual: any, message?: string)
	near: function(expected: number, actual: number, tolerance: number, message?: string)
	truthy: function(value: any, message?: string)
	falsy: function(value: any, message?: string)
end

local interface Is
	is_true: function(value: any, message?: string)
	is_false: function(value: any, message?: string)
	is_nil: function(value: any, message?: string)
	is_not_nil: function(value: any, message?: string)
	is_table: function(value: any, message?: string)
	is_number: function(value: any, message?: string)
	is_string: function(value: any, message?: string)
	is_function: function(value: any, message?: string)
end

local record Luassert
	is Compare, Is
	are: Compare
	are_not: Compare
	is_not: Compare
	has_error: function(fn: function, err?: any, message?: string)
	has_no_error: function(fn: function, message?: string)
	error_matches: function(fn: function, pattern: string, init?: integer, plain?: boolean, message?: string)
	matches: function(pattern: string, actual: string, message?: string)
	metamethod __call: function(self: Luassert, value: any, message?: string): any
end

local assert: Luassert
return assert
