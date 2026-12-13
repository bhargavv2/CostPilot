#!/usr/bin/env bash
# =============================================================================
# CostPilot Disaster Recovery (DR) — Encrypted Backup, Verify & Restore Script
# =============================================================================
# Usage:
#   ./scripts/dr-backup-restore.sh --backup [--dry-run]
#   ./scripts/dr-backup-restore.sh --verify <backup-file>
#   ./scripts/dr-backup-restore.sh --restore <backup-file> [--dry-run]
#
# Environment Variables:
#   DATABASE_URL          PostgreSQL connection string (required for DB ops)
#   DR_BACKUP_DIR         Local backup output folder (default: ./backups)
#   DR_BACKUP_PASSPHRASE  Optional passphrase for AES-256-CBC PBKDF2 encryption
#   DR_S3_BUCKET          Optional S3 URI (e.g. s3://costpilot-dr-backups/db/)
#   TERRAFORM_DIR         Terraform state directory (default: ./terraform)
# =============================================================================
set -euo pipefail

MODE="${1:-}"
TARGET_FILE=""
DRY_RUN="false"

shift || true
while [[ $# -gt 0 ]]; do
  case "$1" in
    --dry-run)
      DRY_RUN="true"
      shift
      ;;
    *)
      TARGET_FILE="$1"
      shift
      ;;
  esac
done

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
BACKUP_DIR="${DR_BACKUP_DIR:-${REPO_ROOT}/backups}"
TERRAFORM_DIR="${TERRAFORM_DIR:-${REPO_ROOT}/terraform}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"

checksum_cmd() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$@"
  else
    shasum -a 256 "$@"
  fi
}

check_checksum() {
  local sum_file="$1"
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum -c "$sum_file"
  else
    shasum -a 256 -c "$sum_file"
  fi
}

run_backup() {
  local dump_file="${BACKUP_DIR}/costpilot-db-${TIMESTAMP}.dump"
  local final_file="$dump_file"

  echo "[DR] Starting CostPilot Disaster Recovery backup at ${TIMESTAMP}..."

  if [[ "$DRY_RUN" == "true" ]]; then
    echo "[DR:DRY-RUN] Would create backup dir: ${BACKUP_DIR}"
    echo "[DR:DRY-RUN] Would run: pg_dump --format=custom --compress=9 --no-owner \$DATABASE_URL -f ${dump_file}"
    if [[ -n "${DR_BACKUP_PASSPHRASE:-}" ]]; then
      echo "[DR:DRY-RUN] Would encrypt ${dump_file} -> ${dump_file}.enc using AES-256-CBC (PBKDF2)"
      final_file="${dump_file}.enc"
    fi
    if [[ -f "${TERRAFORM_DIR}/terraform.tfstate" ]]; then
      echo "[DR:DRY-RUN] Would snapshot ${TERRAFORM_DIR}/terraform.tfstate -> ${BACKUP_DIR}/terraform-${TIMESTAMP}.tfstate"
    fi
    if [[ -n "${DR_S3_BUCKET:-}" ]]; then
      echo "[DR:DRY-RUN] Would upload ${final_file} to ${DR_S3_BUCKET} with --sse aws:kms"
    fi
    echo "[DR:DRY-RUN] Backup plan verified cleanly."
    exit 0
  fi

  mkdir -p "$BACKUP_DIR"

  if [[ -z "${DATABASE_URL:-}" ]]; then
    echo "[DR:ERROR] DATABASE_URL must be set for database backup." >&2
    exit 1
  fi

  pg_dump --format=custom --compress=9 --no-owner "$DATABASE_URL" -f "$dump_file"

  if [[ -n "${DR_BACKUP_PASSPHRASE:-}" ]]; then
    openssl enc -aes-256-cbc -salt -pbkdf2 -iter 100000 \
      -in "$dump_file" -out "${dump_file}.enc" \
      -pass env:DR_BACKUP_PASSPHRASE
    rm -f "$dump_file"
    final_file="${dump_file}.enc"
    echo "[DR] Encrypted database archive: ${final_file}"
  fi

  checksum_cmd "$final_file" > "${final_file}.sha256"
  echo "[DR] Generated SHA-256 checksum: ${final_file}.sha256"

  # Snapshot local Terraform state if present
  if [[ -f "${TERRAFORM_DIR}/terraform.tfstate" ]]; then
    local tf_snap="${BACKUP_DIR}/terraform-${TIMESTAMP}.tfstate"
    cp "${TERRAFORM_DIR}/terraform.tfstate" "$tf_snap"
    checksum_cmd "$tf_snap" > "${tf_snap}.sha256"
    echo "[DR] Snapshot Terraform state: ${tf_snap}"
  fi

  if [[ -n "${DR_S3_BUCKET:-}" ]]; then
    aws s3 cp "$final_file" "${DR_S3_BUCKET}" --sse aws:kms
    aws s3 cp "${final_file}.sha256" "${DR_S3_BUCKET}" --sse aws:kms
    echo "[DR] Uploaded encrypted backup + checksum to ${DR_S3_BUCKET}"
  fi

  echo "[DR] Backup completed: ${final_file}"
}

