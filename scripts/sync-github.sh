#!/usr/bin/env bash
# =============================================================================
# CostPilot — Automatic GitHub Sync Script
# =============================================================================
# Stages any local non-ignored changes, commits them with a concise summary
# listing modified files, and pushes to origin/main.
#
# Usage:
#   ./scripts/sync-github.sh           # Sync once right now
#   ./scripts/sync-github.sh --watch   # Watch continuously (every 15s) while editing
#   ./scripts/sync-github.sh --dry-run # Preview pending changes without pushing
# =============================================================================

set -euo pipefail

export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin:${PATH:-}"

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BRANCH="main"
LOCK_DIR="/tmp/costpilot-autosync.lock"

usage() {
  echo "Usage: ./scripts/sync-github.sh [--watch | --dry-run | --help]"
  echo "  --watch    Poll every 15s and auto-commit & push any saved changes to GitHub"
  echo "  --dry-run  Show what would be committed/pushed without modifying git"
  echo "  (default)  Run one sync cycle immediately"
}

sync_once() {
  local mode="${1:-run}"

  # Prevent overlapping executions (stale-lock recovery > 120s)
  if ! mkdir "$LOCK_DIR" 2>/dev/null; then
    if [ -d "$LOCK_DIR" ]; then
      local lock_age=$(( $(date +%s) - $(stat -f %m "$LOCK_DIR" 2>/dev/null || echo 0) ))
      if [ "$lock_age" -lt 120 ]; then
        return 0
      fi
      rmdir "$LOCK_DIR" 2>/dev/null || true
      mkdir "$LOCK_DIR" 2>/dev/null || return 0
    else
      return 0
    fi
  fi
  trap 'rmdir "$LOCK_DIR" 2>/dev/null || true' RETURN

  cd "$REPO_DIR"

  # Skip if another git operation is currently active
  if [ -e ".git/index.lock" ] || [ -e ".git/MERGE_HEAD" ] || [ -d ".git/rebase-merge" ] || [ -d ".git/rebase-apply" ]; then
    return 0
  fi

  local changes
  changes=$(git status --porcelain)
  if [ -n "$changes" ]; then
    if [ "$mode" = "--dry-run" ]; then
      echo "Pending changes to sync:"
      echo "$changes"
      return 0
    fi

    git add -A

    local total_changed changed_names commit_msg
    total_changed=$(git diff --cached --name-only | wc -l | tr -d ' ')
    changed_names=$(git diff --cached --name-only | while IFS= read -r f; do basename "$f"; done | head -n 3 | paste -sd "," - | sed 's/,/, /g')

    if [ -z "$changed_names" ]; then
      changed_names="project files"
    fi

    if [ "$total_changed" -gt 3 ]; then
      local extra=$((total_changed - 3))
      commit_msg="chore(auto-sync): update ${changed_names} (+${extra} more)"
    else
      commit_msg="chore(auto-sync): update ${changed_names}"
    fi

    if COSTPILOT_SKIP_HOOK=1 git commit -m "$commit_msg" >/dev/null; then
      echo "[$(date '+%H:%M:%S')] Committed ${total_changed} file(s): ${commit_msg}"
    fi
  fi

  local ahead
  ahead=$(git rev-list --count "origin/${BRANCH}..HEAD" 2>/dev/null || echo 1)
  if [ "$ahead" -gt 0 ]; then
    if [ "$mode" = "--dry-run" ]; then
      echo "Local branch is ${ahead} commit(s) ahead of origin/${BRANCH}."
      return 0
    fi

    if git push origin "$BRANCH"; then
      echo "[$(date '+%H:%M:%S')] Pushed ${ahead} commit(s) to origin/${BRANCH}"
    else
      echo "[$(date '+%H:%M:%S')] Push failed — attempting safe pull --rebase"
      if git pull --rebase --autostash origin "$BRANCH"; then
        git push origin "$BRANCH"
        echo "[$(date '+%H:%M:%S')] Rebased and pushed to origin/${BRANCH}"
      else
        git rebase --abort >/dev/null 2>&1 || true
        echo "[$(date '+%H:%M:%S')] ERROR: Rebase conflicted and was aborted safely" >&2
        return 1
      fi
    fi
  fi
}

case "${1:-}" in
  -h|--help)
    usage
    ;;
  --dry-run)
    sync_once "--dry-run"
    ;;
  --watch)
    echo "Watching ${REPO_DIR} for changes (syncing every 15s to origin/${BRANCH})... Press Ctrl+C to stop."
    while true; do
      sync_once "run" || true
      sleep 15
    done
    ;;
  "")
    sync_once "run"
    ;;
  *)
    usage
    exit 1
    ;;
esac
