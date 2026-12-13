#!/usr/bin/env bash
# Create the Kind clusters (all, or the ones named) and install the Calico CNI.
# Usage: scripts/clusters-create.sh [dev|stage|prod ...]
set -euo pipefail
# shellcheck source=lib/common.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib/common.sh"

install_cni() {
  local env="$1"
  if kctl "$env" -n kube-system get daemonset calico-node >/dev/null 2>&1; then
    log_info "[$env] Calico already installed"
  else
    log_info "[$env] Installing Calico ${CALICO_VERSION}"
    kctl "$env" apply -f "$CALICO_MANIFEST_URL" >/dev/null
  fi
  kctl "$env" -n kube-system rollout status daemonset/calico-node --timeout="$WAIT_TIMEOUT"
  kctl "$env" -n kube-system rollout status deployment/calico-kube-controllers --timeout="$WAIT_TIMEOUT"
}

create_cluster() {
  local env="$1" cfg
  cfg="$(kind_config_path "$env")"
  [[ -f "$cfg" ]] || die "Missing Kind config: ${cfg}"

  if cluster_exists "$env"; then
    log_warn "[$env] cluster '$(cluster_name "$env")' already exists - skipping creation"
  else
    log_info "[$env] Creating cluster '$(cluster_name "$env")'"
    kind create cluster --config "$cfg"
  fi
  install_cni "$env"
  log_info "[$env] Waiting for all nodes to become Ready"
  kctl "$env" wait --for=condition=Ready nodes --all --timeout="$WAIT_TIMEOUT"
  log_ok "[$env] cluster ready (context: $(kube_context "$env"), http :$(host_http_port "$env"), https :$(host_https_port "$env"))"
}

main() {
  require_cmd docker kind kubectl
  docker info >/dev/null 2>&1 || die "Docker daemon is not reachable. Start Docker Desktop / dockerd."
  parse_targets "$@"
  local env
  for env in "${TARGETS[@]}"; do
    create_cluster "$env"
  done
  log_ok "Done. Validate with: make clusters-validate"
}

main "$@"