run_verify() {
  if [[ -z "$TARGET_FILE" || ! -f "$TARGET_FILE" ]]; then
    echo "[DR:ERROR] Specify an existing backup file to verify." >&2
    exit 1
  fi

  if [[ -f "${TARGET_FILE}.sha256" ]]; then
    check_checksum "${TARGET_FILE}.sha256"
    echo "[DR] SHA-256 checksum PASSED."
  else
    echo "[DR:WARN] No ${TARGET_FILE}.sha256 file found."
  fi

  if [[ "$TARGET_FILE" == *.enc ]]; then
    if [[ -z "${DR_BACKUP_PASSPHRASE:-}" ]]; then
      echo "[DR:ERROR] Set DR_BACKUP_PASSPHRASE to inspect encrypted archive contents." >&2
      exit 1
    fi
    openssl enc -d -aes-256-cbc -pbkdf2 -iter 100000 -in "$TARGET_FILE" -pass env:DR_BACKUP_PASSPHRASE | pg_restore --list >/dev/null
    echo "[DR] Encrypted archive decryption + pg_restore header check PASSED."
  else
    pg_restore --list "$TARGET_FILE" >/dev/null
    echo "[DR] Archive pg_restore table-of-contents check PASSED."
  fi
}

run_restore() {
  if [[ -z "$TARGET_FILE" ]]; then
    echo "[DR:ERROR] Specify backup file path: --restore <file>" >&2
    exit 1
  fi

  if [[ "$DRY_RUN" == "true" ]]; then
    echo "[DR:DRY-RUN] Would verify SHA-256 and restore ${TARGET_FILE} into \$DATABASE_URL using pg_restore --clean --if-exists --no-owner"
    exit 0
  fi

  if [[ ! -f "$TARGET_FILE" || -z "${DATABASE_URL:-}" ]]; then
    echo "[DR:ERROR] Backup file missing or DATABASE_URL unset." >&2
    exit 1
  fi

  run_verify "$TARGET_FILE"

  if [[ "$TARGET_FILE" == *.enc ]]; then
    openssl enc -d -aes-256-cbc -pbkdf2 -iter 100000 -in "$TARGET_FILE" -pass env:DR_BACKUP_PASSPHRASE \
      | pg_restore --clean --if-exists --no-owner -d "$DATABASE_URL"
  else
    pg_restore --clean --if-exists --no-owner -d "$DATABASE_URL" "$TARGET_FILE"
  fi

  echo "[DR] Database restore completed successfully."
}

case "$MODE" in
  --backup)
    run_backup
    ;;
  --verify)
    run_verify
    ;;
  --restore)
    run_restore
    ;;
  *)
    echo "Usage: $0 {--backup|--verify <file>|--restore <file>} [--dry-run]" >&2
    exit 1
    ;;
esac
