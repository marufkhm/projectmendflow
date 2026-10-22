#!/usr/bin/env bash
# Grind target: every shell nav section has comfort CSS coverage in repo.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

CSS=(
  css/shell-comfort-sections.css
  css/shell-nav-only.css
  css/projects.css
  css/chat.css
  css/feed.css
  css/right-rail-mock.css
)
HTML=index.html

fail=0
need_in_css() {
  local label="$1"
  local pattern="$2"
  local found=0
  for f in "${CSS[@]}"; do
    if rg -q "$pattern" "$f" 2>/dev/null; then
      found=1
      break
    fi
  done
  if [[ "$found" -eq 0 ]]; then
    echo "FAIL: $label — no match for /$pattern/ in shell comfort CSS"
    fail=1
  else
    echo "OK:   $label"
  fi
}

echo "=== verify-shell-comfort ==="

for id in workspaceView internshipsView growthView coursesView eventsView ideasView connectView chatsView projectsView clientProfileView; do
  if ! rg -q "id=\"$id\"" "$HTML"; then
    echo "FAIL: missing #$id in index.html"
    fail=1
  fi
done

need_in_css "page-shell padding" 'mf-desktop-shell-nav \.page-shell'
need_in_css "app-content max-width" 'mf-desktop-shell-nav \.app-content'
need_in_css "section panel padding" 'section-view\.panel'
need_in_css "feed grid" 'workspace-grid-feed'
need_in_css "right rail mock" 'mf-right-rail-mock'
need_in_css "career catalog" 'career-catalog'
need_in_css "network catalog" 'net-catalog'
need_in_css "events catalog" 'ev-catalog'
need_in_css "courses catalog" 'crs-catalog'
need_in_css "ideas catalog" 'fr-catalog'
need_in_css "growth view" 'growth-view'
need_in_css "projects pw-workspace" 'projectsView\.pw-workspace|#projectsView\.pw-workspace'
need_in_css "chats msg-view" 'chatsView\.msg-view|#chatsView\.msg-view'
need_in_css "profile clientProfileView" 'clientProfileView'
need_in_css "discussions/articles" 'discussions-view'

if rg -q 'shell-comfort-sections\.css' index.html; then
  echo "OK:   index links shell-comfort-sections.css"
else
  echo "FAIL: index.html missing shell-comfort-sections.css link"
  fail=1
fi

if [[ "$fail" -ne 0 ]]; then
  echo "=== verify-shell-comfort: FAILED ==="
  exit 1
fi
echo "=== verify-shell-comfort: PASSED ==="
