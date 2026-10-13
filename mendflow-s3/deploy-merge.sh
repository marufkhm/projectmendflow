#!/usr/bin/env bash
# Copy mendflow-s3/public → Desktop Mendflow SPA root for deploy-gcp.sh.
# Does NOT deploy. Does NOT touch api/.
#
# Variables:
#   MF_ROOT   Dest SPA root (must contain deploy-gcp.sh). Default: /Users/khm/Desktop/mendflow
#   MF_SRC    Source public dir. Default: directory of this script + /public
#   MF_BACKUP If 1 (default), backup index.html → index.html.pre-shell.bak before overwrite
#   MF_DRY    If 1, print actions only
#
# Usage:
#   export MF_ROOT=/Users/khm/Desktop/mendflow
#   ./mendflow-s3/deploy-merge.sh
#   cd "$MF_ROOT" && ./deploy-gcp.sh "Desktop shell: live API, no fake data"

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MF_SRC="${MF_SRC:-$SCRIPT_DIR/public}"
MF_ROOT="${MF_ROOT:-/Users/khm/Desktop/mendflow}"
MF_BACKUP="${MF_BACKUP:-1}"
MF_DRY="${MF_DRY:-0}"

run() {
  if [[ "$MF_DRY" == "1" ]]; then
    echo "DRY: $*"
  else
    "$@"
  fi
}

die() { echo "error: $*" >&2; exit 1; }

[[ -d "$MF_SRC" ]] || die "source not found: $MF_SRC (run npm run build in mendflow-osiris-mock and sync to public/)"
[[ -f "$MF_SRC/index.html" ]] || die "missing $MF_SRC/index.html"
[[ -d "$MF_ROOT" ]] || die "MF_ROOT not found: $MF_ROOT"
[[ -f "$MF_ROOT/deploy-gcp.sh" ]] || echo "warn: no deploy-gcp.sh in $MF_ROOT — copy will still run; deploy separately" >&2

echo "Merge shell → SPA"
echo "  SRC:  $MF_SRC"
echo "  DEST: $MF_ROOT"

if [[ "$MF_BACKUP" == "1" && -f "$MF_ROOT/index.html" ]]; then
  run cp "$MF_ROOT/index.html" "$MF_ROOT/index.html.pre-shell.bak"
  echo "  backed up index.html → index.html.pre-shell.bak"
fi

run mkdir -p "$MF_ROOT/assets"
if [[ "${MF_MERGE_INDEX:-0}" == "1" ]]; then
  run cp "$MF_SRC/index.html" "$MF_ROOT/index.html"
else
  echo "  skip index.html (prod uses pre-shell + shell-nav-only; set MF_MERGE_INDEX=1 to overwrite)"
fi
[[ -f "$MF_SRC/legacy-fragment.html" ]] && run cp "$MF_SRC/legacy-fragment.html" "$MF_ROOT/legacy-fragment.html"
for f in favicon.svg hero.jpg icons.svg; do
  [[ -f "$MF_SRC/$f" ]] && run cp "$MF_SRC/$f" "$MF_ROOT/$f"
done

# Replace hashed assets from this build (keep other files under assets/ if any)
if command -v rsync >/dev/null 2>&1; then
  run rsync -a --delete "$MF_SRC/assets/" "$MF_ROOT/assets/"
else
  run rm -rf "$MF_ROOT/assets"
  run mkdir -p "$MF_ROOT/assets"
  run cp -R "$MF_SRC/assets/." "$MF_ROOT/assets/"
fi

echo "Done. Next:"
echo "  cd \"$MF_ROOT\""
echo "  ./deploy-gcp.sh \"Desktop shell: live API, no fake data\""
echo "Do not run deploy from cloud."
echo ""
echo "IMPORTANT: Do NOT set MF_MERGE_INDEX=1 unless you intend to replace prod index.html"
echo "with the Vite stub. Prod must keep root index.html + shell-nav-only.js (same as mendflow.us)."
