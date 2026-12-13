#!/usr/bin/env bash
# Lint the application chart and render it for all three environments.
# Usage: scripts/helm-lint.sh
set -euo pipefail
# shellcheck source=lib/common.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib/common.sh"

main() {
  require_cmd helm
  local chart="${REPO_ROOT}/helm/application" env
  for env in "${ENVIRONMENTS[@]}"; do
    log_info "helm lint (${env})"
    helm lint "$chart" -f "${chart}/values.yaml" -f "${chart}/values-${env}.yaml"
    helm template "ecommerce-${env}" "$chart" --namespace ecommerce \
      -f "${chart}/values.yaml" -f "${chart}/values-${env}.yaml" >/dev/null
    log_ok "chart renders for ${env}"
  done
}

main "$@"
