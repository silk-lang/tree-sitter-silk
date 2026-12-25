#!/bin/sh
# Parses every Silk source in a silk-lang/silk checkout and fails on any ERROR or MISSING node.
#
# Usage: sh script/parse-silk.sh [path-to-silk-checkout]   (default: ../silk)
set -eu

silk=${1:-../silk}
list=$(mktemp)
trap 'rm -f "$list"' EXIT

find "$silk" \( -name build -o -name '.*' -not -name . -not -name .. \) -prune -o -name '*.silk' -print \
  | sort > "$list"
[ -s "$list" ] || { echo "No Silk sources in $silk" >&2; exit 1; }

echo "Parsing $(wc -l < "$list" | tr -d ' ') files from $silk"
tree-sitter parse --quiet --stat --paths "$list"
