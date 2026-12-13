#!/usr/bin/env bash
# Delete the Kind clusters (all, or the ones named). Asks for confirmation unless --yes.
# Usage: scripts/clusters-delete.sh [--yes] [dev|stage|prod ...]
set -euo pipefail
# shellcheck source=lib/common.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib/common.sh"

main() {
  require_cmd kind
  local assume_yes=0 args=()
  while (( $# > 0 )); do
    case "$1" in
      -y|--yes) assume_yes=1 ;;
      *) args+=("$1") ;;
    esac
    shift
  done
  parse_targets "${args[@]+"${args[@]}"}"

  if (( assume_yes == 0 )); then
    printf 'This permanently deletes cluster(s): %s\nType "yes" to continue: ' "${TARGETS[*]}"
    local answer
    read -r answer
    [[ "$answer" == "yes" ]] || die "Aborted."
  fi

  local env
  for env in "${TARGETS[@]}"; do
    if cluster_exists "$env"; then
      log_info "[$env] Deleting cluster '$(cluster_name "$env")'"
      kind delete cluster --name "$(cluster_name "$env")"
      log_ok "[$env] deleted"
    else
      log_warn "[$env] cluster does not exist - nothing to delete"
    fi
  done
}

main "$@"
