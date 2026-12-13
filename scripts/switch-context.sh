#!/usr/bin/env bash
# Switch the current kubectl context to an environment's cluster.
# Other scripts never depend on the current context; this is only for interactive kubectl use.
# Usage: scripts/switch-context.sh dev|stage|prod
set -euo pipefail
# shellcheck source=lib/common.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib/common.sh"

main() {
  require_cmd kind kubectl
  local env="${1:-}"
  [[ -n "$env" ]] || die "Usage: $0 dev|stage|prod"
  assert_env "$env"
  require_cluster "$env"
  kubectl config use-context "$(kube_context "$env")" >/dev/null
  log_ok "Current context: $(kubectl config current-context)"
}

main "$@"
