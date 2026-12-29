#!/bin/sh
# Builds the files Sine loads from the per-feature parts in src/:
#   zia.uc.js                  src/js
#   chrome.css                 src/css
#   ai-sidebar/ai-sidebar.js   src/ai-sidebar/js
#   ai-sidebar/ai-sidebar.css  src/ai-sidebar/css
#
#   scripts/build.sh          rebuild them all
#   scripts/build.sh --check  fail if any of them doesn't match src/
set -eu
cd "$(dirname "$0")/.."

build() {
  LC_ALL=C ls "src/$1"/*."$2" | while IFS= read -r part; do cat "$part"; done
}

check() {
  build "$1" "$2" | cmp -s - "$3" || { echo "$3 doesn't match src/$1; run scripts/build.sh" >&2; status=1; }
}

if [ "${1:-}" = "--check" ]; then
  status=0
  check js js zia.uc.js
  check css css chrome.css
  check ai-sidebar/js js ai-sidebar/ai-sidebar.js
  check ai-sidebar/css css ai-sidebar/ai-sidebar.css
  exit "$status"
fi

build js js > zia.uc.js
build css css > chrome.css
build ai-sidebar/js js > ai-sidebar/ai-sidebar.js
build ai-sidebar/css css > ai-sidebar/ai-sidebar.css
echo "Built zia.uc.js, chrome.css and the AI sidebar from src/"
