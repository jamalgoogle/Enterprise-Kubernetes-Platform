#!/usr/bin/env bash
# Deploy the application stack (apps + databases + ingress) for one environment via Kustomize.
# Production-like flow is GitOps (Argo CD). This script is the manual / bootstrap path.
# Optional: IMAGE_TAG=<tag> overrides the app image tag for LOCAL testing only (not committed anywhere).
# Usage: scripts/app-deploy.sh dev|stage|prod
set -euo pipefail
# shellcheck source=lib/common.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib/common.sh"

main() {
  require_cmd kind kubectl
  local env="${1:-}"
  [[ -n "$env" ]] || die "Usage: $0 dev|stage|prod"
  assert_env "$env"
  require_cluster "$env"

  local secret
  for secret in app-secrets postgres-credentials redis-credentials rabbitmq-credentials; do
    kctl "$env" -n ecommerce get secret "$secret" >/dev/null 2>&1 \
      || die "Secret '${secret}' missing in ${env}. Run: make secrets-create ENV=${env}"
  done

  log_info "[$env] Rendering and applying $(overlay_path "$env")"
  if [[ -n "${IMAGE_TAG:-}" ]]; then
    log_warn "IMAGE_TAG=${IMAGE_TAG} override active (local testing only)"
    kctl "$env" kustomize "$(overlay_path "$env")" \
      | sed -E "s#(image: ${IMAGE_REGISTRY}/[a-z-]+):[A-Za-z0-9._-]+#\1:${IMAGE_TAG}#" \
      | kctl "$env" apply -f -
  else
    kctl "$env" apply -k "$(overlay_path "$env")"
  fi

  log_info "[$env] Waiting for data stores"
  kctl "$env" -n ecommerce rollout status statefulset/postgresql --timeout="$WAIT_TIMEOUT"
  kctl "$env" -n ecommerce rollout status statefulset/redis --timeout="$WAIT_TIMEOUT"
  kctl "$env" -n ecommerce rollout status statefulset/rabbitmq --timeout="$WAIT_TIMEOUT"

  log_info "[$env] Waiting for application deployments"
  local svc
  for svc in "${SERVICES[@]}"; do
    kctl "$env" -n ecommerce rollout status "deployment/${svc}" --timeout="$WAIT_TIMEOUT"
  done
  log_ok "[$env] application deployed"
}

main "$@"
