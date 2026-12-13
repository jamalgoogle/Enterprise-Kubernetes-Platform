#!/usr/bin/env bash
# Build all service images locally and load them into the environment's Kind cluster
# (Kind nodes cannot see your local Docker images otherwise).
# Usage: scripts/images-build.sh dev|stage|prod [tag]      (default tag: 0.1.0)
set -euo pipefail
# shellcheck source=lib/common.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib/common.sh"

main() {
  require_cmd docker kind
  local env="${1:-}" tag="${2:-0.1.0}" svc image
  [[ -n "$env" ]] || die "Usage: $0 dev|stage|prod [tag]"
  assert_env "$env"
  require_cluster "$env"
  for svc in "${SERVICES[@]}"; do
    image="${IMAGE_REGISTRY}/${svc}:${tag}"
    log_info "Building ${image}"
    docker build -t "$image" "${REPO_ROOT}/apps/${svc}"
    kind load docker-image "$image" --name "$(cluster_name "$env")"
  done
  log_ok "[$env] images built and loaded (tag ${tag})"
}

main "$@"
