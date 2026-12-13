#!/usr/bin/env bash
# Show the state of the application in one environment.
# Usage: scripts/app-status.sh dev|stage|prod
set -euo pipefail
# shellcheck source=lib/common.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib/common.sh"

main() {
  require_cmd kind kubectl
  local env="${1:-}"
  [[ -n "$env" ]] || die "Usage: $0 dev|stage|prod"
  assert_env "$env"
  require_cluster "$env"
  printf '%s== deployments / statefulsets ==%s\n' "$C_BOLD" "$C_RESET"
  kctl "$env" -n ecommerce get deployments,statefulsets
  printf '\n%s== pods ==%s\n' "$C_BOLD" "$C_RESET"
  kctl "$env" -n ecommerce get pods -o wide
  printf '\n%s== services / ingress / hpa / pdb ==%s\n' "$C_BOLD" "$C_RESET"
  kctl "$env" -n ecommerce get svc,ingress,hpa,pdb
  printf '\n%s== pvc ==%s\n' "$C_BOLD" "$C_RESET"
  kctl "$env" -n ecommerce get pvc
  printf '\n%s== quota ==%s\n' "$C_BOLD" "$C_RESET"
  kctl "$env" -n ecommerce get resourcequota
}

main "$@"
