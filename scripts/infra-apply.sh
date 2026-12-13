#!/usr/bin/env bash
# Apply the platform foundation to one environment: namespaces, quotas, limit ranges,
# storage class, RBAC, NetworkPolicies, priority classes - plus metrics-server (needed by HPA).
# Usage: scripts/infra-apply.sh dev|stage|prod
set -euo pipefail
# shellcheck source=lib/common.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib/common.sh"

main() {
  require_cmd kind kubectl helm
  local env="${1:-}"
  [[ -n "$env" ]] || die "Usage: $0 dev|stage|prod"
  assert_env "$env"
  require_cluster "$env"

  log_info "[$env] Applying infrastructure/overlays/${env}"
  kctl "$env" apply -k "${REPO_ROOT}/infrastructure/overlays/${env}"

  log_info "[$env] Installing metrics-server ${METRICS_SERVER_CHART_VERSION}"
  helm repo add metrics-server https://kubernetes-sigs.github.io/metrics-server/ >/dev/null 2>&1 || true
  helm repo update metrics-server >/dev/null
  hlm "$env" upgrade --install metrics-server metrics-server/metrics-server \
    --namespace kube-system --version "$METRICS_SERVER_CHART_VERSION" \
    -f "${REPO_ROOT}/helm/monitoring/metrics-server-values.yaml" --wait --timeout "$WAIT_TIMEOUT"

  log_ok "[$env] infrastructure applied"
}

main "$@"
