#!/usr/bin/env bash
# Build every Kustomize target and validate the output against the Kubernetes schemas (kubeconform).
# CRDs without a published schema (ServiceMonitor, PrometheusRule, cert-manager issuers) are skipped.
# Usage: scripts/manifests-validate.sh
set -euo pipefail
# shellcheck source=lib/common.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib/common.sh"

main() {
  require_cmd kubectl kubeconform
  local target env
  local targets=("${REPO_ROOT}/networking/cert-manager" "${REPO_ROOT}/monitoring")
  for env in "${ENVIRONMENTS[@]}"; do
    targets+=("${REPO_ROOT}/kubernetes/overlays/${env}" "${REPO_ROOT}/infrastructure/overlays/${env}")
  done
  for target in "${targets[@]}"; do
    log_info "kustomize build ${target#"${REPO_ROOT}"/}"
    kubectl kustomize "$target" \
      | kubeconform -strict -ignore-missing-schemas -summary -kubernetes-version 1.31.0 -
  done
  log_ok "All manifests are valid"
}

main "$@"
