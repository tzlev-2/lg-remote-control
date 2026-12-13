#!/usr/bin/env bash
set -euo pipefail

binary=$1
bundle=.scriptc/bundle
mkdir -p "$bundle/ui"
cp "$binary" "$bundle/"
cp -R packages/webos-remote-ui/build/. "$bundle/ui/"
cp docs/binary-readme.txt "$bundle/README.txt"
printf '\nגרסת מקור (SHA) %s\n' "$GITHUB_SHA" >> "$bundle/README.txt"
