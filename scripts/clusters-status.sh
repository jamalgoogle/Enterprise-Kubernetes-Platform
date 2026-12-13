#!/usr/bin/env bash
# Show API health and node readiness for every cluster.
# Usage: scripts/clusters-status.sh [dev|stage|prod ...]
set -euo pipefail
# shellcheck source=lib/common.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib/common.sh"

main() {
  require_cmd kind kubectl
  parse_targets "$@"
  printf '%-8s %-14s %-9s %-12s %-6s %-6s\n' ENV CLUSTER API NODES-READY HTTP HTTPS
  local env api total ready
  for env in "${TARGETS[@]}"; do
    if ! cluster_exists "$env"; then
      printf '%-8s %-14s %-9s %-12s %-6s %-6s\n' "$env" "$(cluster_name "$env")" "absent" "-" "-" "-"
      continue
    fi
    api="down"
    if kctl "$env" get --raw=/readyz >/dev/null 2>&1; then api="ok"; fi
    total="$(kctl "$env" get nodes --no-headers 2>/dev/null | wc -l | tr -d ' ')"
    ready="$(kctl "$env" get nodes --no-headers 2>/dev/null | awk '$2 == "Ready"' | wc -l | tr -d ' ')"
    printf '%-8s %-14s %-9s %-12s %-6s %-6s\n' "$env" "$(cluster_name "$env")" "$api" "${ready}/${total}" \
      "$(host_http_port "$env")" "$(host_https_port "$env")"
  done
  echo
  for env in "${TARGETS[@]}"; do
    if cluster_exists "$env"; then
      printf '%s== %s nodes ==%s\n' "$C_BOLD" "$env" "$C_RESET"
      kctl "$env" get nodes -L environment,workload-type,topology.kubernetes.io/zone
    fi
  done
}

main "$@"
