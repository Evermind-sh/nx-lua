#!/usr/bin/env bash
# Installs the pinned Lua tools the specs and the smoke test run into lua_modules/ (a LuaRocks tree for this checkout):
# tl (the Teal compiler), busted (specs) and luacov (coverage). Needs luajit and luarocks on the PATH. Safe to run
# again: a rock already at its version is skipped.
set -euo pipefail
cd "$(dirname "$0")/.."
for tool in luajit luarocks; do
  command -v "$tool" > /dev/null || {
    echo "setup: $tool is not on the PATH" >&2
    exit 1
  }
done
luajit_dir="$(dirname "$(dirname "$(command -v luajit)")")"
luarocks="luarocks --tree lua_modules --lua-version 5.1 --lua-dir $luajit_dir"
rock() {
  $luarocks show "$1" 2> /dev/null | grep -q "^$1 $2" && return
  $luarocks install "$1" "$2"
}
rock tl 0.24.8
rock busted 2.3.0
rock luacov 0.17.0
echo "setup: done"
