#!/usr/bin/env bash
# scripts/lib/common.sh - shared helpers. SOURCE this file; do not execute it.
# shellcheck disable=SC2034  # variables are consumed by the scripts that source this file
# Single source of truth for environment names, host ports, contexts, tool versions.

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
readonly REPO_ROOT

readonly ENVIRONMENTS=(dev stage prod)

# ---------- pinned versions (verify with `helm search repo <chart> --versions` before upgrading) ----------
readonly CALICO_VERSION="v3.29.1"
readonly CALICO_MANIFEST_URL="https://raw.githubusercontent.com/projectcalico/calico/${CALICO_VERSION}/manifests/calico.yaml"
readonly INGRESS_NGINX_CHART_VERSION="4.11.3"
readonly CERT_MANAGER_VERSION="v1.16.2"
readonly METRICS_SERVER_CHART_VERSION="3.12.2"
readonly KUBE_PROMETHEUS_STACK_VERSION="66.2.1"
readonly LOKI_CHART_VERSION="6.22.0"
readonly ALLOY_CHART_VERSION="0.9.2"
readonly ARGOCD_CHART_VERSION="7.7.5"
readonly WAIT_TIMEOUT="300s"

IMAGE_REGISTRY="${IMAGE_REGISTRY:-ghcr.io/jamalgoogle/enterprise-k8s-platform}"
readonly SERVICES=(frontend api-gateway auth-service products-service orders-service payments-service)

# ---------- logging ----------
if [[ -t 1 ]]; then
  C_RED=$'\033[31m'; C_GREEN=$'\033[32m'; C_YELLOW=$'\033[33m'; C_BLUE=$'\033[34m'; C_BOLD=$'\033[1m'; C_RESET=$'\033[0m'
else
  C_RED=""; C_GREEN=""; C_YELLOW=""; C_BLUE=""; C_BOLD=""; C_RESET=""
fi
log_info()  { printf '%s[INFO]%s  %s\n' "$C_BLUE" "$C_RESET" "$*"; }
log_ok()    { printf '%s[ OK ]%s  %s\n' "$C_GREEN" "$C_RESET" "$*"; }
log_warn()  { printf '%s[WARN]%s  %s\n' "$C_YELLOW" "$C_RESET" "$*" >&2; }
log_error() { printf '%s[FAIL]%s  %s\n' "$C_RED" "$C_RESET" "$*" >&2; }
die()       { log_error "$*"; exit 1; }

# ---------- environment helpers ----------
require_cmd() {
  local cmd
  for cmd in "$@"; do
    command -v "$cmd" >/dev/null 2>&1 || die "Required command not found: ${cmd}"
  done
}

assert_env() {
  local e
  for e in "${ENVIRONMENTS[@]}"; do
    [[ "$e" == "${1:-}" ]] && return 0
  done
  die "Invalid environment '${1:-}'. Use one of: ${ENVIRONMENTS[*]}"
}

cluster_name()      { printf '%s-cluster' "$1"; }
kube_context()      { printf 'kind-%s-cluster' "$1"; }
kind_config_path()  { printf '%s/clusters/%s/kind-config.yaml' "$REPO_ROOT" "$1"; }
overlay_path()      { printf '%s/kubernetes/overlays/%s' "$REPO_ROOT" "$1"; }

# Host ports MUST match clusters/<env>/kind-config.yaml
host_http_port()  { case "$1" in dev) echo 8081 ;; stage) echo 8082 ;; prod) echo 8083 ;; esac; }
host_https_port() { case "$1" in dev) echo 8441 ;; stage) echo 8442 ;; prod) echo 8443 ;; esac; }
api_server_port() { case "$1" in dev) echo 6441 ;; stage) echo 6442 ;; prod) echo 6443 ;; esac; }

cluster_exists() { kind get clusters 2>/dev/null | grep -qx "$(cluster_name "$1")"; }

# kubectl pinned to an environment - NEVER relies on the current context.
kctl() { local env="$1"; shift; kubectl --context "$(kube_context "$env")" "$@"; }
# helm pinned to an environment.
hlm()  { local env="$1"; shift; helm --kube-context "$(kube_context "$env")" "$@"; }

require_cluster() {
  cluster_exists "$1" || die "Cluster '$(cluster_name "$1")' does not exist. Run: make clusters-create ENV=$1"
}

# parse_targets [env ...]  -> sets TARGETS (all environments when no args)
TARGETS=()
parse_targets() {
  TARGETS=()
  if (( $# == 0 )); then
    TARGETS=("${ENVIRONMENTS[@]}")
    return 0
  fi
  local e
  for e in "$@"; do
    assert_env "$e"
    TARGETS+=("$e")
  done
}
