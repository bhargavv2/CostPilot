#!/usr/bin/env bash
# =============================================================================
# CostPilot — Automatic GitHub Sync Script
# =============================================================================
# Stages any local non-ignored changes, commits them with a concise summary
# listing modified files, and pushes to origin/main.
# Triggered automatically every 20s by macOS LaunchAgent (com.costpilot.autosync)
# or manually via: ./scripts/sync-github.sh
# =============================================================================

set -euo pipefail

if [[ "${1:-}" == "-h" || "${1:-}" == "--help" ]]; then
  echo "Usage: ./scripts/sync-github.sh [--dry-run]"
  echo "Automatically commits any pending changes in ~/Downloads/costpilot and pushes to GitHub origin/main."
  exit 0
fi

export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin:${PATH:-}"

REPO_DIR="/Users/bhargav_29/Downloads/costpilot"
BRANCH="main"
LOG_FILE="${HOME}/Library/Logs/costpilot-autosync.log"
LOCK_DIR="/tmp/costpilot-autosync.lock"

mkdir -p "$(dirname "$LOG_FILE")"

# Ensure single execution instance (with stale-lock recovery > 120s)
if ! mkdir "$LOCK_DIR" 2>/dev/null; then
  if [ -d "$LOCK_DIR" ]; then
    LOCK_AGE=$(( $(date +%s) - $(stat -f %m "$LOCK_DIR" 2>/dev/null || echo 0) ))
    if [ "$LOCK_AGE" -lt 120 ]; then
      exit 0
    fi
    rmdir "$LOCK_DIR" 2>/dev/null || true
    mkdir "$LOCK_DIR" 2>/dev/null || exit 0
  else
    exit 0
  fi
fi
trap 'rmdir "$LOCK_DIR" 2>/dev/null || true' EXIT

log() {
  echo "[$(date '+%Y-%m-%d %H:%M:%S')] $*" >> "$LOG_FILE"
}

cd "$REPO_DIR"

# Skip if another git operation is currently active
if [ -e ".git/index.lock" ] || [ -e ".git/MERGE_HEAD" ] || [ -d ".git/rebase-merge" ] || [ -d ".git/rebase-apply" ]; then
  exit 0
fi

# Keep log file bounded (~256 KB max)
if [ -f "$LOG_FILE" ] && [ "$(wc -c < "$LOG_FILE")" -gt 262144 ]; then
  tail -n 200 "$LOG_FILE" > "${LOG_FILE}.tmp" && mv "${LOG_FILE}.tmp" "$LOG_FILE"
fi

# 1. Commit local changes if any exist
CHANGES=$(git status --porcelain)
if [ -n "$CHANGES" ]; then
  if [[ "${1:-}" == "--dry-run" ]]; then
    echo "Pending changes to sync:"
    echo "$CHANGES"
    exit 0
  fi

  git add -A

  TOTAL_CHANGED=$(git diff --cached --name-only | wc -l | tr -d ' ')
  CHANGED_NAMES=$(git diff --cached --name-only | while IFS= read -r f; do basename "$f"; done | head -n 3 | paste -sd "," - | sed 's/,/, /g')

  if [ -z "$CHANGED_NAMES" ]; then
    CHANGED_NAMES="project files"
  fi

  if [ "$TOTAL_CHANGED" -gt 3 ]; then
    EXTRA=$((TOTAL_CHANGED - 3))
    COMMIT_MSG="chore(auto-sync): update ${CHANGED_NAMES} (+${EXTRA} more)"
  else
    COMMIT_MSG="chore(auto-sync): update ${CHANGED_NAMES}"
  fi

  if COSTPILOT_SKIP_HOOK=1 git commit -m "$COMMIT_MSG" >/dev/null 2>&1; then
    log "Committed ${TOTAL_CHANGED} file(s): ${COMMIT_MSG}"
  fi
fi

# 2. Push whenever local branch is ahead of origin
AHEAD=$(git rev-list --count "origin/${BRANCH}..HEAD" 2>/dev/null || echo 1)
if [ "$AHEAD" -gt 0 ]; then
  if [[ "${1:-}" == "--dry-run" ]]; then
    echo "Local branch is ${AHEAD} commit(s) ahead of origin/${BRANCH}."
    exit 0
  fi

  if git push origin "$BRANCH" >> "$LOG_FILE" 2>&1; then
    log "Pushed ${AHEAD} commit(s) to origin/${BRANCH}"
  else
    log "Push failed — attempting safe pull --rebase"
    if git pull --rebase --autostash origin "$BRANCH" >> "$LOG_FILE" 2>&1; then
      if git push origin "$BRANCH" >> "$LOG_FILE" 2>&1; then
        log "Rebased and pushed successfully to origin/${BRANCH}"
      else
        log "ERROR: Push after rebase failed"
        exit 1
      fi
    else
      # Never leave the working tree stranded in a mid-rebase state
      git rebase --abort >/dev/null 2>&1 || true
      log "ERROR: Rebase conflicted and was aborted safely"
      exit 1
    fi
  fi
fi
