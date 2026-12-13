#!/usr/bin/env bash
# Create the Kubernetes Secrets the platform needs, with freshly generated random values.
# Existing secrets are NEVER overwritten (use --rotate to replace them). Values are never printed.
# Production: replace this with External Secrets / Sealed Secrets - see docs/security/secrets-management.md
# Usage: scripts/secrets-create.sh dev|stage|prod [--rotate]
set -euo pipefail
# shellcheck source=lib/common.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib/common.sh"

rand() { openssl rand -hex "${1:-24}"; }

ensure_secret() { # env name key=value...
  local env="$1" name="$2"; shift 2
  if kctl "$env" -n ecommerce get secret "$name" >/dev/null 2>&1 && (( ROTATE == 0 )); then
    log_info "[$env] secret ${name} exists - keeping"
    return 0
  fi
  local args=() kv
  for kv in "$@"; do args+=("--from-literal=${kv}"); done
  kctl "$env" -n ecommerce create secret generic "$name" "${args[@]}" \
    --dry-run=client -o yaml | kctl "$env" apply -f - >/dev/null
  log_ok "[$env] secret ${name} created/updated"
}

main() {
  require_cmd kind kubectl openssl
  local env="${1:-}"
  ROTATE=0
  [[ "${2:-}" == "--rotate" ]] && ROTATE=1
  [[ -n "$env" ]] || die "Usage: $0 dev|stage|prod [--rotate]"
  assert_env "$env"
  require_cluster "$env"
  kctl "$env" get namespace ecommerce >/dev/null 2>&1 || die "Namespace 'ecommerce' missing. Run: make infra-apply ENV=${env}"

  ensure_secret "$env" app-secrets \
    "JWT_SECRET=$(rand 32)" "INTERNAL_SERVICE_TOKEN=$(rand 32)" "ADMIN_PASSWORD=$(rand 12)"
  ensure_secret "$env" postgres-credentials \
    "POSTGRES_USER=ecommerce" "POSTGRES_PASSWORD=$(rand 24)"
  ensure_secret "$env" redis-credentials "REDIS_PASSWORD=$(rand 24)"
  ensure_secret "$env" rabbitmq-credentials \
    "RABBITMQ_DEFAULT_USER=ecommerce" "RABBITMQ_DEFAULT_PASS=$(rand 24)"

  log_warn "Rotating DB/broker secrets does not change passwords inside an already-initialised database volume."
  log_info "Read the generated admin password with:"
  log_info "  kubectl --context $(kube_context "$env") -n ecommerce get secret app-secrets -o jsonpath='{.data.ADMIN_PASSWORD}' | base64 -d"
}

main "$@"
