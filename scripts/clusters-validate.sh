#!/usr/bin/env bash
# Assert that each cluster matches the architecture: 1 control plane + 2 workers, all Ready,
# labels present, two simulated zones, Calico running, host port mappings correct.
# Exit code is non-zero if any check fails.
# Usage: scripts/clusters-validate.sh [dev|stage|prod ...]
set -euo pipefail
# shellcheck source=lib/common.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib/common.sh"

FAILURES=0
pass() { log_ok "  $*"; }
fail() { log_error "  $*"; FAILURES=$((FAILURES + 1)); }

check_eq() { # description actual expected
  if [[ "$2" == "$3" ]]; then pass "$1 (= $3)"; else fail "$1: expected $3, got $2"; fi
}

validate_cluster() {
  local env="$1" total cp workers notready labelled zones cname
  cname="$(cluster_name "$env")"
  log_info "[$env] validating ${cname}"
  if ! cluster_exists "$env"; then fail "cluster ${cname} does not exist"; return 0; fi

  if kctl "$env" get --raw=/readyz >/dev/null 2>&1; then pass "API server ready"; else fail "API server not ready"; return 0; fi

  total="$(kctl "$env" get nodes --no-headers | wc -l | tr -d ' ')"
  cp="$(kctl "$env" get nodes -l node-role.kubernetes.io/control-plane --no-headers 2>/dev/null | wc -l | tr -d ' ')"
  workers=$((total - cp))
  check_eq "control-plane nodes" "$cp" "1"
  check_eq "worker nodes" "$workers" "2"

  notready="$(kctl "$env" get nodes --no-headers | awk '$2 != "Ready"' | wc -l | tr -d ' ')"
  check_eq "nodes not Ready" "$notready" "0"

  labelled="$(kctl "$env" get nodes -l "environment=${env}" --no-headers 2>/dev/null | wc -l | tr -d ' ')"
  check_eq "nodes labelled environment=${env}" "$labelled" "3"

  zones="$(kctl "$env" get nodes -l 'workload-type=general' \
    -o jsonpath='{range .items[*]}{.metadata.labels.topology\.kubernetes\.io/zone}{"\n"}{end}' | sort -u | wc -l | tr -d ' ')"
  check_eq "distinct simulated zones on workers" "$zones" "2"

  if kctl "$env" -n kube-system rollout status daemonset/calico-node --timeout=10s >/dev/null 2>&1; then
    pass "Calico CNI running"
  else
    fail "Calico CNI not running"
  fi

  local ports
  ports="$(docker port "${cname}-control-plane" 2>/dev/null || true)"
  if grep -q ":$(host_http_port "$env")\$" <<<"$ports"; then pass "host port $(host_http_port "$env") -> 30080"; else fail "host port $(host_http_port "$env") not mapped"; fi
  if grep -q ":$(host_https_port "$env")\$" <<<"$ports"; then pass "host port $(host_https_port "$env") -> 30443"; else fail "host port $(host_https_port "$env") not mapped"; fi
}

main() {
  require_cmd docker kind kubectl
  parse_targets "$@"
  local env
  for env in "${TARGETS[@]}"; do
    validate_cluster "$env"
  done
  echo
  if (( FAILURES > 0 )); then
    die "${FAILURES} check(s) failed"
  fi
  log_ok "All cluster checks passed"
}

main "$@"
