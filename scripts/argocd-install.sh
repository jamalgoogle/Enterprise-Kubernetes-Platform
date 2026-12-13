#!/usr/bin/env bash
# Install Argo CD in one cluster and register the AppProject + the Application for that environment.
# Usage: scripts/argocd-install.sh dev|stage|prod
set -euo pipefail
# shellcheck source=lib/common.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib/common.sh"

main() {
  require_cmd kind kubectl helm
  local env="${1:-}"
  [[ -n "$env" ]] || die "Usage: $0 dev|stage|prod"
  assert_env "$env"
  require_cluster "$env"

  helm repo add argo https://argoproj.github.io/argo-helm >/dev/null 2>&1 || true
  helm repo update argo >/dev/null

  log_info "[$env] Installing Argo CD chart ${ARGOCD_CHART_VERSION}"
  hlm "$env" upgrade --install argocd argo/argo-cd \
    --namespace argocd --version "$ARGOCD_CHART_VERSION" \
    -f "${REPO_ROOT}/gitops/argocd/values.yaml" --wait --timeout 600s

  kctl "$env" apply -f "${REPO_ROOT}/gitops/argocd/project.yaml"
  kctl "$env" apply -f "${REPO_ROOT}/gitops/argocd/application-${env}.yaml"
  log_ok "[$env] Argo CD installed. UI: kubectl --context $(kube_context "$env") -n argocd port-forward svc/argocd-server 8080:443"
  log_info "Initial admin password: kubectl --context $(kube_context "$env") -n argocd get secret argocd-initial-admin-secret -o jsonpath='{.data.password}' | base64 -d"
}

main "$@"
