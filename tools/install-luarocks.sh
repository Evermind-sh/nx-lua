#!/usr/bin/env bash
# Builds and installs a pinned LuaRocks for LuaJIT, for CI and the release workflow (and any Linux machine whose
# package manager ships an older one).
#
#   tools/install-luarocks.sh [<prefix>]     default prefix: /usr/local (needs sudo there)
#
# Ubuntu's luarocks package is 3.8, and LuaRocks before 3.12 loads a rockspec it downloads as Lua bytecode on Lua 5.1
# and LuaJIT, which runs whatever the file holds. The tarball's SHA-256 is pinned here: a changed download fails.
# Needs luajit and its headers (Ubuntu: luajit libluajit-5.1-dev), curl, make and unzip.
set -euo pipefail
version=3.13.0
sha256=245bf6ec560c042cb8948e3d661189292587c5949104677f1eecddc54dbe7e37
prefix="${1:-/usr/local}"
mkdir -p "$prefix" 2> /dev/null || true
sudo=""
if [ ! -w "$prefix" ] && [ "$(id -u)" != 0 ]; then sudo=sudo; fi
if command -v luarocks > /dev/null && luarocks --version | head -1 | grep -q " $version\$"; then
  echo "install-luarocks: $version is already installed"
  exit 0
fi
scratch="$(mktemp -d)"
trap 'rm -rf "$scratch"' EXIT
cd "$scratch"
curl -fsSLo luarocks.tar.gz "https://luarocks.github.io/luarocks/releases/luarocks-$version.tar.gz"
echo "$sha256  luarocks.tar.gz" | sha256sum -c - > /dev/null 2>&1 \
  || echo "$sha256  luarocks.tar.gz" | shasum -a 256 -c - > /dev/null \
  || {
    echo "install-luarocks: luarocks-$version.tar.gz does not match its pinned SHA-256" >&2
    exit 1
  }
tar -xzf luarocks.tar.gz
cd "luarocks-$version"
luajit_dir="$(dirname "$(dirname "$(command -v luajit)")")"
./configure --prefix="$prefix" --with-lua="$luajit_dir" --lua-version=5.1 > configure.log 2>&1 || {
  cat configure.log >&2
  exit 1
}
make > make.log 2>&1 || {
  cat make.log >&2
  exit 1
}
$sudo make install > /dev/null
"$prefix/bin/luarocks" --version | head -1
