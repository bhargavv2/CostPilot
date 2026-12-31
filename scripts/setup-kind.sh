#!/usr/bin/env bash
# ============================================================
# CostPilot — kind Cluster Setup Script
# ============================================================
# Creates a local Kubernetes cluster using kind, builds Docker
# images, loads them, and applies all manifests.
#
# Prerequisites: docker, kind, kubectl
# Usage: ./scripts/setup-kind.sh
# ============================================================

set -euo pipefail

# ── Colors ───────────────────────────────────────────────────
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

CLUSTER_NAME="costpilot"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"

# ── Helper functions ─────────────────────────────────────────
info()    { echo -e "${BLUE}[INFO]${NC}  $*"; }
success() { echo -e "${GREEN}[OK]${NC}    $*"; }
warn()    { echo -e "${YELLOW}[WARN]${NC}  $*"; }
error()   { echo -e "${RED}[ERROR]${NC} $*" >&2; }

die() {
    error "$@"
    exit 1
}

check_command() {
    if ! command -v "$1" &>/dev/null; then
        die "'$1' is required but not installed. See: $2"
    fi
}

if [ "${1:-}" = "--resilience-test" ]; then
    info "Measuring Kubernetes pod termination & Ready recovery time..."
    TARGET_POD=$(kubectl -n costpilot get pods -l app.kubernetes.io/component=web -o jsonpath='{.items[0].metadata.name}' 2>/dev/null || true)
    [ -n "${TARGET_POD}" ] || die "No costpilot-web pod running in namespace costpilot"
    START_NS=$(python3 -c 'import time; print(time.monotonic())')
    kubectl -n costpilot delete pod "${TARGET_POD}" --wait=false
    kubectl -n costpilot rollout status deployment/costpilot-web --timeout=120s
    END_NS=$(python3 -c 'import time; print(time.monotonic())')
    RECOVERY_S=$(python3 -c "print(f'{float(${END_NS}) - float(${START_NS}):.2f}')")
    success "Pod ${TARGET_POD} replaced & Ready in ${RECOVERY_S}s"
    exit 0
fi

# ── Preflight checks ────────────────────────────────────────
info "Running preflight checks…"

check_command docker   "https://docs.docker.com/get-docker/"
check_command kind     "https://kind.sigs.k8s.io/docs/user/quick-start/#installation"
check_command kubectl  "https://kubernetes.io/docs/tasks/tools/"

# Verify Docker daemon is running
if ! docker info &>/dev/null; then
    die "Docker daemon is not running. Start Docker and try again."
fi

success "All prerequisites found"

# ── Step 1: Create kind cluster ──────────────────────────────
if kind get clusters 2>/dev/null | grep -qx "${CLUSTER_NAME}"; then
    warn "kind cluster '${CLUSTER_NAME}' already exists — skipping creation"
else
    info "Creating kind cluster '${CLUSTER_NAME}'…"
    kind create cluster --name "${CLUSTER_NAME}" --wait 60s
    success "Cluster '${CLUSTER_NAME}' created"
fi

# Point kubectl at the kind cluster
info "Setting kubectl context…"
kubectl cluster-info --context "kind-${CLUSTER_NAME}" >/dev/null 2>&1
success "kubectl configured for kind-${CLUSTER_NAME}"

# ── Step 2: Build Docker images ─────────────────────────────
info "Building scanner image…"
if [ -f "${PROJECT_DIR}/scanner/Dockerfile" ]; then
    docker build -t costpilot-scanner:latest "${PROJECT_DIR}/scanner"
    success "costpilot-scanner:latest built"
else
    warn "scanner/Dockerfile not found — skipping build"
fi

info "Building agent image…"
if [ -f "${PROJECT_DIR}/agent/Dockerfile" ]; then
    docker build -t costpilot-agent:latest "${PROJECT_DIR}/agent"
    success "costpilot-agent:latest built"
else
    warn "agent/Dockerfile not found — skipping build"
fi

# ── Step 3: Load images into kind ───────────────────────────
info "Loading images into kind cluster…"

if docker image inspect costpilot-scanner:latest &>/dev/null; then
    kind load docker-image costpilot-scanner:latest --name "${CLUSTER_NAME}"
    success "costpilot-scanner:latest loaded into kind"
else
    warn "costpilot-scanner:latest not found — skipping load"
fi

if docker image inspect costpilot-agent:latest &>/dev/null; then
    kind load docker-image costpilot-agent:latest --name "${CLUSTER_NAME}"
    success "costpilot-agent:latest loaded into kind"
else
    warn "costpilot-agent:latest not found — skipping load"
fi

# ── Step 4: Apply Kubernetes manifests ──────────────────────
info "Applying Kubernetes manifests…"

# Check if secrets.yaml exists; if not, remind the user
if [ ! -f "${PROJECT_DIR}/k8s/secrets.yaml" ]; then
    warn "k8s/secrets.yaml not found!"
    warn "Copy secrets.example.yaml → secrets.yaml and fill in real values:"
    warn "  cp k8s/secrets.example.yaml k8s/secrets.yaml"
    warn "Applying manifests without secrets (CronJobs will fail until secrets exist)."
fi

kubectl apply -f "${PROJECT_DIR}/k8s/manifests.yaml"
success "All manifests applied"

# ── Step 5: Print status ────────────────────────────────────
echo ""
info "═══════════════════════════════════════════════"
info "  CostPilot kind cluster is ready! 🚀"
info "═══════════════════════════════════════════════"
echo ""
info "Namespace resources:"
kubectl -n costpilot get all 2>/dev/null || warn "No resources found yet"

echo ""
info "Useful commands:"
echo "  kubectl -n costpilot get cronjobs         # List CronJobs"
echo "  kubectl -n costpilot get jobs              # List Jobs"
echo "  kubectl -n costpilot get pods              # List Pods"
echo "  kubectl -n costpilot logs job/<job-name>   # View job logs"
echo "  kubectl -n costpilot create job --from=cronjob/costpilot-scanner manual-scan  # Trigger scan now"
echo ""
echo "  kind delete cluster --name ${CLUSTER_NAME}  # Tear down cluster"
echo ""
success "Setup complete!"
