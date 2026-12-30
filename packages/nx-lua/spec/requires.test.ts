import { describe, expect, it } from "vitest";
import { requiresIn } from "../src/graph/requires";

describe("requiresIn", () => {
  it("reads every call form Lua allows", () => {
    const text = [
      'local a = require("a.b")',
      "local b = require 'c.d'",
      'local c = require "e"',
      "local d = require [[f.g]]",
      'local e = require ( "h" )',
      'local type t = require("i.j")',
    ].join("\n");
    expect(requiresIn(text)).toEqual(["a.b", "c.d", "e", "f.g", "h", "i.j"]);
  });

  it("skips requires in comments and strings", () => {
    const text = [
      '-- require("line.comment")',
      '--[[ require("block.comment") ]]',
      '--[==[ require("level.comment") ]] still comment ]==]',
      'local s = "require(\\"in.string\\")"',
      "local l = [[ require('in.long.string') ]]",
      'local real = require("real")',
    ].join("\n");
    expect(requiresIn(text)).toEqual(["real"]);
  });

  it("skips a field or method named require, and computed names", () => {
    const text = 'x.require("no")\ny:require("no")\nrequire(name)\nrequire("a" .. b)\nrequire("yes")';
    expect(requiresIn(text)).toEqual(["yes"]);
  });

  it("keeps going after an escaped quote", () => {
    expect(requiresIn('local s = "a\\"b" require("after")')).toEqual(["after"]);
  });
});
