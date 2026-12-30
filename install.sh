#!/bin/sh
# Installs Pebble Sky on a Mac, or updates it to the latest release:
#   curl -fsSL https://raw.githubusercontent.com/adiG792/pebble-sky/main/install.sh | sh
#
# It downloads the app from the release page, compares it with the release's
# checksum, puts it in Applications and opens it. It never asks for a password.
#   --no-open          don't open it afterwards
#   --version 0.11.0   a certain version
#   --folder PATH      somewhere else than Applications
set -eu

repo="https://github.com/adiG792/pebble-sky"
name="Pebble Sky"

say() { printf '%s\n' "$*"; }
fail() {
  printf '%s\n' "$*" >&2
  exit 1
}

# Everything is in a function, so half a download of this script does nothing.
main() {
  open=yes
  version=
  folder=/Applications
  while [ $# -gt 0 ]; do
    case "$1" in
    --no-open) open= ;;
    --version)
      [ $# -gt 1 ] || fail "Give a version, such as --version 0.11.0."
      version=${2#v}
      shift
      ;;
    --folder)
      [ $# -gt 1 ] || fail "Give a folder, such as --folder ~/Applications."
      folder=$2
      shift
      ;;
    *) fail "Unknown option $1." ;;
    esac
    shift
  done

  [ "$(uname -s)" = Darwin ] ||
    fail "This is for a Mac. On Windows use install.ps1. For Linux, see $repo#run-it-from-source."
  system=$(sw_vers -productVersion)
  [ "${system%%.*}" -ge 13 ] || fail "$name needs macOS 13 or later. This is $system."
  arch=x64
  # A terminal that runs in Rosetta says x86_64 on Apple silicon too.
  if [ "$(uname -m)" = arm64 ] || [ "$(sysctl -in sysctl.proc_translated 2>/dev/null)" = 1 ]; then
    arch=arm64
  fi

  if [ -z "$version" ]; then
    latest=$(curl -fsSLI -o /dev/null -w '%{url_effective}' "$repo/releases/latest") ||
      fail "Couldn't reach GitHub. Check your connection and try again."
    version=${latest##*/v}
  fi
  case "$version" in
  [0-9]*.[0-9]*.[0-9]*) ;;
  *) fail "Couldn't find the latest version. Download it from $repo/releases." ;;
  esac

  work=$(mktemp -d)
  trap 'rm -rf "$work"' EXIT
  trap 'exit 1' HUP INT TERM
  file="Pebble-Sky-$version-mac-$arch.zip"
  files="$repo/releases/download/v$version"
  say "Downloading $name ${version}…"
  curl -fL --progress-bar -o "$work/$file" "$files/$file" ||
    fail "The download didn't work. Try again, or get it from $repo/releases."
  curl -fsSL -o "$work/sums" "$files/SHA256SUMS.txt" ||
    fail "Couldn't get the checksum, so nothing was installed."
  expected=$(awk -v file="$file" '$2 == file || $2 == "*" file { print $1 }' "$work/sums")
  actual=$(shasum -a 256 "$work/$file" | cut -d ' ' -f 1)
  if [ -z "$expected" ] || [ "$expected" != "$actual" ]; then
    fail "The download doesn't match its checksum, so nothing was installed. Try again."
  fi

  mkdir "$work/app"
  ditto -x -k "$work/$file" "$work/app"
  app="$work/app/$name.app"
  codesign --verify --deep --strict "$app" 2>/dev/null ||
    fail "The app in the download is damaged, so nothing was installed."

  if pgrep -xq "$name"; then
    fail "$name is open. Quit it, then run this again."
  fi
  if [ "$folder" = /Applications ] && [ ! -w "$folder" ]; then
    folder="$HOME/Applications"
  fi
  mkdir -p "$folder"
  # The old one only goes once the new one is in place.
  if [ -e "$folder/$name.app" ]; then
    mv "$folder/$name.app" "$work/old.app"
  fi
  if ! mv "$app" "$folder/$name.app"; then
    [ ! -e "$work/old.app" ] || mv "$work/old.app" "$folder/$name.app"
    fail "Couldn't write to $folder."
  fi

  say "$name $version is in $folder."
  if [ -n "$open" ]; then
    open "$folder/$name.app"
    say "It shows you around now."
  fi
}

main "$@"
