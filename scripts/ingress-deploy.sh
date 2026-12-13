#!/usr/bin/env bash
# Install ingress-nginx and cert-manager (Helm), then the local CA issuers.
# Usage: scripts/ingress-deploy.sh dev|stage|prod
set -euo pipefail
# shellcheck source=lib/common.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib/common.sh"

main() {
  require_cmd kind kubectl helm
  local env="${1:-}"
  [[ -n "$env" ]] || die "Usage: $0 dev|stage|prod"
  assert_env "$env"
  require_cluster "$env"

  helm repo add ingress-nginx https://kubernetes.github.io/ingress-nginx >/dev/null 2>&1 || true
  helm repo add jetstack https://charts.jetstack.io >/dev/null 2>&1 || true
  helm repo update ingress-nginx jetstack >/dev/null

  log_info "[$env] Installing cert-manager ${CERT_MANAGER_VERSION}"
  hlm "$env" upgrade --install cert-manager jetstack/cert-manager \
    --namespace platform --version "$CERT_MANAGER_VERSION" \
    -f "${REPO_ROOT}/networking/cert-manager/values.yaml" --wait --timeout "$WAIT_TIMEOUT"

  log_info "[$env] Applying certificate issuers"
  kctl "$env" apply -k "${REPO_ROOT}/networking/cert-manager"

  log_info "[$env] Installing ingress-nginx chart ${INGRESS_NGINX_CHART_VERSION}"
  hlm "$env" upgrade --install ingress-nginx ingress-nginx/ingress-nginx \
    --namespace ingress-nginx --version "$INGRESS_NGINX_CHART_VERSION" \
    -f "${REPO_ROOT}/networking/ingress-nginx/values.yaml" \
    -f "${REPO_ROOT}/networking/ingress-nginx/values-${env}.yaml" --wait --timeout "$WAIT_TIMEOUT"

  log_ok "[$env] ingress ready on http://localhost:$(host_http_port "$env") and https://localhost:$(host_https_port "$env")"
  log_info "Add the hostnames to your hosts file - see docs/deployment/local-deployment.md"
}

main "$@"
