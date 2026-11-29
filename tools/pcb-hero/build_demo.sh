#!/bin/sh
# Build everything the hero's live demo serves, from the sources named in demo-sources.env,
# and put it in static/hero-pcb/vm/:
#
#   1. the firmware for nerves_system_unkernel, once per version (mix firmware)
#   2. the disk image of the first version, and its boot snapshot (made in Node)
#   3. delta updates between the versions (fwup_delta)
#   4. the machine: jsnerves' nerves-vm.js, the board and the terminal, the unkernel
#      SDK and the system's boot loader (jsnerves' build_site.sh does 2 to 4)
#   5. the copy into the site (frame.html there is the site's own and stays)
#
# Usage:
#   tools/pcb-hero/build_demo.sh [work directory]
#
# The work directory (default: a new temporary one) gets the checkouts and build output; give
# one to keep them between runs. DEMO_OUT is where the result goes instead of the site's
# static/hero-pcb/vm.
#
# To build from what is on this machine instead of from the pins:
#   JSNERVES_DIR=<checkout>            a jsnerves checkout, used as it is
#   DEMO_FIRMWARE_FILES="a.fw b.fw"    built firmware, the first is the disk image's, with
#   DEMO_SYSTEM_DIR=<checkout>         the nerves_system_unkernel they were built with (the
#                                      firmware project's deps/nerves_system_unkernel)
#
# Needs on PATH: git, elixir and mix with the nerves_bootstrap archive, fwup, xdelta3, zip,
# unzip, node (24 or later) with npm, and mkfs.erofs with zstd. Where mkfs.erofs is missing
# or has no zstd (Ubuntu 24.04), the system's ci/mkfs.erofs is used, which runs Debian's in
# Docker.
set -eu

here=$(cd "$(dirname "$0")" && pwd)
. "$here/demo-sources.env"

if [ -z "${DEMO_FIRMWARE_FILES:-}" ] && [ -z "${FIRMWARE_REFS:-}" ]; then
  echo "build_demo.sh: demo-sources.env names no FIRMWARE_REFS; nothing to build"
  exit 0
fi
if [ -z "${JSNERVES_DIR:-}" ] && [ -z "${JSNERVES_REF:-}" ]; then
  echo "build_demo.sh: demo-sources.env names no JSNERVES_REF; nothing to build"
  exit 0
fi

for tool in git elixir mix fwup xdelta3 zip unzip node npm; do
  command -v "$tool" >/dev/null 2>&1 || { echo "build_demo.sh: $tool is not on PATH" >&2; exit 1; }
done

work=${1:-$(mktemp -d)}
mkdir -p "$work"
work=$(cd "$work" && pwd)
echo "Building in $work"

# checkout <repository> <ref> <directory>: that commit or tag, and nothing else of the history
checkout() {
  if [ ! -d "$3/.git" ]; then
    git init -q "$3"
    git -C "$3" remote add origin "$1"
  fi
  git -C "$3" remote set-url origin "$1"
  git -C "$3" fetch -q --depth 1 origin "$2"
  git -C "$3" checkout -q --detach --force FETCH_HEAD
}

jsnerves=${JSNERVES_DIR:-}
if [ -z "$jsnerves" ]; then
  echo "== jsnerves: $JSNERVES_REF"
  checkout "$JSNERVES_REPO" "$JSNERVES_REF" "$work/jsnerves"
  jsnerves="$work/jsnerves"
fi
[ -x "$jsnerves/build_site.sh" ] || { echo "build_demo.sh: $jsnerves has no build_site.sh" >&2; exit 1; }

firmwares=${DEMO_FIRMWARE_FILES:-}
system=${DEMO_SYSTEM_DIR:-}
built="local files:"
for fw in $firmwares; do built="$built $(basename "$fw")"; done
if [ -z "$firmwares" ]; then
  built="$FIRMWARE_REFS ($FIRMWARE_REPO)"
  mkdir -p "$work/fw"
  for ref in $FIRMWARE_REFS; do
    echo "== Firmware: $ref"
    checkout "$FIRMWARE_REPO" "$ref" "$work/firmware"
    (
      cd "$work/firmware"
      export MIX_TARGET=unkernel
      mix deps.get
      if ! mkfs.erofs --help 2>&1 | grep -q zstd; then
        PATH="$PWD/deps/nerves_system_unkernel/ci:$PATH"
        export PATH
      fi
      mix firmware
    )
    fw=$(ls "$work"/firmware/_build/unkernel_*/nerves/images/*.fw | head -n 1)
    name=$(echo "$ref" | tr '/' '_')
    cp "$fw" "$work/fw/$name.fw"
    firmwares="$firmwares $work/fw/$name.fw"
    # The loader and the SDK come from the system of the first version, the one in the
    # disk image: the SDK has to match the kernel the snapshot is made on.
    if [ -z "$system" ]; then
      system="$work/system"
      rm -rf "$system"
      mkdir -p "$system"
      cp -R "$work/firmware/deps/nerves_system_unkernel/priv" "$work/firmware/deps/nerves_system_unkernel/VERSION" "$system/"
    fi
  done
fi
[ -n "$system" ] || { echo "build_demo.sh: DEMO_FIRMWARE_FILES needs DEMO_SYSTEM_DIR" >&2; exit 1; }

site="$work/site"
rm -rf "$site"
# shellcheck disable=SC2086
"$jsnerves/build_site.sh" "$system" "$site" $firmwares

echo "== Copy into the site"
dst=${DEMO_OUT:-$here/../../static/hero-pcb/vm}
mkdir -p "$dst"
dst=$(cd "$dst" && pwd)
# everything but frame.html, the site's own page for the machine, is replaced
find "$dst" -mindepth 1 -maxdepth 1 ! -name frame.html -exec rm -rf {} +
# index.html is jsnerves' page for trying a build; the site has frame.html
rm -f "$site/index.html"
cp -R "$site"/. "$dst"/
echo "firmware $built" >> "$dst/VERSION"
[ -f "$dst/frame.html" ] || echo "warning: $dst/frame.html is missing (the page the machine runs in)" >&2
echo "copied $(du -sh "$dst" | cut -f1) into $dst"
cat "$dst/VERSION"
