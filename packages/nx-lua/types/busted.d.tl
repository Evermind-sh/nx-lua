-- The busted globals specs use (https://lunarmodules.github.io/busted/). Assertions come from luassert:
-- `local assert = require("luassert")` (luassert.d.tl).
global describe: function(name: string, body: function())
global it: function(name: string, body: function())
global pending: function(name: string, body?: function())
global before_each: function(body: function())
global after_each: function(body: function())
global setup: function(body: function())
global teardown: function(body: function())
